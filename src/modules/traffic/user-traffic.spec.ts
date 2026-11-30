import { moscowDay, parseUserTraffic } from './user-traffic';

const KEY = '0b3f2c1e-8a7d-4c3b-9e2f-1a2b3c4d5e6f';

describe('parseUserTraffic', () => {
  it('reads uplink and downlink for a user and ignores other counters', () => {
    const raw = JSON.stringify({
      stat: [
        { name: `user>>>${KEY.toUpperCase()}>>>traffic>>>uplink`, value: '10' },
        { name: `user>>>${KEY}>>>traffic>>>downlink`, value: 20 },
        { name: 'inbound>>>vless-in>>>traffic>>>downlink', value: 99 },
        { name: 'user>>>not-a-uuid>>>traffic>>>downlink', value: 5 },
      ],
    });
    expect(parseUserTraffic(raw)).toEqual([{ id: KEY, uplink: 10, downlink: 20 }]);
  });

  it('drops a key whose both directions are zero and accepts an empty payload', () => {
    expect(
      parseUserTraffic(
        JSON.stringify({
          stat: [
            { name: `user>>>${KEY}>>>traffic>>>uplink`, value: 0 },
            { name: `user>>>${KEY}>>>traffic>>>downlink`, value: 0 },
          ],
        }),
      ),
    ).toEqual([]);
    expect(parseUserTraffic('')).toEqual([]);
    expect(parseUserTraffic('{}')).toEqual([]);
  });

  it('rejects a payload that is not statsquery json', () => {
    expect(() => parseUserTraffic('not-json')).toThrow(/not json/);
    expect(() => parseUserTraffic('{"stat":{}}')).toThrow(/not a list/);
  });
});

describe('moscowDay', () => {
  it('uses the Europe/Moscow calendar date', () => {
    expect(moscowDay(new Date('2026-11-30T20:59:00.000Z'))).toBe('2026-11-30');
    expect(moscowDay(new Date('2026-11-30T21:30:00.000Z'))).toBe('2026-12-01');
  });
});
