import { Logger } from '@nestjs/common';
import type { AppConfigService } from '../../config/app-config.service';
import { I18nService } from '../../i18n/i18n.service';
import { GeoAdminHandler } from './geo-admin.handler';

const ADMIN = '0b3f2c1e-8a7d-4c3b-9e2f-1a2b3c4d5e6f';
const KEY = '11111111-1111-4111-8111-111111111111';

describe('GeoAdminHandler', () => {
  const i18n = new I18nService();
  let places: { listSubscriptions: jest.Mock; listConnections: jest.Mock };
  let handler: GeoAdminHandler;

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  beforeEach(() => {
    places = {
      listSubscriptions: jest.fn().mockResolvedValue({ total: 0, rows: [] }),
      listConnections: jest.fn().mockResolvedValue({ total: 0, rows: [] }),
    };
    const config = { get: () => [ADMIN] } as unknown as AppConfigService;
    handler = new GeoAdminHandler(
      config,
      { findByTelegramId: jest.fn(), findByIds: jest.fn().mockResolvedValue([]) } as never,
      { findByUser: jest.fn(), findById: jest.fn().mockResolvedValue({ id: KEY }) } as never,
      places as never,
    );
  });

  const ctx = (match = '') => ({
    user: { id: ADMIN },
    match,
    locale: 'ru' as const,
    t: (key: string, args?: Record<string, string | number>) => i18n.t('ru', key, args),
    reply: jest.fn().mockResolvedValue(undefined),
  });

  it('shows the two lists separately', async () => {
    places.listSubscriptions.mockResolvedValue({
      total: 1,
      rows: [{ ip: '203.0.113.9', country: 'DE', updatedAt: new Date('2026-11-30T12:00:00Z') }],
    });
    places.listConnections.mockResolvedValue({
      total: 1,
      rows: [{ ip: '198.51.100.8', country: 'NL', updatedAt: new Date('2026-11-30T13:00:00Z') }],
    });
    const c = ctx(KEY);
    await handler.geo(c as never);
    const text = c.reply.mock.calls[0][0] as string;
    expect(text).toContain('Подписка');
    expect(text).toContain('Подключения');
    expect(text.indexOf('203.0.113.9')).toBeLessThan(text.indexOf('198.51.100.8'));
    expect(text).toContain('🇩🇪 Германия');
    expect(text).toContain('🇳🇱 Нидерланды');
  });

  it('says there is nothing when both lists are empty', async () => {
    const c = ctx(KEY);
    await handler.geo(c as never);
    expect(c.reply.mock.calls[0][0]).toContain('Адресов пока нет');
  });
});
