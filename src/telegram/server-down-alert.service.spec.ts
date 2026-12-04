import { Logger } from '@nestjs/common';
import type { AppConfigService } from '../config/app-config.service';
import type { ServersRepository } from '../database/repositories/servers.repository';
import type { UsersRepository } from '../database/repositories/users.repository';
import { I18nService } from '../i18n/i18n.service';
import { ServerDownAlertService } from './server-down-alert.service';

const ADMIN_A = '0b3f2c1e-8a7d-4c3b-9e2f-1a2b3c4d5e6f';
const ADMIN_B = '11111111-1111-4111-8111-111111111111';
const HOST = 'de.example.com';

describe('ServerDownAlertService', () => {
  let findUnreachableForAlert: jest.Mock;
  let markUnreachableAlerted: jest.Mock;
  let findByIds: jest.Mock;
  let sendMessage: jest.Mock;
  let minutes: number;
  let service: ServerDownAlertService;
  const server = {
    code: 'de',
    host: HOST,
    unreachableSince: new Date('2026-12-04T12:00:00Z'),
  };

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  beforeEach(() => {
    minutes = 60;
    findUnreachableForAlert = jest.fn().mockResolvedValue([]);
    markUnreachableAlerted = jest.fn().mockResolvedValue(undefined);
    findByIds = jest.fn().mockResolvedValue([
      { id: ADMIN_A, telegramId: 42, language: 'en' },
      { id: ADMIN_B, telegramId: 7, language: null },
    ]);
    sendMessage = jest.fn().mockResolvedValue({});
    const config = {
      get: (key: string) =>
        key === 'SERVER_UNREACHABLE_ALERT_MINUTES' ? minutes : [ADMIN_A, ADMIN_B],
    } as unknown as AppConfigService;
    service = new ServerDownAlertService(
      { api: { sendMessage } } as never,
      config,
      { findUnreachableForAlert, markUnreachableAlerted } as unknown as ServersRepository,
      { findByIds } as unknown as UsersRepository,
      new I18nService(),
    );
  });

  it('stays quiet when nothing is due', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(new Date('2026-12-04T12:59:00Z').getTime());
    await expect(service.alert()).resolves.toBe(0);
    expect(findUnreachableForAlert).toHaveBeenCalledWith(new Date('2026-12-04T11:59:00Z'));
    expect(sendMessage).not.toHaveBeenCalled();
    expect(markUnreachableAlerted).not.toHaveBeenCalled();
    now.mockRestore();
  });

  it('messages every admin in their language and stores the attempt afterwards', async () => {
    findUnreachableForAlert.mockResolvedValue([server]);
    const order: string[] = [];
    sendMessage.mockImplementation((chatId: number) => {
      order.push(`send:${chatId}`);
      return chatId === 42 ? Promise.reject(new Error('blocked')) : Promise.resolve();
    });
    markUnreachableAlerted.mockImplementation(() => {
      order.push('mark');
      return Promise.resolve();
    });

    const now = jest.spyOn(Date, 'now').mockReturnValue(new Date('2026-12-04T13:00:00Z').getTime());
    await expect(service.alert()).resolves.toBe(1);
    now.mockRestore();

    expect(findUnreachableForAlert).toHaveBeenCalledWith(new Date('2026-12-04T12:00:00Z'));
    expect(findByIds).toHaveBeenCalledWith([ADMIN_A, ADMIN_B]);
    const sent: [number, string][] = sendMessage.mock.calls.map((call: unknown[]) => [
      call[0] as number,
      String(call[1]),
    ]);
    expect(sent).toEqual([
      [42, expect.stringContaining('was not disabled by an admin')],
      [7, expect.stringContaining('админом не выключен')],
    ]);
    expect(sent[0][1]).toContain('60');
    expect(sent[0][1]).toContain(HOST);
    expect(sent[1][1]).toContain('60');
    expect(order).toEqual(['send:42', 'send:7', 'mark']);
    expect(markUnreachableAlerted).toHaveBeenCalledWith(HOST);
  });

  it('does not start a second pass while the first one is running', async () => {
    let release: (rows: unknown[]) => void = () => undefined;
    findUnreachableForAlert.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const first = service.alert();
    await expect(service.alert()).resolves.toBe(0);
    expect(findUnreachableForAlert).toHaveBeenCalledTimes(1);
    release([]);
    await expect(first).resolves.toBe(0);
  });
});
