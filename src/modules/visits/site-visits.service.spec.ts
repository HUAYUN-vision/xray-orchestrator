import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { AppConfigService } from '../../config/app-config.service';
import type { ServerWithKey } from '../../database/repositories/servers.repository';
import type { ServersRepository } from '../../database/repositories/servers.repository';
import type { SiteVisitsRepository } from '../../database/repositories/site-visits.repository';
import type { XrayService } from '../xray/xray.service';
import type { CountryService } from '../geo/country.service';
import { SiteVisitsService } from './site-visits.service';

const BATCH = '11111111-1111-4111-8111-111111111111';
const TEST_VALUE = '0b3f2c1e-8a7d-4c3b-9e2f-1a2b3c4d5e6f';

function server(code: string): ServerWithKey {
  return {
    id: randomUUID(),
    code,
    host: `${code}.example.com`,
    apiPort: 440,
    apiKey: 'k',
    enabled: true,
    unreachableSince: null,
    unreachableAlertedAt: null,
    createdAt: new Date(),
  };
}

describe('SiteVisitsService', () => {
  let servers: { findEnabled: jest.Mock };
  let visits: {
    applyBatch: jest.Mock;
    markAcked: jest.Mock;
    deleteSeenBefore: jest.Mock;
    deleteIpsUpdatedBefore: jest.Mock;
    deleteSubscriptionsUpdatedBefore: jest.Mock;
    deleteSiteIpsUpdatedBefore: jest.Mock;
    deleteAckedBefore: jest.Mock;
    currentSiteIps: jest.Mock;
    saveSiteIps: jest.Mock;
  };
  let siteIps: { lookupAll: jest.Mock };
  let countries: { code: jest.Mock };
  let xray: { pullVisits: jest.Mock; ackVisits: jest.Mock };
  let service: SiteVisitsService;

  const payload = () =>
    JSON.stringify({
      batchId: BATCH,
      entries: [{ userKeyId: TEST_VALUE, host: 'example.com', hits: 1 }],
    });

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  beforeEach(() => {
    servers = { findEnabled: jest.fn().mockResolvedValue([]) };
    visits = {
      applyBatch: jest.fn().mockResolvedValue('applied'),
      markAcked: jest.fn().mockResolvedValue(undefined),
      deleteSeenBefore: jest.fn().mockResolvedValue(0),
      deleteIpsUpdatedBefore: jest.fn().mockResolvedValue(0),
      deleteSubscriptionsUpdatedBefore: jest.fn().mockResolvedValue(0),
      deleteSiteIpsUpdatedBefore: jest.fn().mockResolvedValue(0),
      deleteAckedBefore: jest.fn().mockResolvedValue(0),
      currentSiteIps: jest.fn().mockResolvedValue(new Map()),
      saveSiteIps: jest.fn().mockResolvedValue(undefined),
    };
    siteIps = { lookupAll: jest.fn().mockResolvedValue(new Map()) };
    countries = { code: jest.fn().mockReturnValue(null) };
    xray = {
      pullVisits: jest.fn().mockResolvedValue(null),
      ackVisits: jest.fn().mockResolvedValue(undefined),
    };
    const config = { get: () => 30 } as unknown as AppConfigService;
    service = new SiteVisitsService(
      config,
      servers as unknown as ServersRepository,
      visits as unknown as SiteVisitsRepository,
      xray as unknown as XrayService,
      countries as unknown as CountryService,
      siteIps,
    );
  });

  it('stores a batch and only then asks the node to drop it', async () => {
    const node = server('nl');
    servers.findEnabled.mockResolvedValue([node]);
    xray.pullVisits.mockResolvedValue(payload());
    const order: string[] = [];
    visits.applyBatch.mockImplementation(() => {
      order.push('apply');
      return 'applied';
    });
    xray.ackVisits.mockImplementation(() => {
      order.push('ack');
    });

    await service.pollAll();

    expect(order).toEqual(['apply', 'ack']);
    expect(visits.applyBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        serverId: node.id,
        batchId: BATCH,
        entries: [{ userKeyId: TEST_VALUE, host: 'example.com', hits: 1 }],
        ips: [],
      }),
    );
    expect(visits.markAcked).toHaveBeenCalledWith(node.id, BATCH, expect.any(Date));
    expect(siteIps.lookupAll).toHaveBeenCalledWith(['example.com']);
  });

  it('acks again after a lost ack and does not add the hits a second time', async () => {
    const node = server('nl');
    servers.findEnabled.mockResolvedValue([node]);
    xray.pullVisits.mockResolvedValue(payload());
    xray.ackVisits.mockRejectedValueOnce(new Error('timeout'));
    await service.pollAll();
    expect(visits.markAcked).not.toHaveBeenCalled();

    visits.applyBatch.mockResolvedValue('duplicate');
    xray.ackVisits.mockResolvedValue(undefined);
    await service.pollAll();
    expect(visits.applyBatch).toHaveBeenCalledTimes(2);
    expect(xray.ackVisits).toHaveBeenCalledTimes(2);
    expect(visits.markAcked).toHaveBeenCalledTimes(1);
    expect(siteIps.lookupAll).toHaveBeenCalledTimes(1);
  });

  it('does not ack when the batch was not stored', async () => {
    const node = server('nl');
    servers.findEnabled.mockResolvedValue([node]);
    xray.pullVisits.mockResolvedValue(payload());
    visits.applyBatch.mockRejectedValue(new Error('db down'));
    await service.pollAll();
    expect(xray.ackVisits).not.toHaveBeenCalled();
    expect(siteIps.lookupAll).not.toHaveBeenCalled();
  });

  it('keeps going when one node fails', async () => {
    const down = server('down');
    const up = server('up');
    servers.findEnabled.mockResolvedValue([down, up]);
    xray.pullVisits.mockImplementation((node: ServerWithKey) =>
      node.code === 'down' ? Promise.reject(new Error('unreachable')) : Promise.resolve(null),
    );
    await service.pollAll();
    expect(xray.pullVisits).toHaveBeenCalledTimes(2);
  });

  it('does not start a second poll while the first is still running', async () => {
    let release: () => void = () => undefined;
    servers.findEnabled.mockReturnValue(
      new Promise<unknown>((resolve) => (release = () => resolve([]))),
    );
    const first = service.pollAll();
    await expect(service.pollAll()).resolves.toBeUndefined();
    expect(servers.findEnabled).toHaveBeenCalledTimes(1);
    release();
    await first;
  });

  it('stores the last site address and keeps it while DNS still returns it', async () => {
    const node = server('nl');
    servers.findEnabled.mockResolvedValue([node]);
    xray.pullVisits.mockResolvedValue(payload());
    siteIps.lookupAll.mockResolvedValue(
      new Map([['example.com', ['203.0.113.10', '203.0.113.9']]]),
    );
    countries.code.mockReturnValue('US');

    await service.pollAll();

    expect(countries.code).toHaveBeenCalledWith('203.0.113.10');
    expect(visits.saveSiteIps).toHaveBeenCalledWith(
      [{ host: 'example.com', ip: '203.0.113.10', country: 'US' }],
      expect.any(Date),
    );
  });

  it('does not ask DNS again for an address checked in the last 12 hours', async () => {
    const node = server('nl');
    servers.findEnabled.mockResolvedValue([node]);
    xray.pullVisits.mockResolvedValue(payload());
    visits.currentSiteIps.mockResolvedValue(
      new Map([['example.com', { ip: '203.0.113.9', updatedAt: new Date() }]]),
    );

    await service.pollAll();

    expect(siteIps.lookupAll).not.toHaveBeenCalled();
    expect(visits.saveSiteIps).not.toHaveBeenCalled();
  });

  it('asks DNS again once the stored address is 12 hours old', async () => {
    const node = server('nl');
    servers.findEnabled.mockResolvedValue([node]);
    xray.pullVisits.mockResolvedValue(payload());
    visits.currentSiteIps.mockResolvedValue(
      new Map([
        [
          'example.com',
          { ip: '203.0.113.9', updatedAt: new Date(Date.now() - 12 * 60 * 60 * 1000) },
        ],
      ]),
    );
    siteIps.lookupAll.mockResolvedValue(new Map([['example.com', ['203.0.113.9']]]));
    countries.code.mockReturnValue('DE');

    await service.pollAll();

    expect(siteIps.lookupAll).toHaveBeenCalledWith(['example.com']);
    expect(visits.saveSiteIps).toHaveBeenCalledWith(
      [{ host: 'example.com', ip: '203.0.113.9', country: 'DE' }],
      expect.any(Date),
    );
  });

  it('acks the node even when the site address lookup fails', async () => {
    const node = server('nl');
    servers.findEnabled.mockResolvedValue([node]);
    xray.pullVisits.mockResolvedValue(payload());
    visits.currentSiteIps.mockRejectedValue(new Error('db down'));

    await service.pollAll();

    expect(xray.ackVisits).toHaveBeenCalledTimes(1);
  });

  it('drops visits older than the ttl and confirmed batches from yesterday', async () => {
    const now = Date.now();
    await service.purge();
    const seen = visits.deleteSeenBefore.mock.calls[0][0] as Date;
    const addresses = visits.deleteIpsUpdatedBefore.mock.calls[0][0] as Date;
    const subscriptions = visits.deleteSubscriptionsUpdatedBefore.mock.calls[0][0] as Date;
    const sites = visits.deleteSiteIpsUpdatedBefore.mock.calls[0][0] as Date;
    const acked = visits.deleteAckedBefore.mock.calls[0][0] as Date;
    expect(addresses.getTime()).toBe(seen.getTime());
    expect(subscriptions.getTime()).toBe(seen.getTime());
    expect(sites.getTime()).toBe(seen.getTime());
    expect(now - seen.getTime()).toBeGreaterThan(29 * 24 * 60 * 60 * 1000);
    expect(now - acked.getTime()).toBeGreaterThan(23 * 60 * 60 * 1000);
    expect(now - acked.getTime()).toBeLessThan(25 * 60 * 60 * 1000);
  });
});
