import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { ServerWithKey } from '../../database/repositories/servers.repository';
import { ServersRepository } from '../../database/repositories/servers.repository';
import {
  EXPIRY_WARN_12H,
  EXPIRY_WARN_24H,
  type ExpiryWarnHours,
  type ExpiryWarning,
  UserKeysRepository,
} from '../../database/repositories/user-keys.repository';
import { XrayService } from '../xray/xray.service';

const EXPIRE_BATCH = 100;
/** Clients per request to a node: keeps the /commands body and run time small. */
const NODE_CHUNK = 50;

export interface SyncReport {
  server: string;
  added: number;
  removed: number;
  error?: string;
}

/** A key this run just marked expired and that is still dead (D56). */
export interface ExpiredKey {
  id: string;
  userId: string;
  expiresAt: Date;
  trafficUsed: number;
  trafficLimit: number | null;
}

type ExpiredListener = (keys: ExpiredKey[]) => Promise<void> | void;

/** Keys this run just marked as due for one "expires soon" reminder (D59). */
export interface ExpirySoonBatch {
  hours: ExpiryWarnHours;
  keys: ExpiryWarning[];
}

type ExpirySoonListener = (batch: ExpirySoonBatch) => Promise<void> | void;

/**
 * Keeps nodes in line with the database.
 * - expire: every hour, active keys past `expires_at` or over their traffic limit become
 *   `expired` and are removed from nodes. A key renewed after it was listed is checked
 *   again and left on the nodes. Listeners hear only the keys that stayed dead (D56).
 *   Before that, the same run reminds owners whose keys are inside the 12h and 24h windows (D59).
 * - sync: every 10 minutes and on start, each enabled node gets missing live keys
 *   (new or returning server, failed purchase step) and loses dead ones (failed removal);
 *   each disabled node loses all our keys (D19).
 * Clients unknown to the database are never touched.
 */
@Injectable()
export class KeySyncService implements OnApplicationBootstrap {
  private readonly logger = new Logger(KeySyncService.name);
  private expiring = false;
  private syncing = false;
  private readonly expiredListeners: ExpiredListener[] = [];
  private readonly soonListeners: ExpirySoonListener[] = [];

  constructor(
    private readonly keys: UserKeysRepository,
    private readonly servers: ServersRepository,
    private readonly xray: XrayService,
  ) {}

  onApplicationBootstrap(): void {
    // Not awaited: unreachable nodes must not delay startup.
    void this.syncAll().catch((err: unknown) =>
      this.logger.error(`Initial sync failed: ${String(err)}`),
    );
  }

  /** Called once per batch of keys that this run actually expired (D56). */
  onExpired(listener: ExpiredListener): void {
    this.expiredListeners.push(listener);
  }

  /** Called once per batch of keys just marked for a 12h or 24h reminder (D59). */
  onExpirySoon(listener: ExpirySoonListener): void {
    this.soonListeners.push(listener);
  }

  @Cron(CronExpression.EVERY_HOUR, { name: 'keys-expire' })
  async expireKeys(): Promise<number> {
    if (this.expiring) return 0;
    this.expiring = true;
    try {
      await this.warnExpiring(new Date());
      let total = 0;
      for (;;) {
        const batch = await this.keys.findExpired(new Date(), EXPIRE_BATCH);
        if (batch.length === 0) break;
        const marked = await this.keys.markExpired(batch.map((k) => k.id));
        // A renewal can land between the mark and the removal. Drop ids that work again.
        const ids = await this.keys.findDeadIds(marked);
        total += marked.length;
        // Best effort: a node that is down now is cleaned up by the next sync.
        const servers = await this.servers.findAll();
        await Promise.allSettled(servers.map((s) => this.removeFrom(s, ids)));
        await this.notifyExpired(batch, new Set(marked), new Set(ids));
        if (batch.length < EXPIRE_BATCH) break;
      }
      if (total > 0) this.logger.log(`Expired ${total} key(s)`);
      return total;
    } finally {
      this.expiring = false;
    }
  }

