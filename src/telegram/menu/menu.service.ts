import { Injectable } from '@nestjs/common';
import BigNumber from 'bignumber.js';
import type { InlineKeyboardButton, InlineKeyboardMarkup } from 'grammy/types';
import { Currency } from '../../database/enums';
import type { Locale } from '../../i18n/i18n.constants';
import { KeyPurchaseService } from '../../modules/keys/key-purchase.service';
import { RatesUnavailableError } from '../../modules/rates/exchange-rates.service';
import {
  type TopUpCurrency,
  USD_PER_STAR,
  type AmountLimits,
} from '../../modules/payments/top-up.service';
import {
  USDT_NETWORK_LABEL,
  type UsdtNetwork,
  isUsdtNetwork,
} from '../../modules/payments/usdt-network';
import { I18nService } from '../../i18n/i18n.service';
import { ScreensService } from './screens.service';
import type { ExpiredKey } from '../../modules/keys/key-sync.service';
import {
  EXPIRY_WARN_24H,
  type ExpiryWarnHours,
  type ExpiryWarning,
} from '../../database/repositories/user-keys.repository';
import type {
  Balances,
  HomeState,
  KeyState,
  PayState,
  TariffsState,
  TopUpState,
  ScreenMessage,
  ScreenState,
} from './screen-state';
import { formatTrafficBytes, trafficLine, trafficRatio } from '../../common/traffic-text';
import { APP_LINKS, APP_PLATFORMS, appBack, appCallback, type AppScreen } from './app-links';
import { date, esc, money, SYMBOL } from './format';
import { currencyForLocale } from './locale-currency';

/** Callback data of the language screen and of a language choice (`g:<code>`). */
export const LANGUAGE_SCREEN = 'g';
export const LANGUAGE_PREFIX = 'g:';
/** Callback data of the subscription list. */
export const SUBSCRIPTIONS_SCREEN = 'subs';
/** Opens the support account named in the profile header. */
export const SUPPORT_URL = 'https://t.me/huayun_support';
/** Callback data of "custom amount": `a:<currency>` or `a:usdt:<network>`. */
export const CUSTOM_AMOUNT_PREFIX = 'a:';

export interface CustomAmount {
  currency: TopUpCurrency;
  network?: UsdtNetwork;
}

/** `a:rub`, `a:cny`, `a:usdt:ton`. `null` when the button is not a custom-amount prompt. */
export function parseCustomAmount(data: string): CustomAmount | null {
  if (!data.startsWith(CUSTOM_AMOUNT_PREFIX)) return null;
  const [code, network] = data.slice(CUSTOM_AMOUNT_PREFIX.length).split(':');
  if (code !== 'rub' && code !== 'cny' && code !== 'usdt' && code !== 'xtr') return null;
  const currency = code as TopUpCurrency;
  if (currency === Currency.USDT) {
    return network && isUsdtNetwork(network) ? { currency, network } : null;
  }
  return network ? null : { currency };
}

/** Screen to open from the custom-amount prompt. */
export function amountBack(target: CustomAmount): string {
  if (target.currency === 'xtr') return 'd:s';
  if (target.network) return `d:${target.network}`;
  if (target.currency === Currency.CNY) return 'd:w';
  if (target.currency === Currency.RUB) return 'd:y';
  return 'd';
}

/** Messages that report success; the rest are shown as warnings. */
const OK_MESSAGES = new Set<ScreenMessage>(['ok', 'link', 'inv', 'dep', 'trial', 'renewed', 'del']);

export interface MenuView {
  text: string;
  reply_markup: InlineKeyboardMarkup;
}

type Row = InlineKeyboardButton[];

/**
 * Text menu with inline buttons (D21). Button data uses the screen command
 * protocol (≤ 64 bytes, see screen-state.ts), plus `g` / `g:<code>` for the language.
 */
@Injectable()
export class MenuService {
  constructor(
    private readonly i18n: I18nService,
    private readonly screens: ScreensService,
    private readonly purchase: KeyPurchaseService,
  ) {}

