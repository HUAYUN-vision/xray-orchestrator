import { Logger } from '@nestjs/common';
import type { ServerWithKey } from '../../database/repositories/servers.repository';
import { XrayNodeError } from '../xray/xray-node.client';
import { type ExpiredKey, type ExpirySoonBatch, KeySyncService } from './key-sync.service';

const server = (code: string, enabled = true) =>
  ({ id: code, code, host: `${code}.example.com`, enabled }) as ServerWithKey;
const [A, B, C, D] = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',
  '44444444-4444-4444-8444-444444444444',
];

describe('KeySyncService', () => {
  let keys: Record<string, jest.Mock>;
  let servers: Record<string, jest.Mock>;
  let xray: Record<string, jest.Mock>;
  let service: KeySyncService;

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  beforeEach(() => {
    keys = {
      findExpired: jest.fn().mockResolvedValue([]),
      findDueExpiryWarnings: jest.fn().mockResolvedValue([]),
      claimExpiryWarnings: jest.fn().mockResolvedValue([]),
      markExpired: jest.fn((ids: string[]) => Promise.resolve(ids)),
      findLiveIds: jest.fn().mockResolvedValue([]),
      findDeadIds: jest.fn().mockResolvedValue([]),
      findKnownIds: jest.fn().mockResolvedValue([]),
    };
    servers = {
      findEnabled: jest.fn().mockResolvedValue([server('nl')]),
      findAll: jest.fn().mockResolvedValue([server('nl'), server('off', false)]),
    };
    xray = {
      listClients: jest.fn().mockResolvedValue([]),
      addClients: jest.fn().mockResolvedValue(undefined),
      removeClients: jest.fn().mockResolvedValue(undefined),
    };
    service = new KeySyncService(keys as never, servers as never, xray as never);
  });

  describe('expireKeys', () => {
    beforeEach(() => {
      keys.findDeadIds.mockImplementation((ids: string[]) => Promise.resolve(ids));
    });

    it('marks expired keys and removes them from all servers, including disabled', async () => {
      keys.findExpired.mockResolvedValueOnce([{ id: A }, { id: B }]);
      await expect(service.expireKeys()).resolves.toBe(2);
      expect(keys.markExpired).toHaveBeenCalledWith([A, B]);
      expect(xray.removeClients).toHaveBeenCalledTimes(2);
      expect(xray.removeClients).toHaveBeenCalledWith(server('off', false), [A, B]);
    });

    it('keeps the keys expired when a node is down', async () => {
      keys.findExpired.mockResolvedValueOnce([{ id: A }]);
      xray.removeClients.mockRejectedValueOnce(new XrayNodeError('nl', 'timeout', 'x'));
      await expect(service.expireKeys()).resolves.toBe(1);
      expect(xray.removeClients).toHaveBeenCalledTimes(2);
    });

    it('processes several batches', async () => {
      const full = Array.from({ length: 100 }, (_, i) => ({
        id: `${String(i).padStart(8, '0')}-0000-4000-8000-000000000000`,
      }));
      keys.findExpired.mockResolvedValueOnce(full).mockResolvedValueOnce([{ id: A }]);
      await expect(service.expireKeys()).resolves.toBe(101);
      expect(keys.findExpired).toHaveBeenCalledTimes(2);
    });

    it('does not remove a key that was renewed after it was listed', async () => {
      keys.findExpired.mockResolvedValueOnce([{ id: A }, { id: B }]);
      keys.markExpired.mockResolvedValueOnce([A, B]);
      keys.findDeadIds.mockResolvedValueOnce([A]);
      await expect(service.expireKeys()).resolves.toBe(2);
      expect(xray.removeClients).toHaveBeenCalledWith(server('off', false), [A]);
    });

    it('does nothing when no key expired', async () => {
      const heard: ExpiredKey[][] = [];
      service.onExpired((expired) => {
        heard.push(expired);
      });
      await expect(service.expireKeys()).resolves.toBe(0);
      expect(servers.findAll).not.toHaveBeenCalled();
      expect(heard).toEqual([]);
    });

    it('notifies only keys that stayed expired', async () => {
      const heard: ExpiredKey[][] = [];
      service.onExpired((expired) => {
        heard.push(expired);
      });
      const past = new Date(0);
      const expired = {
        id: A,
        userId: 'user-a',
        expiresAt: past,
        trafficUsed: 10,
        trafficLimit: 10,
      };
      const renewed = {
        id: B,
        userId: 'user-b',
        expiresAt: past,
        trafficUsed: 0,
        trafficLimit: null,
      };
      keys.findExpired.mockResolvedValueOnce([expired, renewed]);
      keys.markExpired.mockResolvedValueOnce([A]);
      keys.findDeadIds.mockResolvedValueOnce([A]);

      await expect(service.expireKeys()).resolves.toBe(1);
      expect(heard).toEqual([
        [
          {
            id: A,
            userId: 'user-a',
            expiresAt: past,
            trafficUsed: 10,
            trafficLimit: 10,
          },
        ],
      ]);
    });

    it('reminds 12h before 24h, and only the keys the claim kept', async () => {
      const heard: ExpirySoonBatch[] = [];
      service.onExpirySoon((batch) => {
        heard.push(batch);
      });
      const soon = {
        id: A,
        userId: 'user-a',
        expiresAt: new Date('2026-12-11T00:00:00Z'),
        trafficUsed: 0,
        trafficLimit: null,
      };
      const extended = {
        id: B,
        userId: 'user-b',
        expiresAt: soon.expiresAt,
        trafficUsed: 0,
        trafficLimit: null,
      };
      keys.findDueExpiryWarnings.mockImplementation((_now: Date, hours: number) =>
        Promise.resolve(hours === 12 ? [soon, extended] : []),
      );
      keys.claimExpiryWarnings.mockResolvedValueOnce([soon]);

      await expect(service.expireKeys()).resolves.toBe(0);

      expect(
        keys.findDueExpiryWarnings.mock.calls.map((call: readonly unknown[]) => {
          if (typeof call[1] !== 'number') throw new Error('hours');
          return call[1];
        }),
      ).toEqual([12, 24]);
      expect(keys.claimExpiryWarnings).toHaveBeenCalledWith([A, B], expect.any(Date), 12);
      expect(heard).toEqual([{ hours: 12, keys: [soon] }]);
      expect(keys.findDueExpiryWarnings.mock.invocationCallOrder[0]).toBeLessThan(
        keys.findExpired.mock.invocationCallOrder[0],
      );
    });

    it('still expires keys when the reminder throws', async () => {
      service.onExpirySoon(() => {
        throw new Error('telegram down');
      });
      const soon = {
        id: A,
        userId: 'user-a',
        expiresAt: new Date(0),
        trafficUsed: 0,
        trafficLimit: null,
      };
      keys.findDueExpiryWarnings.mockResolvedValueOnce([soon]);
      keys.claimExpiryWarnings.mockResolvedValueOnce([soon]);
      keys.findExpired.mockResolvedValueOnce([{ id: B }]);

      await expect(service.expireKeys()).resolves.toBe(1);
      expect(xray.removeClients).toHaveBeenCalled();
    });

    it('still removes keys when the expiry notice throws', async () => {
      service.onExpired(() => {
        throw new Error('telegram down');
      });
      keys.findExpired.mockResolvedValueOnce([
        { id: A, userId: 'user-a', expiresAt: new Date(0), trafficUsed: 0, trafficLimit: null },
      ]);

      await expect(service.expireKeys()).resolves.toBe(1);
      expect(xray.removeClients).toHaveBeenCalled();
    });
  });

  describe('syncAll', () => {
    beforeEach(() => {
      servers.findAll.mockResolvedValue([server('nl')]);
    });

    it('adds missing live keys and removes dead ones, leaving unknown clients alone', async () => {
      // On node: A (live), C (dead in DB), D (unknown to DB). Live: A, B.
      xray.listClients.mockResolvedValue([A, C, D]);
      keys.findLiveIds.mockResolvedValue([A, B]);
      keys.findDeadIds.mockResolvedValue([C]);

      await expect(service.syncAll()).resolves.toEqual([{ server: 'nl', added: 1, removed: 1 }]);
      expect(xray.addClients).toHaveBeenCalledWith(server('nl'), [B]);
      expect(keys.findDeadIds).toHaveBeenCalledWith([C, D]);
      expect(xray.removeClients).toHaveBeenCalledWith(server('nl'), [C]);
    });

    it('splits large additions into chunks', async () => {
      const live = Array.from(
        { length: 120 },
        (_, i) => `${String(i).padStart(8, '0')}-0000-4000-8000-000000000000`,
      );
      keys.findLiveIds.mockResolvedValue(live);
      const [report] = await service.syncAll();
      expect(report.added).toBe(120);
      expect(xray.addClients.mock.calls.map((c: unknown[]) => (c[1] as string[]).length)).toEqual([
        50, 50, 20,
      ]);
    });

    it('reports an unreachable server without failing the others', async () => {
      servers.findAll.mockResolvedValue([server('nl'), server('de')]);
      xray.listClients
        .mockRejectedValueOnce(new XrayNodeError('nl', 'unreachable', 'x'))
        .mockResolvedValueOnce([]);
      keys.findLiveIds.mockResolvedValue([A]);

      const reports = await service.syncAll();
      expect(reports[0]).toMatchObject({ server: 'nl', added: 0, error: expect.any(String) });
      expect(reports[1]).toEqual({ server: 'de', added: 1, removed: 0 });
    });

    it('removes all our keys from a disabled server, leaving unknown clients alone', async () => {
      servers.findAll.mockResolvedValue([server('off', false)]);
      xray.listClients.mockResolvedValue([A, C, D]);
      keys.findKnownIds.mockResolvedValue([A, C]);

      await expect(service.syncAll()).resolves.toEqual([{ server: 'off', added: 0, removed: 2 }]);
      expect(keys.findKnownIds).toHaveBeenCalledWith([A, C, D]);
      expect(xray.removeClients).toHaveBeenCalledWith(server('off', false), [A, C]);
      expect(xray.addClients).not.toHaveBeenCalled();
    });

    it('does not run twice at the same time', async () => {
      let release!: () => void;
      xray.listClients.mockReturnValueOnce(new Promise<string[]>((r) => (release = () => r([]))));
      const first = service.syncAll();
      await expect(service.syncAll()).resolves.toEqual([]);
      release();
      await first;
    });
  });
});
