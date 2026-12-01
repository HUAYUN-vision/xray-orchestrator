import { renewedExpiresAt, renewedTraffic } from './key-renew';

const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 5, 1);

describe('renewedExpiresAt', () => {
  it('adds days to an expiry that is still ahead', () => {
    const current = new Date(now + 10 * DAY);
    expect(renewedExpiresAt(current, 30, now).getTime()).toBe(current.getTime() + 30 * DAY);
  });

  it('counts days from now when the expiry is already past', () => {
    const current = new Date(now - 5 * DAY);
    expect(renewedExpiresAt(current, 30, now).getTime()).toBe(now + 30 * DAY);
  });
});

describe('renewedTraffic', () => {
  const open = new Date(now + DAY);
  const closed = new Date(now - DAY);

  it('adds a limited package to the remaining allowance', () => {
    expect(
      renewedTraffic({ expiresAt: open, trafficLimit: 100, trafficUsed: 30 }, 50, now),
    ).toEqual({ trafficLimit: 150, trafficUsed: 30 });
  });

  it('gives the whole new package when the old limit is already used up', () => {
    expect(
      renewedTraffic({ expiresAt: open, trafficLimit: 100, trafficUsed: 120 }, 50, now),
    ).toEqual({ trafficLimit: 170, trafficUsed: 120 });
  });

  it('clears the limit when the new package is unlimited', () => {
    expect(
      renewedTraffic({ expiresAt: open, trafficLimit: 100, trafficUsed: 30 }, null, now),
    ).toEqual({ trafficLimit: null, trafficUsed: 30 });
  });

  it('starts a limited package from zero on an unlimited key', () => {
    expect(
      renewedTraffic({ expiresAt: open, trafficLimit: null, trafficUsed: 900 }, 50, now),
    ).toEqual({ trafficLimit: 50, trafficUsed: 0 });
  });

  it('drops leftover traffic once the term has ended', () => {
    expect(
      renewedTraffic({ expiresAt: closed, trafficLimit: 100, trafficUsed: 20 }, 50, now),
    ).toEqual({ trafficLimit: 50, trafficUsed: 0 });
    expect(
      renewedTraffic({ expiresAt: closed, trafficLimit: 100, trafficUsed: 20 }, null, now),
    ).toEqual({ trafficLimit: null, trafficUsed: 0 });
  });
});