  async view(state: ScreenState, locale: Locale, userId: string): Promise<MenuView> {
    const t: T = (key, args) => this.i18n.t(locale, key, args);
    let body: { lines: string[]; rows: Row[] };
    switch (state.s) {
      case 'h':
        body = this.home(state, t);
        break;
      case 'b':
        body = await this.tariffs(state, t, locale);
        break;
      case 't':
        body = this.pay(state, t);
        break;
      case 'k':
        body = this.key(
          state,
          t,
          locale,
          state.u ? await this.screens.subscriptionUrl(userId, state.i) : null,
        );
        break;
      case 'd':
        body = this.topUp(state, t);
        break;
    }
    const lines = state.m ? [this.message(state.m, t), '', ...body.lines] : body.lines;
    return { text: lines.join('\n'), reply_markup: { inline_keyboard: body.rows } };
  }

  /** Language choice; the current one is marked. */
  languageView(locale: Locale): MenuView {
    const rows: Row[] = this.i18n.locales.map((l) => [
      {
        text: `${l === locale ? '✅ ' : ''}${this.i18n.t(l, 'language-name')}`,
        callback_data: `${LANGUAGE_PREFIX}${l}`,
      },
    ]);
    rows.push([{ text: this.i18n.t(locale, 'w-back'), callback_data: 'h' }]);
    return {
      text: `🌐 <b>${esc(this.i18n.t(locale, 'menu-language-title'))}</b>`,
      reply_markup: { inline_keyboard: rows },
    };
  }

  /** Every key of the user, then the button that buys a new one (D53). */
  subscriptionsView(s: HomeState, locale: Locale): MenuView {
    const t: T = (key, args) => this.i18n.t(locale, key, args);
    const lines = [`🔑 <b>${t('menu-subs-title')}</b>`];
    if (s.k.length === 0) lines.push('', `<i>${t('w-no-keys')}</i>`);
    const rows: Row[] = s.k.map((key) => [
      { text: keyButton(t, locale, this.i18n, key), callback_data: `k:${key[0]}` },
    ]);
    rows.push(
      [{ text: `🛒 ${t('w-buy')}`, callback_data: 'b' }],
      [{ text: `⬅️ ${t('w-back')}`, callback_data: 'h' }],
    );
    return { text: lines.join('\n'), reply_markup: { inline_keyboard: rows } };
  }

  /**
   * Message sent while these keys are still inside the 24h or 12h window (D59).
   * Buttons are the same shape as the subscription list. Back opens that list.
   */
  expirySoonNotice(locale: Locale, hours: ExpiryWarnHours, keys: ExpiryWarning[]): MenuView {
    const t: T = (id, args) => this.i18n.t(locale, id, args);
    const rows: Row[] = keys.map((key) => {
      const row: HomeState['k'][number] = [
        key.id,
        Math.floor(key.expiresAt.getTime() / 1000),
        1,
        key.trafficUsed,
        key.trafficLimit,
      ];
      return [{ text: keyButton(t, locale, this.i18n, row), callback_data: `k:${key.id}` }];
    });
    rows.push([{ text: `⬅️ ${t('w-back')}`, callback_data: SUBSCRIPTIONS_SCREEN }]);
    return {
      text: t(hours === EXPIRY_WARN_24H ? 'key-expiry-soon-24' : 'key-expiry-soon-12'),
      reply_markup: { inline_keyboard: rows },
    };
  }

  /** Message sent when the hourly job marks this key expired (D56). */
  expiredNotice(locale: Locale, key: ExpiredKey): MenuView {
    const t: T = (id, args) => this.i18n.t(locale, id, args);
    const row: HomeState['k'][number] = [
      key.id,
      Math.floor(key.expiresAt.getTime() / 1000),
      0,
      key.trafficUsed,
      key.trafficLimit,
    ];
    return {
      text: t('key-expired-notice'),
      reply_markup: {
        inline_keyboard: [
          [{ text: keyButton(t, locale, this.i18n, row), callback_data: `k:${key.id}` }],
          [{ text: `⬅️ ${t('w-back')}`, callback_data: SUBSCRIPTIONS_SCREEN }],
        ],
      },
    };
  }

