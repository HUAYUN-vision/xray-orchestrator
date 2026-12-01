import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AppConfigService } from '../../config/app-config.service';
import type { ServerWithKey } from '../../database/repositories/servers.repository';
import { ServersRepository } from '../../database/repositories/servers.repository';
import { SiteVisitsRepository } from '../../database/repositories/site-visits.repository';
import { CountryService } from '../geo/country.service';
import { XrayService } from '../xray/xray.service';
import { pickSiteIp, SITE_IP_REFRESH_MS } from './site-ip';
import { SiteIpService } from './site-ip.service';
import { parseVisitBatch } from './visit-batch';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Pulls visit batches from enabled nodes and keeps them in Postgres (D26).
 * A node that fails does not stop the others. The buffer on the node is cleared
 * only after the batch row is committed, so a lost ack is retried without doubling hits.
 */
@Injectable()
export class SiteVisitsService {
  private readonly logger = new Logger(SiteVisitsService.name);
  private polling = false;
  private purging = false;

  constructor(
    private readonly config: AppConfigService,
    private readonly servers: ServersRepository,
    private readonly visits: SiteVisitsRepository,
    private readonly xray: XrayService,
    private readonly countries: CountryService,
    private readonly siteIps: SiteIpService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: 'site-visits-poll' })
  async pollAll(): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      const servers = await this.servers.findEnabled();
      for (const server of servers) {
        try {
          await this.pollServer(server);
        } catch (err) {
          this.logger.warn(`Visits ${server.code} failed: ${String(err)}`);
        }
      }
    } finally {
      this.polling = false;
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_4AM, { name: 'site-visits-purge' })
  async purge(): Promise<void> {
    if (this.purging) return;
    this.purging = true;
    try {
      const days = this.config.get('SITE_VISIT_TTL_DAYS');
      const before = new Date(Date.now() - days * DAY_MS);
      const hits = await this.visits.deleteSeenBefore(before);
      const ips = await this.visits.deleteIpsUpdatedBefore(before);
      const subscriptions = await this.visits.deleteSubscriptionsUpdatedBefore(before);
      const sites = await this.visits.deleteSiteIpsUpdatedBefore(before);
      const batches = await this.visits.deleteAckedBefore(new Date(Date.now() - DAY_MS));
      if (hits > 0 || ips > 0 || subscriptions > 0 || sites > 0 || batches > 0) {
        this.logger.log(
          `Dropped ${hits} old visit(s), ${ips} connection address(es), ${subscriptions} subscription address(es), ${sites} site address(es) and ${batches} confirmed batch(es)`,
        );
      }
    } catch (err) {
      this.logger.warn(`Visit cleanup failed: ${String(err)}`);
    } finally {
      this.purging = false;
    }
  }

  private async pollServer(server: ServerWithKey): Promise<void> {
    const raw = await this.xray.pullVisits(server);
    if (!raw) return;
    const batch = parseVisitBatch(raw);
    const seenAt = new Date();
    const outcome = await this.visits.applyBatch({
      serverId: server.id,
      batchId: batch.batchId,
      entries: batch.entries,
      ips: batch.ips.map((row) => ({ ...row, country: this.countries.code(row.ip) })),
      seenAt,
    });
    if (outcome === 'applied') {
      try {
        await this.rememberSiteIps(
          batch.entries.map((entry) => entry.host),
          seenAt,
        );
      } catch (err) {
        this.logger.warn(`Visits ${server.code}: site addresses were not stored: ${String(err)}`);
      }
    }
    await this.xray.ackVisits(server);
    try {
      await this.visits.markAcked(server.id, batch.batchId, new Date());
    } catch (err) {
      this.logger.warn(
        `Visits ${server.code}: stored and acked, but the batch flag failed: ${String(err)}`,
      );
    }
  }

  /**
   * Resolves hosts from a batch that was just stored. A host checked in the last
   * 12 hours is skipped. DNS failure leaves the previous address in place.
   */
  private async rememberSiteIps(hosts: string[], seenAt: Date): Promise<void> {
    const unique = [...new Set(hosts)];
    if (unique.length === 0) return;
    const current = await this.visits.currentSiteIps(unique);
    const due = unique.filter((host) => {
      const row = current.get(host);
      return !row || seenAt.getTime() - row.updatedAt.getTime() >= SITE_IP_REFRESH_MS;
    });
    if (due.length === 0) return;
    const found = await this.siteIps.lookupAll(due);
    const rows: { host: string; ip: string; country: string | null }[] = [];
    for (const host of due) {
      const ip = pickSiteIp(current.get(host)?.ip ?? null, found.get(host) ?? []);
      if (ip) rows.push({ host, ip, country: this.countries.code(ip) });
    }
    if (rows.length > 0) await this.visits.saveSiteIps(rows, seenAt);
  }
}
