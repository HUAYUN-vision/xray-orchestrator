import { lookupAll, pickSiteIp } from './site-ip';

describe('pickSiteIp', () => {
  it('keeps the saved address while it is still in the answer', () => {
    expect(pickSiteIp('203.0.113.9', ['203.0.113.10', '203.0.113.9'])).toBe('203.0.113.9');
  });

  it('replaces the address once it has left the answer and prefers IPv4', () => {
    expect(pickSiteIp('203.0.113.9', ['2001:db8::1', '203.0.113.10'])).toBe('203.0.113.10');
    expect(pickSiteIp('2001:db8::1', ['2001:db8::2'])).toBe('2001:db8::2');
  });

  it('leaves the row alone when DNS has nothing', () => {
    expect(pickSiteIp('203.0.113.9', [])).toBeNull();
    expect(pickSiteIp('203.0.113.9', ['not-an-ip'])).toBeNull();
    expect(pickSiteIp(null, [])).toBeNull();
  });
});

describe('lookupAll', () => {
  it('keeps the other hosts when one lookup fails', async () => {
    const found = await lookupAll(['ok.example', 'bad.example'], (host) => {
      if (host === 'bad.example') return Promise.reject(new Error('servfail'));
      return Promise.resolve(['203.0.113.9', '203.0.113.9']);
    });
    expect(found.get('ok.example')).toEqual(['203.0.113.9', '203.0.113.9']);
    expect(found.get('bad.example')).toEqual([]);
  });
});