  /**
   * App links (D52). No platform yet: Android, iOS, Mac, Windows.
   * A platform: URL buttons for clients that open the subscription link.
   */
  appsView(locale: Locale, screen: AppScreen): MenuView {
    const t = (key: string) => this.i18n.t(locale, key);
    const back = { text: `⬅️ ${t('w-back')}`, callback_data: appBack(screen) };
    if (!screen.platform) {
      return {
        text: `📲 <b>${esc(t('menu-apps-title'))}</b>\n\n${esc(t('menu-apps-hint'))}`,
        reply_markup: {
          inline_keyboard: [
            ...APP_PLATFORMS.map((platform) => [
              {
                text: t(`menu-apps-${platform}`),
                callback_data: appCallback(platform, screen.keyId),
              },
            ]),
            [back],
          ],
        },
      };
    }
    const links = APP_LINKS[screen.platform].map((app) => [{ text: app.label, url: app.url }]);
    return {
      text: `📲 <b>${esc(t(`menu-apps-${screen.platform}`))}</b>\n\n${esc(t('menu-apps-platform-hint'))}`,
      reply_markup: { inline_keyboard: [...links, [back]] },
    };
  }

  /** Prompt for a custom top-up amount; the amount comes as a text message. */
  amountView(currency: TopUpCurrency, limits: AmountLimits, locale: Locale, back = 'd'): MenuView {
    const t = (key: string, args?: Record<string, string>) => this.i18n.t(locale, key, args);
    const range = { min: money(limits.min, currency), max: money(limits.max, currency) };
    return {
      text: `✏️ <b>${esc(t('menu-topup-custom'))}</b>\n\n${esc(t('menu-topup-amount', range))}`,
      reply_markup: {
        inline_keyboard: [[{ text: `⬅️ ${t('w-back')}`, callback_data: back }]],
      },
    };
  }

  private home(s: HomeState, t: T) {
    const lines = [`💰 <b>${t('w-balance')}</b>`, balances(s.b)];
    const rows: Row[] = [[{ text: `🔑 ${t('menu-subs')}`, callback_data: SUBSCRIPTIONS_SCREEN }]];
    if (s.f) rows.push([{ text: `💳 ${t('w-topup')}`, callback_data: 'd' }]);
    rows.push([{ text: `📲 ${t('menu-apps')}`, callback_data: 'app' }]);
    rows.push([{ text: `💬 ${t('menu-support')}`, url: SUPPORT_URL }]);
    rows.push([{ text: `🌐 ${t('menu-language')}`, callback_data: LANGUAGE_SCREEN }]);
    return { lines, rows };
  }

  private async tariffs(s: TariffsState, t: T, locale: Locale) {
    const lines = [`🛒 <b>${t(s.k ? 'w-renew-title' : 'w-tariffs')}</b>`];
    if (s.k) lines.push('', t('w-renew-hint'));
    if (s.t.length === 0) lines.push(`<i>${t('w-no-tariffs')}</i>`);
    const display = currencyForLocale(locale);
    const rows: Row[] = await Promise.all(
      s.t.map(async ([id, days, price, currency, traffic]) => {
        const shown = await this.buttonPrice(price, currency, display);
        return [
          {
            text: tariffButton(t, locale, days, shown.price, shown.currency, traffic),
            callback_data: s.k ? `rt:${id}` : `t:${id}`,
          },
        ];
      }),
    );
    rows.push([
      { text: `⬅️ ${t('w-back')}`, callback_data: s.k ? `k:${s.k}` : SUBSCRIPTIONS_SCREEN },
    ]);
    return { lines, rows };
  }

  /**
   * Tariff price in the language currency. Same rounding as the charge (`priceIn`).
   * The stored price stays on the tariff. Without a rate the button keeps that price.
   */
  private async buttonPrice(
    price: string,
    currency: Currency,
    display: Currency,
  ): Promise<{ price: string; currency: Currency }> {
    try {
      const quote = await this.purchase.priceIn({ price, currency }, display);
      return { price: trimZeros(quote.amount), currency: display };
    } catch (err) {
      if (!(err instanceof RatesUnavailableError)) throw err;
      return { price: trimZeros(price), currency };
    }
  }

