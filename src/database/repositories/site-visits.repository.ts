import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';

export interface VisitHitInput {
  userKeyId: string;
  host: string;
  hits: number;
}

export interface ClientIpInput {
  userKeyId: string;
  ip: string;
  country: string | null;
}

export interface ApplyBatch {
  serverId: string;
  batchId: string;
  entries: VisitHitInput[];
  ips?: ClientIpInput[];
  seenAt: Date;
}

export interface SiteHostRow {
  host: string;
  hits: number;
  lastSeen: Date;
}

/** Last stored address of a site, from `site_host_ips`. */
export interface SiteIpRow {
  ip: string;
  updatedAt: Date;
}

export interface SiteIpUpdate {
  host: string;
  ip: string;
  country: string | null;
}

/** One site address and how often keys opened that host. */
export interface HostCountryHits {
  host: string;
  country: string;
  hits: number;
}

export interface KeyIpRow {
  ip: string;
  country: string | null;
  updatedAt: Date;
}

export interface NoteSubscription {
  userKeyId: string;
  ip: string;
  country: string | null;
  seenAt: Date;
}

const INSERT_CHUNK = 500;

/**
 * Visit history, client addresses and the last address of a site.
 * The only writer of `user_site_hits`, `user_key_ips`, `site_host_ips` and `site_visit_batches`.
 * A batch is inserted first: the unique `(server_id, batch_id)` makes a retry a no-op.
 */
