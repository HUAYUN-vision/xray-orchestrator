import { randomUUID } from 'node:crypto';
import { normalizeHost, parseVisitBatch } from './visit-batch';

const ID = '0b3f2c1e-8a7d-4c3b-9e2f-1a2b3c4d5e6f';

describe('normalizeHost', () => {
  it('lowercases a domain and drops the trailing dot', () => {
    expect(normalizeHost('Example.COM.')).toBe('example.com');
    expect(normalizeHost(' localhost ')).toBe('localhost');
  });

  it('drops ip addresses and junk', () => {
    expect(normalizeHost('8.8.8.8')).toBeNull();
    expect(normalizeHost('[2001:db8::1]')).toBeNull();
    expect(normalizeHost('a..b')).toBeNull();
    expect(normalizeHost('')).toBeNull();
    expect(normalizeHost(`${'a'.repeat(254)}.com`)).toBeNull();
  });
});

describe('parseVisitBatch', () => {
  const batchId = randomUUID();

  it('merges one host and skips a bad row', () => {
    const batch = parseVisitBatch(
      JSON.stringify({
        batchId,
        entries: [
          { userKeyId: ID.toUpperCase(), host: 'Example.COM.', hits: 2 },
          { userKeyId: ID, host: 'example.com', hits: 1 },
          { userKeyId: ID, host: '8.8.8.8', hits: 4 },
          { userKeyId: 'nope', host: 'example.com', hits: 1 },
        ],
      }),
    );
    expect(batch.batchId).toBe(batchId);
    expect(batch.entries).toEqual([{ userKeyId: ID, host: 'example.com', hits: 3 }]);
  });

  it('rejects a payload that has no batch id', () => {
    expect(() => parseVisitBatch('{"entries":[]}')).toThrow(/batch id/);
    expect(() => parseVisitBatch('not json')).toThrow(/not json/);
  });
});
