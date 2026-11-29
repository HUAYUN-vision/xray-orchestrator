/** One host of one key inside a batch pulled from a node. */
export interface VisitEntry {
  userKeyId: string;
  host: string;
  hits: number;
}

/** Summary file the node returns from `visit-pull.sh`. */
export interface VisitBatch {
  batchId: string;
  entries: VisitEntry[];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** A single apply refuses a ridiculous counter so one bad row cannot overflow `hits`. */
const MAX_HITS = 1_000_000;

/**
 * Domain only: lower case, no port, no trailing dot, no IP.
 * The node already does this; we repeat it so a bad row is skipped instead of stored.
 */
export function normalizeHost(raw: string): string | null {
  if (raw.startsWith('[')) return null;
  const host = raw.trim().toLowerCase().replace(/\.+$/, '');
  if (!host || host.length > 253 || !/[a-z]/.test(host) || isIpv4(host)) return null;
  if (
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/.test(host)
  ) {
    return null;
  }
  return host;
}

/** Parses the node payload. A bad batch id throws; a bad row is dropped. */
export function parseVisitBatch(raw: string): VisitBatch {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('visit batch is not json');
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('visit batch is not an object');
  const rec = parsed as { batchId?: unknown; entries?: unknown };
  if (typeof rec.batchId !== 'string' || !UUID_RE.test(rec.batchId)) {
    throw new Error('visit batch has no batch id');
  }
  if (!Array.isArray(rec.entries)) throw new Error('visit batch has no entries');

  const merged = new Map<string, VisitEntry>();
  for (const row of rec.entries) {
    if (!row || typeof row !== 'object') continue;
    const item = row as { userKeyId?: unknown; host?: unknown; hits?: unknown };
    if (typeof item.userKeyId !== 'string' || !UUID_RE.test(item.userKeyId)) continue;
    if (typeof item.host !== 'string') continue;
    const host = normalizeHost(item.host);
    if (!host) continue;
    if (typeof item.hits !== 'number' || !Number.isInteger(item.hits) || item.hits < 1) continue;
    if (item.hits > MAX_HITS) continue;
    const userKeyId = item.userKeyId.toLowerCase();
    const key = `${userKeyId}\n${host}`;
    const prev = merged.get(key);
    if (prev) prev.hits += item.hits;
    else merged.set(key, { userKeyId, host, hits: item.hits });
  }
  return { batchId: rec.batchId.toLowerCase(), entries: [...merged.values()] };
}

function isIpv4(host: string): boolean {
  const parts = host.split('.');
  return parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}
