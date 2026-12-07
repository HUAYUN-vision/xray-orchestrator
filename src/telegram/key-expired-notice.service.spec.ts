import { Logger } from '@nestjs/common';
import type { I18nService } from '../i18n/i18n.service';
import type { ExpiredKey } from '../modules/keys/key-sync.service';
import { KeyExpiredNoticeService } from './key-expired-notice.service';

const EXPIRED = {
  id: '11111111-1111-4111-8111-111111111111',
  userId: 'user-1',
  expiresAt: new Date('2026-01-01T00:00:00Z'),
  trafficUsed: 5,
  trafficLimit: 5,
} satisfies ExpiredKey;

describe('KeyExpiredNoticeService', () => {
  let bot: { api: { sendMessage: jest.Mock } };
  let sync: { onExpired: jest.Mock };
  let users: { findByIds: jest.Mock };
  let menu: { expiredNotice: jest.Mock };
  let service: KeyExpiredNoticeService;

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  beforeEach(() => {
    bot = { api: { sendMessage: jest.fn().mockResolvedValue({}) } };
    sync = { onExpired: jest.fn() };
    users = {
      findByIds: jest.fn().mockResolvedValue([
        { id: 'user-1', telegramId: 42, language: 'en' },
        { id: 'user-2', telegramId: 7, language: null },
      ]),
    };
    menu = {
      expiredNotice: jest.fn((locale: string, key: ExpiredKey) => ({
        text: `notice:${locale}:${key.id}`,
        reply_markup: { inline_keyboard: [[{ text: 'key', callback_data: `k:${key.id}` }]] },
      })),
    };
    const i18n = {
      resolve: (code?: string) => (code === 'en' ? 'en' : 'ru'),
    } as unknown as I18nService;
    service = new KeyExpiredNoticeService(
      bot as never,
      sync as never,
      users as never,
      menu as never,
      i18n,
    );
    service.onModuleInit();
  });

  it('sends the key button and back, and skips a chat that fails', async () => {
    const other: ExpiredKey = {
      ...EXPIRED,
      id: '22222222-2222-4222-8222-222222222222',
      userId: 'user-2',
    };
    const gone: ExpiredKey = {
      ...EXPIRED,
      id: '33333333-3333-4333-8333-333333333333',
      userId: 'missing',
    };
    bot.api.sendMessage.mockRejectedValueOnce(new Error('blocked'));
    const notify = sync.onExpired.mock.calls[0][0] as (keys: ExpiredKey[]) => Promise<void>;

    await notify([EXPIRED, other, gone]);

    expect(menu.expiredNotice).toHaveBeenCalledWith('en', EXPIRED);
    expect(menu.expiredNotice).toHaveBeenCalledWith('ru', other);
    expect(bot.api.sendMessage).toHaveBeenCalledTimes(2);
    expect(bot.api.sendMessage).toHaveBeenNthCalledWith(1, 42, 'notice:en:' + EXPIRED.id, {
      reply_markup: { inline_keyboard: [[{ text: 'key', callback_data: `k:${EXPIRED.id}` }]] },
    });
    expect(bot.api.sendMessage).toHaveBeenNthCalledWith(2, 7, 'notice:ru:' + other.id, {
      reply_markup: { inline_keyboard: [[{ text: 'key', callback_data: `k:${other.id}` }]] },
    });
  });
});
