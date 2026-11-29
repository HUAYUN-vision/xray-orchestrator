import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';

export interface VisitHitInput {
  userKeyId: string;
  host: string;
  hits: number;
}

export interface ApplyBatch {
  serverId: string;
  batchId: string;
  entries: VisitHitInput[];
  seenAt: Date;
}

export interface SiteHostRow {
  host: string;
  hits: number;
  lastSeen: Date;
}

const INSERT_CHUNK = 500;

/**
 * Visit history. The only writer of `user_site_hits` and `site_visit_batches`.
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

      const ids = [...new Set(input.entries.map((entry) => entry.userKeyId))];
      if (ids.length === 0) return 'applied';
      const present: { id: string }[] = await manager.query(
        `SELECT id FROM user_keys WHERE deleted_at IS NULL AND id = ANY($1::uuid[])`,
        [ids],
      );
      const known = new Set(present.map((row) => row.id));
      const entries = input.entries.filter((entry) => known.has(entry.userKeyId));
      for (let i = 0; i < entries.length; i += INSERT_CHUNK) {
        await insertHits(manager, entries.slice(i, i + INSERT_CHUNK), input.seenAt);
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

  /** Hosts across the given keys, newest `last_seen` first. `total` is the number of distinct hosts. */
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
       ORDER BY MAX(last_seen) DESC, host ASC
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

  /** Drops rows whose last visit is older than `before`. */
  async deleteSeenBefore(before: Date): Promise<number> {
    const [, affected] = await this.dataSource.query<[unknown[], number]>(
      `DELETE FROM user_site_hits WHERE last_seen < $1 RETURNING id`,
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