  @Cron(CronExpression.EVERY_10_MINUTES, { name: 'keys-sync' })
  async syncAll(): Promise<SyncReport[]> {
    if (this.syncing) return [];
    this.syncing = true;
    try {
      const servers = await this.servers.findAll();
      const reports = await Promise.all(
        servers.map((s) => (s.enabled ? this.syncServer(s) : this.cleanServer(s))),
      );
      for (const r of reports) {
        if (r.error) this.logger.warn(`Sync ${r.server} failed: ${r.error}`);
        else if (r.added || r.removed) {
          this.logger.log(`Sync ${r.server}: +${r.added} −${r.removed}`);
        }
      }
      return reports;
    } finally {
      this.syncing = false;
    }
  }

  /**
   * 12h first, then 24h. A key already inside 12h is claimed there, so it does not
   * also get a late 24h message. A failure here does not skip marking expired keys.
   */
  private async warnExpiring(now: Date): Promise<void> {
    try {
      for (const hours of [EXPIRY_WARN_12H, EXPIRY_WARN_24H] as const) {
        for (;;) {
          const batch = await this.keys.findDueExpiryWarnings(now, hours, EXPIRE_BATCH);
          if (batch.length === 0) break;
          const claimed = await this.keys.claimExpiryWarnings(
            batch.map((key) => key.id),
            now,
            hours,
          );
          if (claimed.length === 0) break;
          await this.notifySoon(hours, claimed);
          if (batch.length < EXPIRE_BATCH) break;
        }
      }
    } catch (err) {
      this.logger.error(`Expiry reminders failed: ${String(err)}`);
    }
  }

  /** One listener failure does not skip the others or the rest of this horizon. */
  private async notifySoon(hours: ExpiryWarnHours, keys: ExpiryWarning[]): Promise<void> {
    for (const listener of this.soonListeners) {
      try {
        await listener({ hours, keys });
      } catch (err) {
        this.logger.warn(`Expiry reminder failed: ${String(err)}`);
      }
    }
  }

  /** One listener failure does not skip the others or the rest of the hour's batches. */
  private async notifyExpired(
    batch: Awaited<ReturnType<UserKeysRepository['findExpired']>>,
    marked: Set<string>,
    dead: Set<string>,
  ): Promise<void> {
    const expired = batch
      .filter((key) => marked.has(key.id) && dead.has(key.id))
      .map((key) => ({
        id: key.id,
        userId: key.userId,
        expiresAt: key.expiresAt,
        trafficUsed: key.trafficUsed,
        trafficLimit: key.trafficLimit,
      }));
    if (expired.length === 0) return;
    for (const listener of this.expiredListeners) {
      try {
        await listener(expired);
      } catch (err) {
        this.logger.warn(`Expiry notice failed: ${String(err)}`);
      }
    }
  }

  async syncServer(server: ServerWithKey): Promise<SyncReport> {
    const report: SyncReport = { server: server.code, added: 0, removed: 0 };
    try {
      const onNode = new Set(await this.xray.listClients(server));
      const live = await this.keys.findLiveIds();
      const liveSet = new Set(live);

      const missing = live.filter((id) => !onNode.has(id));
      for (const part of chunk(missing, NODE_CHUNK)) {
        await this.xray.addClients(server, part);
        report.added += part.length;
      }

      const dead = await this.keys.findDeadIds([...onNode].filter((id) => !liveSet.has(id)));
      await this.removeFrom(server, dead);
      report.removed = dead.length;
    } catch (err) {
      report.error = String(err);
    }
    return report;
  }

  /** Removes all our clients (any key status) from a disabled or deleted server. */
  async cleanServer(server: ServerWithKey): Promise<SyncReport> {
    const report: SyncReport = { server: server.code, added: 0, removed: 0 };
    try {
      const ours = await this.keys.findKnownIds(await this.xray.listClients(server));
      await this.removeFrom(server, ours);
      report.removed = ours.length;
    } catch (err) {
      report.error = String(err);
    }
    return report;
  }

  private async removeFrom(server: ServerWithKey, ids: string[]): Promise<void> {
    try {
      for (const part of chunk(ids, NODE_CHUNK)) await this.xray.removeClients(server, part);
    } catch (err) {
      this.logger.warn(`Removing keys from ${server.code} failed: ${String(err)}`);
      throw err;
    }
  }
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