@Injectable()
export class SiteVisitsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Stores the batch once. Unknown and deleted keys are skipped.
   * `duplicate` means this server already stored this `batchId` — hits were not added again.
   */
  applyBatch(input: ApplyBatch): Promise<'applied' | 'duplicate'> {
    return this.dataSource.transaction(async (manager) => {
      const inserted: { id: string }[] = await manager.query(
        `INSERT INTO site_visit_batches (id, server_id, batch_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (server_id, batch_id) DO NOTHING
         RETURNING id`,
        [randomUUID(), input.serverId, input.batchId],
      );
      if (inserted.length === 0) return 'duplicate';

      const ipRows = input.ips ?? [];
      const ids = [
        ...new Set([
          ...input.entries.map((entry) => entry.userKeyId),
          ...ipRows.map((row) => row.userKeyId),
        ]),
      ];
      if (ids.length === 0) return 'applied';
      const present: { id: string }[] = await manager.query(
        `SELECT id FROM user_keys WHERE deleted_at IS NULL AND id = ANY($1::uuid[])`,
        [ids],
      );
      const known = new Set(present.map((row) => row.id));
      const entries = input.entries.filter((entry) => known.has(entry.userKeyId));
      const addresses = ipRows.filter((row) => known.has(row.userKeyId));
      for (let i = 0; i < entries.length; i += INSERT_CHUNK) {
        await insertHits(manager, entries.slice(i, i + INSERT_CHUNK), input.seenAt);
      }
      for (let i = 0; i < addresses.length; i += INSERT_CHUNK) {
        await insertIps(manager, addresses.slice(i, i + INSERT_CHUNK), input.seenAt);
      }
      return 'applied';
    });
  }

  async markAcked(serverId: string, batchId: string, at: Date): Promise<void> {
    await this.dataSource.query(
      `UPDATE site_visit_batches SET acked_at = $3
       WHERE server_id = $1 AND batch_id = $2 AND acked_at IS NULL`,
      [serverId, batchId, at],
    );
  }

  /** Hosts across the given keys, most connections first. `total` is the number of distinct hosts. */
  async listHosts(
    keyIds: string[],
    limit: number,
  ): Promise<{ total: number; rows: SiteHostRow[] }> {
    if (keyIds.length === 0 || limit <= 0) return { total: 0, rows: [] };
    const totals: { total: number }[] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS total FROM (
         SELECT host FROM user_site_hits WHERE user_key_id = ANY($1::uuid[]) GROUP BY host
       ) hosts`,
      [keyIds],
    );
    const rows: { host: string; hits: number; last_seen: Date }[] = await this.dataSource.query(
      `SELECT host, SUM(hits)::int AS hits, MAX(last_seen) AS last_seen
       FROM user_site_hits
       WHERE user_key_id = ANY($1::uuid[])
       GROUP BY host
       ORDER BY SUM(hits) DESC, host ASC
       LIMIT $2`,
      [keyIds, limit],
    );
    return {
      total: totals[0]?.total ?? 0,
      rows: rows.map((row) => ({
        host: row.host,
        hits: Number(row.hits),
        lastSeen: new Date(row.last_seen),
      })),
    };
  }

  /**
   * Records one subscription fetch. A missing or deleted key is ignored.
   * The same address moves `updated_at` forward and does not add a row.
   * A null country does not wipe a country already stored.
   */
  async noteSubscription(input: NoteSubscription): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO user_key_subscription_ips (id, user_key_id, ip, country, updated_at)
       SELECT $1, k.id, $3::inet, $4, $5
       FROM user_keys k
       WHERE k.id = $2 AND k.deleted_at IS NULL
       ON CONFLICT (user_key_id, ip) DO UPDATE SET
         updated_at = GREATEST(user_key_subscription_ips.updated_at, EXCLUDED.updated_at),
         country = COALESCE(EXCLUDED.country, user_key_subscription_ips.country)`,
      [randomUUID(), input.userKeyId, input.ip, input.country, input.seenAt],
    );
  }

  /** Tunnel addresses across the given keys, most recently seen first. */
  listConnections(keyIds: string[], limit: number): Promise<{ total: number; rows: KeyIpRow[] }> {
    return listIps(this.dataSource, 'user_key_ips', keyIds, limit);
  }

  /** Subscription-fetch addresses across the given keys, most recently seen first. */
  listSubscriptions(keyIds: string[], limit: number): Promise<{ total: number; rows: KeyIpRow[] }> {
    return listIps(this.dataSource, 'user_key_subscription_ips', keyIds, limit);
  }

  /** Drops addresses last seen before `before`. */
  async deleteIpsUpdatedBefore(before: Date): Promise<number> {
    const [, affected] = await this.dataSource.query<[unknown[], number]>(
      `DELETE FROM user_key_ips WHERE updated_at < $1 RETURNING id`,
      [before],
    );
    return affected;
  }

  /** Drops subscription fetches last seen before `before`. */
  async deleteSubscriptionsUpdatedBefore(before: Date): Promise<number> {
    const [, affected] = await this.dataSource.query<[unknown[], number]>(
      `DELETE FROM user_key_subscription_ips WHERE updated_at < $1 RETURNING id`,
      [before],
    );
    return affected;
  }

  /** Drops rows whose last visit is older than `before`. */
  async deleteSeenBefore(before: Date): Promise<number> {
    const [, affected] = await this.dataSource.query<[unknown[], number]>(
      `DELETE FROM user_site_hits WHERE last_seen < $1 RETURNING id`,
      [before],
    );
    return affected;
  }

  /**
   * Hosts whose stored address is in one of `countries`, with the sum of hits
   * across keys. A host with no hit rows is included at zero. Most hits first.
   */
  async listHostsByCountry(countries: readonly string[]): Promise<HostCountryHits[]> {
    if (countries.length === 0) return [];
    const rows: { host: string; country: string; hits: string | number }[] =
      await this.dataSource.query(
        `SELECT s.host, s.country, COALESCE(SUM(h.hits), 0)::bigint AS hits
         FROM site_host_ips s
         LEFT JOIN user_site_hits h ON h.host = s.host
         WHERE s.country = ANY($1::varchar[])
         GROUP BY s.host, s.country
         ORDER BY hits DESC, s.host ASC`,
        [countries],
      );
    return rows.map((row) => ({
      host: row.host,
      country: row.country,
      hits: Number(row.hits),
    }));
  }

  /** Addresses already stored for these hosts. An unknown host is absent. */
  async currentSiteIps(hosts: string[]): Promise<Map<string, SiteIpRow>> {
    const found = new Map<string, SiteIpRow>();
    if (hosts.length === 0) return found;
    const rows: { host: string; ip: string; updated_at: Date }[] = await this.dataSource.query(
      `SELECT host, host(ip) AS ip, updated_at FROM site_host_ips WHERE host = ANY($1::varchar[])`,
      [hosts],
    );
    for (const row of rows) {
      found.set(row.host, { ip: row.ip, updatedAt: new Date(row.updated_at) });
    }
    return found;
  }

  /**
   * Writes the last address of each host. A newer check replaces the address.
   * An older check does not move the address, the country or the time backwards.
   * A null country does not clear a code already stored for the same address.
   */
  async saveSiteIps(rows: SiteIpUpdate[], seenAt: Date): Promise<void> {
    for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
      await insertSiteIps(this.dataSource, rows.slice(i, i + INSERT_CHUNK), seenAt);
    }
  }

  /** Drops site addresses last checked before `before`. */
  async deleteSiteIpsUpdatedBefore(before: Date): Promise<number> {
    const [, affected] = await this.dataSource.query<[unknown[], number]>(
      `DELETE FROM site_host_ips WHERE updated_at < $1 RETURNING id`,
      [before],
    );
    return affected;
  }

  /** Drops batches the node has already confirmed, once they are old enough to not be in flight. */
  async deleteAckedBefore(before: Date): Promise<number> {
    const [, affected] = await this.dataSource.query<[unknown[], number]>(
      `DELETE FROM site_visit_batches WHERE acked_at IS NOT NULL AND acked_at < $1 RETURNING id`,
      [before],
    );
    return affected;
  }
}

