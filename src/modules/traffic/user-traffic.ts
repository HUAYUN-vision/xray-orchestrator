/** One key's uplink and downlink from `statsquery`. With `-reset` this is a delta. */
export interface KeyTraffic {
  id: string;
  uplink: number;
  downlink: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NAME_RE = /^user>>>(.+?)>>>traffic>>>(uplink|downlink)$/;

const MOSCOW_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Moscow',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Calendar day in Europe/Moscow, `YYYY-MM-DD` (D31). */
export function moscowDay(at: Date): string {
  return MOSCOW_DAY.format(at);
}

/**
 * Reads `xray api statsquery` JSON. Inbound and other counters are ignored.
 * A key with both directions at zero is omitted. Throws when the payload is not JSON.
 */
export function parseUserTraffic(raw: string): KeyTraffic[] {
  const text = raw.trim();
  if (text.length === 0) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new Error('statsquery is not json');
  }
  if (parsed === null || typeof parsed !== 'object') throw new Error('statsquery is not json');

  const stat = (parsed as { stat?: unknown }).stat;
  if (stat === undefined) return [];
  if (!Array.isArray(stat)) throw new Error('statsquery stat is not a list');

  const byId = new Map<string, KeyTraffic>();
  for (const item of stat) {
    if (item === null || typeof item !== 'object') continue;
    const name = (item as { name?: unknown }).name;
    const value = (item as { value?: unknown }).value;
    if (typeof name !== 'string') continue;
    const match = NAME_RE.exec(name);
    if (!match) continue;
    const id = match[1]?.toLowerCase();
    const direction = match[2];
    if (!id || !UUID_RE.test(id) || (direction !== 'uplink' && direction !== 'downlink')) continue;
    const bytes = readBytes(value);
    if (bytes === null) continue;
    const row = byId.get(id) ?? { id, uplink: 0, downlink: 0 };
    row[direction] = bytes;
    byId.set(id, row);
  }

  return [...byId.values()].filter((row) => row.uplink > 0 || row.downlink > 0);
}

function readBytes(value: unknown): number | null {
  const bytes = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isSafeInteger(bytes) || bytes < 0) return null;
  return bytes;
}
