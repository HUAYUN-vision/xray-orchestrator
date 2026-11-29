import { normalizeIp } from '../visits/visit-batch';

/**
 * Public address of a subscription request (D29).
 * A public socket peer is the client: `X-Forwarded-For` is ignored.
 * A private peer is a reverse proxy on this host or the docker network.
 * Then the header is read from the right, and the first public address wins.
 */
export function clientIp(
  peer: string | undefined,
  forwarded: string | string[] | undefined,
): string | null {
  const socket = canonical(peer);
  if (socket && !isPrivate(socket)) return socket;
  if (!socket) return null;
  const header = Array.isArray(forwarded) ? forwarded.join(',') : (forwarded ?? '');
  const hops = header
    .split(',')
    .map((part) => canonical(part))
    .filter((part): part is string => part !== null);
  for (let i = hops.length - 1; i >= 0; i -= 1) {
    const hop = hops[i];
    if (hop && !isPrivate(hop)) return hop;
  }
  return null;
}

function canonical(raw: string | undefined): string | null {
  const ip = normalizeIp(raw ?? '');
  if (!ip) return null;
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip);
  if (!mapped) return ip;
  const hi = Number.parseInt(mapped[1] ?? '', 16);
  const lo = Number.parseInt(mapped[2] ?? '', 16);
  return `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
}

function isPrivate(ip: string): boolean {
  if (ip.includes(':')) {
    return ip === '::1' || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:');
  }
  const [a, b] = ip.split('.').map((part) => Number(part));
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 169 && b === 254) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}
