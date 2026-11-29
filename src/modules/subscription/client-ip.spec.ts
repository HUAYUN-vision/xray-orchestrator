import { clientIp } from './client-ip';

describe('clientIp', () => {
  it('keeps a public peer and ignores the forwarded header', () => {
    expect(clientIp('203.0.113.8', '198.51.100.1')).toBe('203.0.113.8');
    expect(clientIp('::ffff:203.0.113.8', '198.51.100.1')).toBe('203.0.113.8');
  });

  it('reads the rightmost public address when the peer is a local proxy', () => {
    expect(clientIp('172.18.0.2', '1.1.1.1, 203.0.113.9')).toBe('203.0.113.9');
    expect(clientIp('::ffff:127.0.0.1', '203.0.113.9, 10.1.1.1')).toBe('203.0.113.9');
    expect(clientIp('10.0.0.2', '198.51.100.4')).toBe('198.51.100.4');
  });

  it('returns nothing for a private peer without a public client', () => {
    expect(clientIp('192.168.1.1', undefined)).toBeNull();
    expect(clientIp('10.0.0.2', '10.1.1.1, 172.16.0.1')).toBeNull();
    expect(clientIp(undefined, '203.0.113.9')).toBeNull();
  });
});