async function insertSiteIps(
  db: { query: (sql: string, params: unknown[]) => Promise<unknown> },
  rows: SiteIpUpdate[],
  seenAt: Date,
): Promise<void> {
  const unique = new Map<string, SiteIpUpdate>();
  for (const row of rows) unique.set(row.host, row);
  const params: unknown[] = [];
  const values = [...unique.values()].map((row) => {
    const base = params.length;
    params.push(randomUUID(), row.host, row.ip, row.country, seenAt);
    return `($${base + 1}, $${base + 2}, $${base + 3}::inet, $${base + 4}, $${base + 5})`;
  });
  await db.query(
    `INSERT INTO site_host_ips (id, host, ip, country, updated_at)
     VALUES ${values.join(', ')}
     ON CONFLICT (host) DO UPDATE SET
       ip = CASE
         WHEN EXCLUDED.updated_at >= site_host_ips.updated_at THEN EXCLUDED.ip
         ELSE site_host_ips.ip
       END,
       country = CASE
         WHEN EXCLUDED.updated_at < site_host_ips.updated_at THEN site_host_ips.country
         WHEN EXCLUDED.country IS NOT NULL THEN EXCLUDED.country
         WHEN site_host_ips.ip = EXCLUDED.ip THEN site_host_ips.country
         ELSE NULL
       END,
       updated_at = GREATEST(site_host_ips.updated_at, EXCLUDED.updated_at)`,
    params,
  );
}

async function insertHits(
  manager: { query: (sql: string, params: unknown[]) => Promise<unknown> },
  entries: VisitHitInput[],
  seenAt: Date,
): Promise<void> {
  const params: unknown[] = [];
  const values = entries.map((entry) => {
    const base = params.length;
    params.push(randomUUID(), entry.userKeyId, entry.host, seenAt, entry.hits);
    return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 4}, $${base + 5})`;
  });
  await manager.query(
    `INSERT INTO user_site_hits (id, user_key_id, host, first_seen, last_seen, hits)
     VALUES ${values.join(', ')}
     ON CONFLICT (user_key_id, host) DO UPDATE SET
       hits = user_site_hits.hits + EXCLUDED.hits,
       last_seen = GREATEST(user_site_hits.last_seen, EXCLUDED.last_seen),
       first_seen = LEAST(user_site_hits.first_seen, EXCLUDED.first_seen)`,
    params,
  );
}

async function insertIps(
  manager: { query: (sql: string, params: unknown[]) => Promise<unknown> },
  rows: ClientIpInput[],
  seenAt: Date,
): Promise<void> {
  const unique = new Map<string, ClientIpInput>();
  for (const row of rows) unique.set(`${row.userKeyId}\n${row.ip}`, row);
  const params: unknown[] = [];
  const values = [...unique.values()].map((row) => {
    const base = params.length;
    params.push(randomUUID(), row.userKeyId, row.ip, row.country, seenAt);
    return `($${base + 1}, $${base + 2}, $${base + 3}::inet, $${base + 4}, $${base + 5})`;
  });
  await manager.query(
    `INSERT INTO user_key_ips (id, user_key_id, ip, country, updated_at)
     VALUES ${values.join(', ')}
     ON CONFLICT (user_key_id, ip) DO UPDATE SET
       updated_at = GREATEST(user_key_ips.updated_at, EXCLUDED.updated_at),
       country = COALESCE(EXCLUDED.country, user_key_ips.country)`,
    params,
  );
}

async function listIps(
  db: { query: (sql: string, params: unknown[]) => Promise<unknown> },
  table: 'user_key_ips' | 'user_key_subscription_ips',
  keyIds: string[],
  limit: number,
): Promise<{ total: number; rows: KeyIpRow[] }> {
  if (keyIds.length === 0 || limit <= 0) return { total: 0, rows: [] };
  const totals = (await db.query(
    `SELECT COUNT(*)::int AS total FROM (
       SELECT host(ip) AS ip FROM ${table} WHERE user_key_id = ANY($1::uuid[]) GROUP BY host(ip)
     ) ips`,
    [keyIds],
  )) as { total: number }[];
  const rows = (await db.query(
    `SELECT host(ip) AS ip, MAX(country) AS country, MAX(updated_at) AS updated_at
     FROM ${table}
     WHERE user_key_id = ANY($1::uuid[])
     GROUP BY host(ip)
     ORDER BY MAX(updated_at) DESC, host(ip) ASC
     LIMIT $2`,
    [keyIds, limit],
  )) as { ip: string; country: string | null; updated_at: Date }[];
  return {
    total: totals[0]?.total ?? 0,
    rows: rows.map((row) => ({
      ip: row.ip,
      country: row.country,
      updatedAt: new Date(row.updated_at),
    })),
  };
}
