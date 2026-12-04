import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { AppConfigService } from '../../config/app-config.service';
import type { ServerWithKey } from '../../database/repositories/servers.repository';
import type { ServersRepository } from '../../database/repositories/servers.repository';
import type { TrafficRepository } from '../../database/repositories/traffic.repository';
import type { XrayService } from '../xray/xray.service';
import { TrafficService } from './traffic.service';

const VALUE = '0b3f2c1e-8a7d-4c3b-9e2f-1a2b3c4d5e6f';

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

describe('TrafficService', () => {
  let servers: { findEnabled: jest.Mock };
  let traffic: { add: jest.Mock; addCumulative: jest.Mock };
  let xray: { queryUserTraffic: jest.Mock };
  let config: { isProduction: boolean };
  let service: TrafficService;

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  beforeEach(() => {
    servers = { findEnabled: jest.fn().mockResolvedValue([]) };
    traffic = {
      add: jest.fn().mockResolvedValue(1),
      addCumulative: jest.fn().mockResolvedValue(1),
    };
    xray = { queryUserTraffic: jest.fn().mockResolvedValue('{}') };
    config = { isProduction: true };
    service = new TrafficService(
      config as unknown as AppConfigService,
      servers as unknown as ServersRepository,
      traffic as unknown as TrafficRepository,
      xray as unknown as XrayService,
    );
  });

  it('stores a node poll on the Moscow day and keeps going when another node fails', async () => {
    const nl = server('nl');
    const de = server('de');
    servers.findEnabled.mockResolvedValue([nl, de]);
    xray.queryUserTraffic.mockImplementation((node: ServerWithKey) => {
      if (node.code === 'de') return Promise.reject(new Error('down'));
      return Promise.resolve(
        JSON.stringify({
          stat: [
            { name: `user>>>${VALUE}>>>traffic>>>uplink`, value: 3 },
            { name: `user>>>${VALUE}>>>traffic>>>downlink`, value: 9 },
          ],
        }),
      );
    });

    await service.pollAll(new Date('2026-11-30T21:30:00.000Z'));

    expect(traffic.add).toHaveBeenCalledTimes(1);
    expect(xray.queryUserTraffic).toHaveBeenCalledWith(nl, true);
    expect(traffic.add).toHaveBeenCalledWith(nl.id, '2026-12-01', [
      { keyId: VALUE, upLink: 3, downLink: 9 },
    ]);
    expect(traffic.addCumulative).not.toHaveBeenCalled();
  });

  it('does not reset node counters when the project is not production', async () => {
    config.isProduction = false;
    const nl = server('nl');
    servers.findEnabled.mockResolvedValue([nl]);
    xray.queryUserTraffic.mockResolvedValue(
      JSON.stringify({
        stat: [
          { name: `user>>>${VALUE}>>>traffic>>>uplink`, value: 30 },
          { name: `user>>>${VALUE}>>>traffic>>>downlink`, value: 90 },
        ],
      }),
    );

    await service.pollAll(new Date('2026-11-30T12:00:00.000Z'));

    expect(xray.queryUserTraffic).toHaveBeenCalledWith(nl, false);
    expect(traffic.add).not.toHaveBeenCalled();
    expect(traffic.addCumulative).toHaveBeenCalledWith(nl.id, '2026-11-30', [
      { keyId: VALUE, upLink: 30, downLink: 90 },
    ]);
  });

  it('does not write when the node reports no user traffic', async () => {
    servers.findEnabled.mockResolvedValue([server('nl')]);
    await service.pollAll(new Date('2026-11-30T12:00:00.000Z'));
    expect(traffic.add).not.toHaveBeenCalled();
  });

  it('skips a poll that is already running', async () => {
    let release: () => void = () => undefined;
    servers.findEnabled.mockReturnValue(
      new Promise((resolve) => {
        release = () => resolve([]);
      }),
    );
    const first = service.pollAll();
    await service.pollAll();
    release();
    await first;
    expect(servers.findEnabled).toHaveBeenCalledTimes(1);
  });
});
