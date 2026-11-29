import { Logger } from '@nestjs/common';
import type { AppConfigService } from '../../config/app-config.service';
import type { SiteVisitsRepository } from '../../database/repositories/site-visits.repository';
import type { UserKeysRepository } from '../../database/repositories/user-keys.repository';
import type { UsersRepository } from '../../database/repositories/users.repository';
import { I18nService } from '../../i18n/i18n.service';
import type { BotContext } from '../bot-context';
import { SitesAdminHandler } from './sites-admin.handler';

const ADMIN = '0b3f2c1e-8a7d-4c3b-9e2f-1a2b3c4d5e6f';
const USER = '22222222-2222-4222-8222-222222222222';
const KEY = '33333333-3333-4333-8333-333333333333';

describe('SitesAdminHandler', () => {
  let users: { findByTelegramId: jest.Mock; findByIds: jest.Mock };
  let keys: { findByUser: jest.Mock; findById: jest.Mock };
  let visits: { listHosts: jest.Mock };
  let handler: SitesAdminHandler;
  const i18n = new I18nService();

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  beforeEach(() => {
    users = {
      findByTelegramId: jest.fn().mockResolvedValue(null),
      findByIds: jest.fn().mockResolvedValue([]),
    };
    keys = {
      findByUser: jest.fn().mockResolvedValue([{ id: KEY }]),
      findById: jest.fn().mockResolvedValue(null),
    };
    visits = {
      listHosts: jest.fn().mockResolvedValue({
        total: 2,
        rows: [
          { host: 'example.com', hits: 4, lastSeen: new Date('2026-11-29T12:04:00Z') },
          { host: 'a<b>.com', hits: 1, lastSeen: new Date('2026-11-28T01:02:00Z') },
        ],
      }),
    };
    const config = { get: () => [ADMIN] } as unknown as AppConfigService;
    handler = new SitesAdminHandler(
      config,
      users as unknown as UsersRepository,
      keys as unknown as UserKeysRepository,
      visits as unknown as SiteVisitsRepository,
    );
  });

  const ctx = (match = '', userId = ADMIN) => {
    const c = {
      user: { id: userId },
      match,
      t: (key: string, args?: Record<string, string | number>) => i18n.t('ru', key, args),
      reply: jest.fn().mockResolvedValue(undefined),
    };
    return c as typeof c & BotContext;
  };

  it('asks for an id when the command has no argument', async () => {
    const c = ctx('  ');
    await handler.sites(c);
    expect(c.reply.mock.calls[0][0]).toContain('/sites');
    expect(visits.listHosts).not.toHaveBeenCalled();
  });

  it('lists hosts for a telegram id and escapes the host', async () => {
    users.findByTelegramId.mockResolvedValue({ id: USER });
    const c = ctx('42');
    await handler.sites(c);
    expect(users.findByTelegramId).toHaveBeenCalledWith(42);
    expect(visits.listHosts).toHaveBeenCalledWith([KEY], 30);
    const text = c.reply.mock.calls[0][0] as string;
    expect(text).toContain('2 из 2');
    expect(text).toContain('example.com');
    expect(text).toContain('29.11.2026 12:04 UTC');
    expect(text).toContain('соединений: 4');
    expect(text).toContain('a&lt;b&gt;.com');
  });

  it('lists hosts of one key', async () => {
    keys.findById.mockResolvedValue({ id: KEY });
    await handler.sites(ctx(KEY));
    expect(visits.listHosts).toHaveBeenCalledWith([KEY], 30);
  });

  it('says not found for an unknown user and does not list anything', async () => {
    const c = ctx('999');
    await handler.sites(c);
    expect(c.reply.mock.calls[0][0]).toBe('Не найдено.');
    expect(visits.listHosts).not.toHaveBeenCalled();
  });

  it('says there are no visits when the user has none', async () => {
    users.findByIds.mockResolvedValue([{ id: USER }]);
    visits.listHosts.mockResolvedValue({ total: 0, rows: [] });
    const c = ctx(USER);
    await handler.sites(c);
    expect(c.reply.mock.calls[0][0]).toBe('Заходов пока нет.');
  });
});