  /** Only the currencies the user can afford get a pay button. */
  private pay(s: PayState, t: T) {
    const lines = [`🧾 <b>${t(s.k ? 'w-renew-title' : 'w-pay-title')}: ${s.d} ${t('w-days')}</b>`];
    if (s.k) lines.push(t('w-renew-hint'));
    lines.push('', `💰 ${balances(s.b)}`);
    const affordable = s.o.filter(([c, amount]) => Number(s.b[c]) >= Number(amount));
    const rows: Row[] = affordable.map(([c, amount]) => [
      {
        text: `${t('w-pay')} ${money(amount, c)}`,
        callback_data: s.k ? `rx:${s.i}:${c}:${s.q}:${amount}` : `p:${s.i}:${c}:${s.q}:${amount}`,
      },
    ]);
    if (affordable.length < s.o.length) {
      const prices = s.o.map(([c, amount]) => money(amount, c)).join(' · ');
      lines.push('', `${t('menu-price')}: ${prices}`);
      if (affordable.length === 0) lines.push(`<i>${t('w-m-funds')}</i>`);
    }
    if (s.f) rows.push([{ text: `💳 ${t('w-topup')}`, callback_data: 'd' }]);
    rows.push([{ text: `⬅️ ${t('w-back')}`, callback_data: s.k ? `rn:${s.k}` : 'b' }]);
    return { lines, rows };
  }

  private key(s: KeyState, t: T, locale: Locale, url: string | null) {
    const lines = [`🔑 <b>${s.i.slice(0, 8)}</b>`, till(t, s.a, s.e, s.tr)];
    if (s.tr) lines.push(esc(trafficLine(this.i18n, locale, s.tr[0], s.tr[1])));
    const rows: Row[] = [];
    if (url) {
      lines.push('', t('w-howto'), '', `<code>${esc(url)}</code>`);
      rows.push([{ text: t('sub-copy'), copy_text: { text: url } }]);
      rows.push([{ text: `📲 ${t('menu-apps')}`, callback_data: `app:k:${s.i}` }]);
    }
    if (s.a === 0 && s.x === 'del') {
      lines.push('', t('w-delete-ask'));
      rows.push(
        [{ text: t('w-delete-yes'), callback_data: `rm!:${s.i}` }],
        [{ text: `⬅️ ${t('w-back')}`, callback_data: `k:${s.i}` }],
      );
      return { lines, rows };
    }
    rows.push([{ text: t('w-renew'), callback_data: `rn:${s.i}` }]);
    if (s.a === 0) rows.push([{ text: t('w-delete'), callback_data: `rm:${s.i}` }]);
    rows.push([{ text: `⬅️ ${t('w-back')}`, callback_data: SUBSCRIPTIONS_SCREEN }]);
    return { lines, rows };
  }

  private topUp(s: TopUpState, t: T) {
    if (s.v === 'a' && s.y) return this.topUpAmounts(s, t);
    if (s.v === 'c') return this.topUpChains(s, t);
    return this.topUpMethods(s, t);
  }

  /** WeChat (¥), YooKassa (₽), cryptocurrency ($). A method is shown only when it has amounts. */
  private topUpMethods(s: TopUpState, t: T) {
    const lines = [
      `💳 <b>${t('w-topup-title')}</b>`,
      '',
      `💰 ${balances(s.b)}`,
      '',
      t('w-topup-method'),
    ];
    const has = new Set(s.p.map(([c]) => c));
    const rows: Row[] = [];
    if (has.has(Currency.CNY)) {
      rows.push([{ text: t('w-topup-wechat'), callback_data: 'd:w' }]);
    }
    if (has.has(Currency.RUB)) {
      rows.push([{ text: t('w-topup-yookassa'), callback_data: 'd:y' }]);
    }
    if (has.has('xtr')) {
      rows.push([{ text: t('w-topup-stars'), callback_data: 'd:s' }]);
    }
    if (has.has(Currency.USDT)) {
      rows.push([{ text: t('w-topup-crypto'), callback_data: 'd:c' }]);
    }
    rows.push([{ text: `⬅️ ${t('w-back')}`, callback_data: 'h' }]);
    return { lines, rows };
  }

