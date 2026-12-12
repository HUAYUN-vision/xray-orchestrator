import { Logger } from '@nestjs/common';
import type { ExpiryWarning } from '../database/repositories/user-keys.repository';
import type { I18nService } from '../i18n/i18n.service';
import type { ExpirySoonBatch } from '../modules/keys/key-sync.service';
import { KeyExpiryWarningService } from './key-expiry-warning.service';

const KEY_A = '11111111-1111-4111-8111-111111111111';
const KEY_B = '22222222-2222-4222-8222-222222222222';
const KEY_C = '33333333-3333-4333-8333-333333333333';

const warning = (
  id: string,
  userId: string,
  expiresAt = '2026-12-11T00:00:00Z',
): ExpiryWarning => ({
  id,
  userId,
  expiresAt: new Date(expiresAt),
  trafficUsed: 0,
  trafficLimit: null,
});

describe('KeyExpiryWarningService', () => {
  let bot: { api: { sendMessage: jest.Mock } };
  let sync: { onExpirySoon: jest.Mock };
  let users: { findByIds: jest.Mock };
  let menu: { expirySoonNotice: jest.Mock };
  let service: KeyExpiryWarningService;

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  beforeEach(() => {
    bot = { api: { sendMessage: jest.fn().mockResolvedValue({}) } };
    sync = { onExpirySoon: jest.fn() };
    users = {
      findByIds: jest.fn().mockResolvedValue([
        { id: 'user-1', telegramId: 42, language: null },
        { id: 'user-2', telegramId: 7, language: 'en' },
      ]),
    };
    menu = {
      expirySoonNotice: jest.fn((locale: string, hours: number, keys: ExpiryWarning[]) => ({
        text: `soon:${locale}:${hours}:${keys.map((key) => key.id).join(',')}`,
        reply_markup: {
          inline_keyboard: keys.map((key) => [{ text: 'key', callback_data: `k:${key.id}` }]),
        },
      })),
    };
    const i18n = {
      resolve: (code?: string) => (code === 'en' ? 'en' : 'ru'),
    } as unknown as I18nService;
    service = new KeyExpiryWarningService(
      bot as never,
      sync as never,
      users as never,
      menu as never,
      i18n,
    );
    service.onModuleInit();
  });

  const notify = () =>
    sync.onExpirySoon.mock.calls[0][0] as (batch: ExpirySoonBatch) => Promise<void>;

  it('groups keys of one user into one message, soonest first', async () => {
    const later = warning(KEY_B, 'user-1', '2026-12-11T06:00:00Z');
    const sooner = warning(KEY_A, 'user-1', '2026-12-11T01:00:00Z');
    const other = warning(KEY_C, 'user-2');
    const gone = warning('44444444-4444-4444-8444-444444444444', 'missing');

    await notify()({ hours: 12, keys: [later, sooner, other, gone] });

    expect(menu.expirySoonNotice).toHaveBeenCalledWith('ru', 12, [sooner, later]);
    expect(menu.expirySoonNotice).toHaveBeenCalledWith('en', 12, [other]);
    expect(bot.api.sendMessage).toHaveBeenCalledTimes(2);
    expect(bot.api.sendMessage).toHaveBeenNthCalledWith(1, 42, `soon:ru:12:${KEY_A},${KEY_B}`, {
      reply_markup: {
        inline_keyboard: [
          [{ text: 'key', callback_data: `k:${KEY_A}` }],
          [{ text: 'key', callback_data: `k:${KEY_B}` }],
        ],
      },
    });
  });

  it('keeps going when one chat rejects the message', async () => {
    bot.api.sendMessage.mockRejectedValueOnce(new Error('blocked'));
    await notify()({
      hours: 24,
      keys: [warning(KEY_A, 'user-1'), warning(KEY_C, 'user-2')],
    });
    expect(bot.api.sendMessage).toHaveBeenCalledTimes(2);
    expect(bot.api.sendMessage).toHaveBeenNthCalledWith(2, 7, `soon:en:24:${KEY_C}`, {
      reply_markup: { inline_keyboard: [[{ text: 'key', callback_data: `k:${KEY_C}` }]] },
    });
  });
});
