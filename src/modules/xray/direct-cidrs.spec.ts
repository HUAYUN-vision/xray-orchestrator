import { CN_IPV4_CIDRS, CN_IPV6_CIDRS, RU_IPV4_CIDRS, RU_IPV6_CIDRS } from './direct-cidrs';

describe('direct country prefixes', () => {
  it('keeps the 2026-12-16 ipdeny snapshot', () => {
    expect(RU_IPV4_CIDRS).toHaveLength(11482);
    expect(CN_IPV4_CIDRS).toHaveLength(8815);
    expect(RU_IPV6_CIDRS).toHaveLength(2182);
    expect(CN_IPV6_CIDRS).toHaveLength(2064);
  });

  it('covers Russia and mainland China and leaves other regions out', () => {
    expect(covers4(RU_IPV4_CIDRS, '77.88.8.8')).toBe(true);
    expect(covers4(CN_IPV4_CIDRS, '223.5.5.5')).toBe(true);
    expect(covers4(CN_IPV4_CIDRS, '101.226.62.14')).toBe(true);
    expect(covers4(CN_IPV4_CIDRS, '202.96.128.86')).toBe(true);

    for (const ip of ['8.8.8.8', '1.1.1.1', '118.143.16.1', '203.80.0.1', '10.0.0.1']) {
      expect(covers4(RU_IPV4_CIDRS, ip)).toBe(false);
      expect(covers4(CN_IPV4_CIDRS, ip)).toBe(false);
    }

    expect(covers6(RU_IPV6_CIDRS, '2a02:6b8::feed:0ff')).toBe(true);
    expect(covers6(CN_IPV6_CIDRS, '2400:3200::1')).toBe(true);
    expect(covers6(RU_IPV6_CIDRS, '2001:4860:4860::8888')).toBe(false);
    expect(covers6(CN_IPV6_CIDRS, '2001:4860:4860::8888')).toBe(false);
  });
});

function covers4(cidrs: readonly string[], ip: string): boolean {
  const addr = ipv4(ip);
  return cidrs.some((cidr) => {
    const [net, bits] = cidr.split('/');
    const width = Number(bits);
    const mask = width === 0 ? 0 : (~0 << (32 - width)) >>> 0;
    return (ipv4(net) & mask) === (addr & mask);
  });
}

function ipv4(ip: string): number {
  const part = ip.split('.').map(Number);
  const a = part[0] ?? 0;
  const b = part[1] ?? 0;
  const c = part[2] ?? 0;
  const d = part[3] ?? 0;
  return ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
}

function covers6(cidrs: readonly string[], ip: string): boolean {
  const addr = ipv6(ip);
  return cidrs.some((cidr) => {
    const [net, bits] = cidr.split('/');
    const shift = BigInt(128 - Number(bits));
    return ipv6(net) >> shift === addr >> shift;
  });
}

/** Eight groups, `::` expanded, no zone id. */
function ipv6(ip: string): bigint {
  const head = ip.toLowerCase().split('%', 1)[0] ?? '';
  const halves = head.split('::');
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves[1] ? halves[1].split(':') : [];
  const gap = Array.from({ length: Math.max(0, 8 - left.length - right.length) }, () => '0');
  const groups = halves.length === 1 ? left : [...left, ...gap, ...right];
  return BigInt(`0x${groups.map((group) => group.padStart(4, '0')).join('')}`);
}