  private topUpChains(s: TopUpState, t: T) {
    const lines = [
      `💳 <b>${t('w-topup-title')}</b>`,
      '',
      `💰 ${balances(s.b)}`,
      '',
      t('w-topup-chain'),
    ];
    const rows: Row[] = (Object.keys(USDT_NETWORK_LABEL) as UsdtNetwork[]).map((network) => [
      { text: USDT_NETWORK_LABEL[network], callback_data: `d:${network}` },
    ]);
    rows.push([{ text: `⬅️ ${t('w-back')}`, callback_data: 'd' }]);
    return { lines, rows };
  }

  private topUpAmounts(s: TopUpState, t: T) {
    const currency = s.y!;
    const amounts = s.p.find(([c]) => c === currency)?.[1] ?? [];
    const lines = [
      `💳 <b>${t('w-topup-title')}</b>`,
      '',
      `💰 ${balances(s.b)}`,
      '',
      currency === 'xtr' ? t('w-topup-stars-amount', { rate: USD_PER_STAR }) : t('w-topup-amount'),
    ];
    // Up to 4 amounts per row: wider rows get cut on phones.
    const rows: Row[] = chunk(amounts, 4).map((part) =>
      part.map((a) => ({
        text: money(a, currency),
        callback_data: s.r ? `d:${currency}:${a}:${s.r}` : `d:${currency}:${a}`,
      })),
    );
    if (amounts.length > 0) {
      rows.push([
        {
          text: `✏️ ${t('menu-topup-custom')}, ${SYMBOL[currency]}`,
          callback_data: `${CUSTOM_AMOUNT_PREFIX}${currency}${s.r ? `:${s.r}` : ''}`,
        },
      ]);
    }
    rows.push([{ text: `⬅️ ${t('w-back')}`, callback_data: s.r ? 'd:c' : 'd' }]);
    return { lines, rows };
  }

  private message(m: ScreenMessage, t: T): string {
    return `${OK_MESSAGES.has(m) ? '✅' : '⚠️'} ${t(`w-m-${m}`)}`;
  }
}

type T = (key: string, args?: Record<string, string>) => string;

/** Telegram rejects an inline button whose text is longer than 64 characters. */
const BUTTON_TEXT_MAX = 64;

/** `30 дн. — 199 ₽ · 100 ГБ`. Unlimited is named; a missing limit is an old screen. */
function tariffButton(
  t: T,
  locale: Locale,
  days: number,
  price: string,
  currency: Currency,
  traffic?: number | null,
): string {
  const base = `${days} ${t('w-days')} — ${money(price, currency)}`;
  if (traffic === undefined) return base;
  const label =
    traffic === null ? t('admin-tariff-unlimited') : formatTrafficBytes(traffic, locale);
  const text = `${base} · ${label}`;
  return text.length <= BUTTON_TEXT_MAX ? text : base;
}

function keyButton(t: T, locale: Locale, i18n: I18nService, key: HomeState['k'][number]): string {
  const [id, exp, active, used, limit] = key;
  const traffic =
    used === undefined ? undefined : ([used, limit ?? null] as [number, number | null]);
  const base = `${active ? '🟢' : '⚪️'} ${id.slice(0, 8)} · ${till(t, active, exp, traffic)}`;
  if (used === undefined) return base;
  const withTraffic = `${base} · ${trafficRatio(i18n, locale, used, limit ?? null)}`;
  return withTraffic.length <= BUTTON_TEXT_MAX ? withTraffic : base;
}

function balances(b: Balances): string {
  return Object.values(Currency)
    .map((c) => money(b[c], c))
    .join(' · ');
}

function till(t: T, active: 0 | 1, exp: number, tr?: [number, number | null]): string {
  if (active) return `${t('w-until')} ${date(exp)}`;
  if (tr && tr[1] != null && tr[0] >= tr[1] && exp * 1000 > Date.now()) return t('w-traffic-out');
  return t('w-expired');
}

function trimZeros(amount: string): string {
  return new BigNumber(amount).toFixed();
}

function chunk<V>(items: V[], size: number): V[][] {
  const out: V[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
