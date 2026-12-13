import BigNumber from 'bignumber.js';
import { Currency } from '../../database/enums';
import type { Locale } from '../../i18n/i18n.constants';
import { I18nService } from '../../i18n/i18n.service';
import { RatesUnavailableError } from '../../modules/rates/exchange-rates.service';
import type { ScreenState } from './screen-state';
import { APP_LINKS, APP_PLATFORMS } from './app-links';
import { MenuService, type MenuView } from './menu.service';

const K = '11111111-1111-4111-8111-111111111111';
const T = '22222222-2222-4222-8222-222222222222';
const URL = `https://bot.test/api/sub/${K}`;
const b = { rub: '150.00', cny: '0.00', usdt: '2.41' };
const exp = Date.UTC(2026, 11, 31) / 1000;

const buttons = (v: MenuView) => v.reply_markup.inline_keyboard.flat();
const data = (v: MenuView) =>
  buttons(v).map((x) => ('callback_data' in x ? x.callback_data : null));

describe('MenuService', () => {
  const i18n = new I18nService();
  const screens = { subscriptionUrl: jest.fn().mockResolvedValue(URL) };
  const purchase = {
    priceIn: jest.fn((tariff: { price: string; currency: Currency }, currency: Currency) =>
      Promise.resolve({
        currency,
        amount: new BigNumber(tariff.price).decimalPlaces(2, BigNumber.ROUND_UP).toFixed(2),
      }),
    ),
  };
  const menu = new MenuService(i18n, screens as never, purchase as never);
  const view = (s: ScreenState, locale: Locale = 'ru') => menu.view(s, locale, 'u1');

  it('home: balance, subscriptions, top-up and language; keys stay off this screen', async () => {
    const v = await view({ s: 'h', n: 1, b, k: [[K, exp, 1]], f: 1 });
    expect(v.text).toContain('150.00 ₽ · 0.00 ¥ · 2.41 $');
    expect(v.text).not.toContain('11111111');
    expect(buttons(v)[0].text).toBe('🔑 Мои подписки');
    expect(data(v)).toEqual(['subs', 'd', 'app', null, 'g']);
    expect(buttons(v)[3]).toEqual({ text: '💬 Поддержка', url: 'https://t.me/huayun_support' });
  });

  it('home without top-up has no top-up button; a message goes on top', async () => {
    const v = await view({ s: 'h', n: 1, b, k: [], m: 'err' });
    expect(v.text.startsWith('⚠️ ')).toBe(true);
    expect(v.text).not.toContain(i18n.t('ru', 'w-no-keys'));
    expect(data(v)).toEqual(['subs', 'app', null, 'g']);
  });

  it('subscriptions: every key, then buy', () => {
    const v = menu.subscriptionsView({ s: 'h', n: 1, b, k: [[K, exp, 1]] }, 'ru');
    expect(v.text).toContain('Мои подписки');
    expect(buttons(v)[0].text).toBe('🟢 11111111 · до 31.12.2026');
    expect(data(v)).toEqual([`k:${K}`, 'b', 'h']);

    const empty = menu.subscriptionsView({ s: 'h', n: 1, b, k: [] }, 'ru');
    expect(empty.text).toContain(i18n.t('ru', 'w-no-keys'));
    expect(data(empty)).toEqual(['b', 'h']);
  });

  it('pay: buttons only for affordable currencies, prices listed when some are not', async () => {
    const v = await view({
      s: 't',
      n: 1,
      i: T,
      d: 30,
      q: 7,
      b,
      o: [
        [Currency.RUB, '199.00'],
        [Currency.USDT, '2.41'],
      ],
      f: 1,
    });
    expect(data(v)).toEqual([`p:${T}:usdt:7:2.41`, 'd', 'b']);
    expect(v.text).toContain('199.00 ₽ · 2.41 $');
  });

  it('key: subscription link in the text with a copy button', async () => {
    const v = await view({ s: 'k', n: 1, i: K, e: exp, a: 1, u: 1, tr: [0, null] });
    expect(v.text).toContain('Трафик: 0 Б, без лимита');
    expect(v.text).toContain(`<code>${URL}</code>`);
    expect(buttons(v)[0]).toEqual({ text: i18n.t('ru', 'sub-copy'), copy_text: { text: URL } });
    expect(data(v)).toEqual([null, `app:k:${K}`, `rn:${K}`, 'subs']);
  });

  it('renewal says that days are added to the end date', async () => {
    const tariffs = await view({
      s: 'b',
      n: 1,
      k: K,
      t: [[T, 30, '199', Currency.RUB, 100 * 1024 ** 3]],
    });
    expect(tariffs.text).toContain(i18n.t('ru', 'w-renew-hint'));
    expect(buttons(tariffs)[0].text).toBe('30 дн. — 199 ₽ · 100 ГБ');
    expect(data(tariffs)).toEqual([`rt:${T}`, `k:${K}`]);

    const buy = await view({
      s: 'b',
      n: 1,
      t: [[T, 30, '0', Currency.RUB, null]],
    });
    expect(buttons(buy)[0].text).toBe('30 дн. — 0 ₽ · безлимит');
    expect(data(buy)).toEqual([`t:${T}`, 'subs']);

    purchase.priceIn.mockResolvedValueOnce({ currency: Currency.RUB, amount: '1610.50' });
    const converted = await view({
      s: 'b',
      n: 1,
      t: [[T, 30, '199', Currency.CNY, null]],
    });
    expect(buttons(converted)[0].text).toBe('30 дн. — 1610.5 ₽ · безлимит');
    expect(purchase.priceIn).toHaveBeenCalledWith(
      { price: '199', currency: Currency.CNY },
      Currency.RUB,
    );

    purchase.priceIn.mockResolvedValueOnce({ currency: Currency.USDT, amount: '2.41' });
    const english = await view(
      { s: 'b', n: 1, t: [[T, 30, '199', Currency.RUB, 100 * 1024 ** 3]] },
      'en',
    );
    expect(buttons(english)[0].text).toBe('30 days — 2.41 $ · 100 GB');
    expect(purchase.priceIn).toHaveBeenCalledWith(
      { price: '199', currency: Currency.RUB },
      Currency.USDT,
    );

    purchase.priceIn.mockRejectedValueOnce(new RatesUnavailableError('cbr'));
    const stored = await view({
      s: 'b',
      n: 1,
      t: [[T, 30, '199', Currency.CNY, null]],
    });
    expect(buttons(stored)[0].text).toBe('30 дн. — 199 ¥ · безлимит');

    const pay = await view({
      s: 't',
      n: 1,
      i: T,
      d: 30,
      q: 7,
      k: K,
      b: { ...b, rub: '500.00' },
      o: [[Currency.RUB, '199.00']],
    });
    expect(pay.text).toContain(i18n.t('ru', 'w-renew-hint'));
    expect(data(pay)).toEqual([`rx:${T}:rub:7:199.00`, `rn:${K}`]);
  });

  it('key list and screen show traffic used out of the limit', async () => {
    const used = 1.5 * 1024 ** 3;
    const limit = 100 * 1024 ** 3;
    const home = menu.subscriptionsView({ s: 'h', n: 1, b, k: [[K, exp, 1, used, limit]] }, 'ru');
    expect(buttons(home)[0].text).toBe('🟢 11111111 · до 31.12.2026 · 1,5 ГБ из 100 ГБ');
    const screen = await view({ s: 'k', n: 1, i: K, e: exp, a: 1, tr: [used, limit] });
    expect(screen.text).toContain('Трафик: 1,5 ГБ из 100 ГБ');
  });

  it('expiry soon notice: the live key buttons and back to the subscription list', () => {
    const first = new Date(exp * 1000);
    const second = new Date(first.getTime() + 3_600_000);
    const v = menu.expirySoonNotice('ru', 24, [
      {
        id: K,
        userId: 'u1',
        expiresAt: first,
        trafficUsed: 0,
        trafficLimit: null,
      },
      {
        id: T,
        userId: 'u1',
        expiresAt: second,
        trafficUsed: 0,
        trafficLimit: 100,
      },
    ]);
    expect(v.text).toBe(i18n.t('ru', 'key-expiry-soon-24'));
    expect(
      menu.expirySoonNotice('ru', 12, [
        { id: K, userId: 'u1', expiresAt: first, trafficUsed: 0, trafficLimit: null },
      ]).text,
    ).toBe(i18n.t('ru', 'key-expiry-soon-12'));
    expect(buttons(v)[0].text).toContain(`🟢 ${K.slice(0, 8)}`);
    expect(buttons(v)[0].text).toContain(i18n.t('ru', 'w-until'));
    expect(buttons(v)[2].text).toBe(`⬅️ ${i18n.t('ru', 'w-back')}`);
    expect(data(v)).toEqual([`k:${K}`, `k:${T}`, 'subs']);
  });

  it('expired notice: the key button and back to the subscription list', () => {
    const v = menu.expiredNotice('ru', {
      id: K,
      userId: 'u1',
      expiresAt: new Date(exp * 1000),
      trafficUsed: 0,
      trafficLimit: null,
    });
    expect(v.text).toBe(i18n.t('ru', 'key-expired-notice'));
    expect(buttons(v)[0].text).toContain(`⚪️ ${K.slice(0, 8)}`);
    expect(buttons(v)[0].text).toContain(i18n.t('ru', 'w-expired'));
    expect(buttons(v)[1].text).toBe(`⬅️ ${i18n.t('ru', 'w-back')}`);
    expect(data(v)).toEqual([`k:${K}`, 'subs']);
  });

  it('expired key: renew and delete, no link', async () => {
    const v = await view({ s: 'k', n: 1, i: K, e: exp, a: 0 });
    expect(v.text).toContain(i18n.t('ru', 'w-expired'));
    expect(data(v)).toEqual([`rn:${K}`, `rm:${K}`, 'subs']);
  });

  it('delete asks for confirmation', async () => {
    const v = await view({ s: 'k', n: 1, i: K, e: exp, a: 0, x: 'del' });
    expect(v.text).toContain(i18n.t('ru', 'w-delete-ask'));
    expect(data(v)).toEqual([`rm!:${K}`, `k:${K}`]);
  });

  it('home does not offer a trial', async () => {
    const v = await view({ s: 'h', n: 1, b, k: [], trial: 3 });
    expect(data(v)).toEqual(['subs', 'app', null, 'g']);
    expect(v.text.toLowerCase()).not.toContain('пробн');
    expect(
      buttons(v)
        .map((x) => x.text)
        .join(' '),
    ).not.toMatch(/пробн|trial/i);
  });

  it('top-up: payment methods, then amounts, then a chain for crypto', async () => {
    const presets: ScreenState = {
      s: 'd',
      n: 1,
      v: 'm',
      b,
      p: [
        [Currency.RUB, ['100', '300', '500', '1000', '5000']],
        [Currency.CNY, ['10']],
        [Currency.USDT, ['5', '10']],
      ],
    };
    const methods = await view(presets);
    expect(data(methods)).toEqual(['d:w', 'd:y', 'd:c', 'h']);
    expect(buttons(methods).map((x) => x.text)).toEqual([
      'WeChat (¥)',
      'ЮKassa (₽)',
      'Криптовалюта ($)',
      '⬅️ Назад',
    ]);

    const yuan = await view({ ...presets, v: 'a', y: Currency.CNY });
    expect(data(yuan)).toEqual(['d:cny:10', 'a:cny', 'd']);

    const rub = await view({ ...presets, v: 'a', y: Currency.RUB });
    expect(rub.reply_markup.inline_keyboard.map((r) => r.length)).toEqual([4, 1, 1, 1]);
    expect(buttons(rub)[0]).toEqual({ text: '100 ₽', callback_data: 'd:rub:100' });
    expect(data(rub)).toContain('a:rub');

    const chains = await view({ ...presets, v: 'c' });
    expect(data(chains)).toEqual(['d:ton', 'd:ethereum', 'd:tron', 'd']);

    const ton = await view({ ...presets, v: 'a', y: Currency.USDT, r: 'ton' });
    expect(data(ton)).toEqual(['d:usdt:5:ton', 'd:usdt:10:ton', 'a:usdt:ton', 'd:c']);
    expect(buttons(ton).map((x) => x.text)).toEqual([
      '5 $',
      '10 $',
      '✏️ Своя сумма, $',
      '⬅️ Назад',
    ]);
  });

  it('custom amount prompt: range in the text, back to the amount screen', () => {
    const v = menu.amountView(Currency.RUB, { min: '100', max: '100000' }, 'ru', 'd:y');
    expect(v.text).toContain('от 100 ₽ до 100000 ₽');
    expect(data(v)).toEqual(['d:y']);
  });

  it('app links: four platforms, then store buttons, back to the key', () => {
    const list = menu.appsView('ru', { platform: null, keyId: null });
    expect(list.text).toContain('Ссылки на приложение');
    expect(data(list)).toEqual(['app:a', 'app:i', 'app:m', 'app:w', 'h']);
    expect(buttons(list).map((x) => x.text)).toEqual([
      'Android',
      'iOS',
      'Mac',
      'Windows',
      '⬅️ Назад',
    ]);

    const fromKey = menu.appsView('ru', { platform: null, keyId: K });
    expect(data(fromKey)).toEqual([
      `app:a:${K}`,
      `app:i:${K}`,
      `app:m:${K}`,
      `app:w:${K}`,
      `k:${K}`,
    ]);

    for (const platform of APP_PLATFORMS) {
      const apps = menu.appsView('en', { platform, keyId: K });
      const rows = apps.reply_markup.inline_keyboard;
      expect(rows.slice(0, -1).map((row) => row[0])).toEqual(
        APP_LINKS[platform].map((app) => ({ text: app.label, url: app.url })),
      );
      expect(rows.at(-1)?.[0]).toEqual({ text: '⬅️ Back', callback_data: `app:k:${K}` });
      for (const app of APP_LINKS[platform]) expect(app.url.startsWith('https://')).toBe(true);
    }
  });

  it('language: every locale, the current one marked', () => {
    const v = menu.languageView('en');
    expect(data(v)).toEqual(['g:ru', 'g:en', 'g:zh', 'h']);
    expect(buttons(v)[1].text).toBe('✅ English');
  });

  it('every callback_data fits the 64-byte limit', async () => {
    const v = await view({
      s: 't',
      n: 1,
      i: T,
      d: 30,
      q: 999999999,
      b: { rub: '9999999.00', cny: '0', usdt: '999999.99' },
      o: [[Currency.USDT, '999999.99']],
    });
    for (const d of data(v)) expect(Buffer.byteLength(d ?? '')).toBeLessThanOrEqual(64);
  });
});
