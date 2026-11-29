import { isIP } from 'node:net';

/** One host of one key inside a batch pulled from a node. */
export interface VisitEntry {
  userKeyId: string;
  host: string;
  hits: number;
}

/** One client address of one key. The port is not included. */
export interface ClientIpEntry {
  userKeyId: string;
  ip: string;
}

/** Summary file the node returns from `visit-pull.sh`. */
export interface VisitBatch {
  batchId: string;
  entries: VisitEntry[];
  ips: ClientIpEntry[];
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

/**
 * One address, no port. IPv6 is compressed to one spelling so two writings of the
 * same address become one row. Must match the node collector. Returns null otherwise.
 */
export function normalizeIp(raw: string): string | null {
  let text = raw.trim().toLowerCase();
  if (text.startsWith('[') && text.endsWith(']')) text = text.slice(1, -1);
  const kind = isIP(text);
  if (kind === 4) return text;
  if (kind === 6) return canonicalIpv6(text);
  return null;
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
  const rec = parsed as { batchId?: unknown; entries?: unknown; ips?: unknown };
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

  const ips = new Map<string, ClientIpEntry>();
  if (Array.isArray(rec.ips)) {
    for (const row of rec.ips) {
      if (!row || typeof row !== 'object') continue;
      const item = row as { userKeyId?: unknown; ip?: unknown };
      if (typeof item.userKeyId !== 'string' || !UUID_RE.test(item.userKeyId)) continue;
      if (typeof item.ip !== 'string') continue;
      const ip = normalizeIp(item.ip);
      if (!ip) continue;
      const userKeyId = item.userKeyId.toLowerCase();
      ips.set(`${userKeyId}\n${ip}`, { userKeyId, ip });
    }
  }
  return {
    batchId: rec.batchId.toLowerCase(),
    entries: [...merged.values()],
    ips: [...ips.values()],
  };
}

function isIpv4(host: string): boolean {
  const parts = host.split('.');
  return parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

/** RFC 5952: lowercase, no leading zeros, the longest run of zeros (the first, when tied) becomes `::`. */
function canonicalIpv6(ip: string): string {
  const head = ip.split('%', 1)[0] ?? ip;
  const halves = head.split('::');
  if (halves.length > 2) return head;
  const expand = (side: string): string[] => {
    if (!side) return [];
    const groups = side.split(':');
    const last = groups[groups.length - 1] ?? '';
    if (!last.includes('.')) return groups;
    const parts = last.split('.').map((part) => Number(part));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n > 255)) return groups;
    const hex = (n: number) => n.toString(16).padStart(2, '0');
    return [
      ...groups.slice(0, -1),
      `${hex(parts[0])}${hex(parts[1])}`,
      `${hex(parts[2])}${hex(parts[3])}`,
    ];
  };
  const left = expand(halves[0] ?? '');
  const right = halves.length === 2 ? expand(halves[1] ?? '') : [];
  const missing = halves.length === 2 ? 8 - left.length - right.length : 0;
  if (missing < 0) return head;
  const groups =
    halves.length === 2 ? [...left, ...Array<string>(missing).fill('0'), ...right] : left;
  if (groups.length !== 8) return head;
  const nums = groups.map((group) => Number.parseInt(group, 16));
  if (nums.some((n) => !Number.isInteger(n) || n > 0xffff)) return head;

  let bestStart = -1;
  let bestLen = 0;
  let index = 0;
  while (index < 8) {
    if (nums[index] !== 0) {
      index += 1;
      continue;
    }
    let end = index;
    while (end < 8 && nums[end] === 0) end += 1;
    if (end - index > bestLen) {
      bestStart = index;
      bestLen = end - index;
    }
    index = end;
  }
  const hex = nums.map((n) => n.toString(16));
  if (bestLen < 2) return hex.join(':');
  return `${hex.slice(0, bestStart).join(':')}::${hex.slice(bestStart + bestLen).join(':')}`;
}
