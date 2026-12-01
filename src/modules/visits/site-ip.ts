import { Resolver } from 'node:dns/promises';
import { normalizeIp } from './visit-batch';

/** Do not ask DNS again while the stored address is younger than this. */
export const SITE_IP_REFRESH_MS = 12 * 60 * 60 * 1000;

const LOOKUP_TIMEOUT_MS = 2_000;
const LOOKUP_CONCURRENCY = 8;

const resolver = new Resolver({ timeout: 1_000, tries: 1 });

/** Addresses a resolver returned for one host. An empty list means "do not change the row". */
export type HostLookup = (host: string) => Promise<string[]>;

/**
 * One address to store. IPv4 wins over IPv6. The saved address stays while it is
 * still in the answer, so a CDN that rotates records does not rewrite the row
 * on every visit. A missing or failed answer returns null and leaves the row as it is.
 */
export function pickSiteIp(current: string | null, answers: readonly string[]): string | null {
  const v4: string[] = [];
  const v6: string[] = [];
  for (const raw of answers) {
    const ip = normalizeIp(raw);
    if (!ip) continue;
    const list = ip.includes(':') ? v6 : v4;
    if (!list.includes(ip)) list.push(ip);
  }
  const pool = v4.length > 0 ? v4 : v6;
  if (pool.length === 0) return null;
  const saved = current ? normalizeIp(current) : null;
  if (saved && pool.includes(saved)) return saved;
  return pool[0] ?? null;
}

/** System DNS for one host. Failure, timeout and an empty answer are an empty list. */
export async function lookupHost(host: string): Promise<string[]> {
  const [v4, v6] = await Promise.all([
    resolveOrEmpty(() => resolver.resolve4(host)),
    resolveOrEmpty(() => resolver.resolve6(host)),
  ]);
  return [...v4, ...v6];
}

/** Looks up many hosts. One failure does not drop the others. */
export async function lookupAll(
  hosts: readonly string[],
  lookup: HostLookup = lookupHost,
): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>();
  if (hosts.length === 0) return found;
  let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= hosts.length) return;
      const host = hosts[index] ?? '';
      try {
        found.set(host, await lookup(host));
      } catch {
        found.set(host, []);
      }
    }
  };
  const workers = Math.min(LOOKUP_CONCURRENCY, hosts.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return found;
}

async function resolveOrEmpty(query: () => Promise<string[]>): Promise<string[]> {
  try {
    return await withTimeout(query(), LOOKUP_TIMEOUT_MS);
  } catch {
    return [];
  }
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('dns timeout')), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}
