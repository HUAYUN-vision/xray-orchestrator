import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';

export interface TrafficDelta {
  keyId: string;
  upLink: number;
  downLink: number;
}

const INSERT_CHUNK = 500;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Daily per-server traffic (D31). The only writer of `traffics`.
 * Unknown and deleted keys are skipped. A second poll the same day adds bytes.
 */
@Injectable()
export class TrafficRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Adds a poll's counters. Returns how many key rows were stored. */
  async add(serverId: string, day: string, deltas: TrafficDelta[]): Promise<number> {
    if (!DAY_RE.test(day)) throw new Error(`Invalid traffic day: ${day}`);
    const rows = mergeDeltas(deltas);
    if (rows.length === 0) return 0;
    return this.dataSource.transaction((manager) => insertDeltas(manager, serverId, day, rows));
  }

  /**
   * Local poll without `-reset` (D33). `readings` are absolute counters.
   * Stores the growth since `traffic_counters`. The first reading is stored in full.
   * A counter that shrank was reset outside this process: the new value is stored in full.
   */
  async addCumulative(serverId: string, day: string, readings: TrafficDelta[]): Promise<number> {
    if (!DAY_RE.test(day)) throw new Error(`Invalid traffic day: ${day}`);
    const rows = mergeReadings(readings);
    if (rows.length === 0) return 0;

    return this.dataSource.transaction(async (manager) => {
      const known: { id: string }[] = await manager.query(
        `SELECT id FROM user_keys WHERE deleted_at IS NULL AND id = ANY($1::uuid[])`,
        [rows.map((row) => row.keyId)],
      );
      const live = new Set(known.map((row) => row.id));
      const present = rows.filter((row) => live.has(row.keyId));
      if (present.length === 0) return 0;

      const previous: { key_id: string; up_link: string; down_link: string }[] =
        await manager.query(
          `SELECT key_id, up_link, down_link
           FROM traffic_counters
           WHERE server_id = $1 AND key_id = ANY($2::uuid[])`,
          [serverId, present.map((row) => row.keyId)],
        );
      const seen = new Map(
        previous.map((row) => [
          row.key_id,
          { upLink: Number(row.up_link), downLink: Number(row.down_link) },
        ]),
      );
      const deltas: TrafficDelta[] = [];
      for (const row of present) {
        const before = seen.get(row.keyId);
        const upLink = growth(row.upLink, before?.upLink);
        const downLink = growth(row.downLink, before?.downLink);
        if (upLink > 0 || downLink > 0) deltas.push({ keyId: row.keyId, upLink, downLink });
      }

      await manager.query(
        `INSERT INTO traffic_counters (id, key_id, server_id, up_link, down_link)
         SELECT gen_random_uuid(), x.key_id, $1::uuid, x.up_link, x.down_link
         FROM unnest($2::uuid[], $3::bigint[], $4::bigint[]) AS x(key_id, up_link, down_link)
         ON CONFLICT (key_id, server_id)
         DO UPDATE SET up_link = EXCLUDED.up_link, down_link = EXCLUDED.down_link`,
        [
          serverId,
          present.map((row) => row.keyId),
          present.map((row) => String(row.upLink)),
          present.map((row) => String(row.downLink)),
        ],
      );
      return insertDeltas(manager, serverId, day, deltas);
    });
  }
}

/** Bytes added since the previous absolute reading. A missing or reset counter counts in full. */
function growth(current: number, previous: number | undefined): number {
  if (previous === undefined || current < previous) return current;
  return current - previous;
}

/** Keeps the latest absolute reading when one poll lists a key twice. */
function mergeReadings(readings: TrafficDelta[]): TrafficDelta[] {
  const byKey = new Map<string, TrafficDelta>();
  for (const reading of readings) {
    if (!Number.isSafeInteger(reading.upLink) || !Number.isSafeInteger(reading.downLink)) continue;
    if (reading.upLink < 0 || reading.downLink < 0) continue;
    byKey.set(reading.keyId, { ...reading });
  }
  return [...byKey.values()];
}

async function insertDeltas(
  manager: EntityManager,
  serverId: string,
  day: string,
  rows: TrafficDelta[],
): Promise<number> {
  let stored = 0;
  for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
    const chunk = rows.slice(i, i + INSERT_CHUNK);
    const keyIds = chunk.map((row) => row.keyId);
    const upLinks = chunk.map((row) => String(row.upLink));
    const downLinks = chunk.map((row) => String(row.downLink));
    const written: { key_id: string }[] = await manager.query(
      `INSERT INTO traffics (id, key_id, server_id, up_link, down_link, created_at)
       SELECT gen_random_uuid(), x.key_id, $1::uuid, x.up_link, x.down_link, $2::date
       FROM unnest($3::uuid[], $4::bigint[], $5::bigint[]) AS x(key_id, up_link, down_link)
       JOIN user_keys k ON k.id = x.key_id AND k.deleted_at IS NULL
       ON CONFLICT (key_id, server_id, created_at)
       DO UPDATE SET
         up_link = traffics.up_link + EXCLUDED.up_link,
         down_link = traffics.down_link + EXCLUDED.down_link
       RETURNING key_id`,
      [serverId, day, keyIds, upLinks, downLinks],
    );
    stored += written.length;
    await manager.query(
      `UPDATE user_keys k
       SET traffic_used = k.traffic_used + x.down_link
       FROM unnest($1::uuid[], $2::bigint[]) AS x(key_id, down_link)
       WHERE k.id = x.key_id AND k.deleted_at IS NULL AND x.down_link > 0`,
      [keyIds, downLinks],
    );
  }
  return stored;
}

function mergeDeltas(deltas: TrafficDelta[]): TrafficDelta[] {
  const byKey = new Map<string, TrafficDelta>();
  for (const delta of deltas) {
    if (!Number.isSafeInteger(delta.upLink) || !Number.isSafeInteger(delta.downLink)) continue;
    if (delta.upLink < 0 || delta.downLink < 0) continue;
    if (delta.upLink === 0 && delta.downLink === 0) continue;
    const prev = byKey.get(delta.keyId);
    if (!prev) {
      byKey.set(delta.keyId, { ...delta });
      continue;
    }
    prev.upLink += delta.upLink;
    prev.downLink += delta.downLink;
  }
  return [...byKey.values()];
}
