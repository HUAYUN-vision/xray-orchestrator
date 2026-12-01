import { Currency } from '../database/enums';
import { type UsdtNetwork, isUsdtNetwork } from '../modules/payments/usdt-network';

/**
 * Widget state (`chat_data`, ≤ 1 KB) and commands (`request` data, ≤ 64 B).
 * Short keys to stay within the limits; widget.html reads exactly these fields.
 */

/** Message shown on top of the screen; text is `w-m-<code>`. */
export type WidgetMessage =
  | 'ok'
  | 'funds'
  | 'stale'
  | 'price'
  | 'rates'
  | 'srv'
  | 'fail'
  | 'tariff'
  | 'gone'
  | 'link'
  | 'inv'
  | 'payerr'
  | 'dep'
  | 'err'
  | 'trial'
  | 'tried'
  | 'notrial'
  | 'tryfail'
  | 'renewed'
  | 'again'
  | 'del'
  | 'live';

export type Balances = Record<Currency, string>;

interface Base {
  /** Changes on every update, so editMessageWidgetData never gets "not modified". */
  n: number;
  m?: WidgetMessage;
}

/**
 * One key on the home list: id, expiresAt (unix s), active 1/0,
 * then bytes used and the limit (`null` — no limit). The last two are missing on old screens.
 */
export type HomeKey = [string, number, 0 | 1, number?, (number | null)?];

/** Home: balances, keys, `f: 1` if top-up is available. */
export interface HomeState extends Base {
  s: 'h';
  b: Balances;
  k: HomeKey[];
  f?: 1;
  /** Trial length in days, when this user can still claim it (D42). */
  trial?: number;
}

/**
 * Tariffs: `[id, days, price, currency, traffic bytes]`.
 * The last item is `null` when the tariff has no limit, and missing on old screens.
 */
export interface TariffsState extends Base {
  s: 'b';
  t: [string, number, string, Currency, (number | null)?][];
  /** Set when these tariffs renew this key instead of buying a new one. */
  k?: string;
}

/** Payment: tariff, balance seqno, balances and price per currency `[currency, amount]`. */
export interface PayState extends Base {
  s: 't';
  i: string;
  d: number;
  q: number;
  b: Balances;
  o: [Currency, string][];
  /** Top-up is available: offered when the balance is short. */
  f?: 1;
  /** Set when this payment renews a key. The key id is not repeated on each button. */
  k?: string;
}

/**
 * Top-up step (D20). `p` is always the full preset list: already-sent widgets ignore `v`
 * and still render every amount from `p`.
 * `m` — payment methods, `a` — amounts for `y` (and `r` when USDT), `c` — USDT chains.
 */
export interface TopUpState extends Base {
  s: 'd';
  b: Balances;
  v: 'm' | 'a' | 'c';
  y?: Currency;
  r?: UsdtNetwork;
  p: [Currency, string[]][];
}

/**
 * Key: id, expiresAt, active, `u: 1` if a subscription link can be sent.
 * The link itself is not in chat_data: widget messages are protected and copyText
 * does not work there, so the bot sends the link as a regular message (D17).
 */
export interface KeyState extends Base {
  s: 'k';
  i: string;
  e: number;
  a: 0 | 1;
  u?: 1;
  /** `[used bytes, limit bytes]`. `null` limit means unlimited. Missing on old screens. */
  tr?: [number, number | null];
  /** `del` — asking to confirm removal of a key that no longer works. */
  x?: 'del';
}

export type WidgetState = HomeState | TariffsState | PayState | KeyState | TopUpState;

export type WidgetCommand =
  | { c: 'home' }
  | { c: 'tariffs' }
  | { c: 'pay'; tariffId: string }
  | { c: 'buy'; tariffId: string; currency: Currency; seqno: number; amount: string }
  | { c: 'key'; keyId: string }
  | { c: 'link'; keyId: string }
  | { c: 'topup' }
  | { c: 'topupMethod'; method: 'wechat' | 'yookassa' | 'crypto' }
  | { c: 'topupChain'; network: UsdtNetwork }
  | { c: 'invoice'; currency: Currency; amount: string; network?: UsdtNetwork }
  | { c: 'trial' }
  | { c: 'renewTariffs'; keyId: string }
  | { c: 'renewPay'; tariffId: string }
  | { c: 'renew'; tariffId: string; currency: Currency; seqno: number; amount: string }
  | { c: 'deleteAsk'; keyId: string }
  | { c: 'delete'; keyId: string };

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const CURRENCY = Object.values(Currency).join('|');
const BUY_RE = new RegExp(`^p:(${UUID}):(${CURRENCY}):(\\d{1,9}):(\\d{1,12}(?:\\.\\d{1,2})?)$`);
const PAY_RE = new RegExp(`^t:(${UUID})$`);
const KEY_RE = new RegExp(`^k:(${UUID})$`);
const LINK_RE = new RegExp(`^l:(${UUID})$`);
const NETWORK = 'ton|ethereum|tron';
const INVOICE_RE = new RegExp(`^d:(${CURRENCY}):(\\d{1,9}(?:\\.\\d{1,2})?)(?::(${NETWORK}))?$`);
const RENEW_RE = new RegExp(`^rn:(${UUID})$`);
const RENEW_PAY_RE = new RegExp(`^rt:(${UUID})$`);
const RENEW_BUY_RE = new RegExp(
  `^rx:(${UUID}):(${CURRENCY}):(\\d{1,9}):(\\d{1,12}(?:\\.\\d{1,2})?)$`,
);
const DELETE_RE = new RegExp(`^rm:(${UUID})$`);
const DELETE_OK_RE = new RegExp(`^rm!:(${UUID})$`);
const CHAIN_RE = new RegExp(`^d:(${NETWORK})$`);

/** Parses a command from the widget; `null` for anything unexpected. */
export function parseCommand(data: string): WidgetCommand | null {
  if (data === 'h') return { c: 'home' };
  if (data === 'b') return { c: 'tariffs' };
  if (data === 'try') return { c: 'trial' };
  if (data === 'd') return { c: 'topup' };
  if (data === 'd:w') return { c: 'topupMethod', method: 'wechat' };
  if (data === 'd:y') return { c: 'topupMethod', method: 'yookassa' };
  if (data === 'd:c') return { c: 'topupMethod', method: 'crypto' };
  let m = CHAIN_RE.exec(data);
  if (m && isUsdtNetwork(m[1])) return { c: 'topupChain', network: m[1] };
  m = DELETE_OK_RE.exec(data);
  if (m) return { c: 'delete', keyId: m[1] };
  m = DELETE_RE.exec(data);
  if (m) return { c: 'deleteAsk', keyId: m[1] };
  m = RENEW_RE.exec(data);
  if (m) return { c: 'renewTariffs', keyId: m[1] };
  m = RENEW_PAY_RE.exec(data);
  if (m) return { c: 'renewPay', tariffId: m[1] };
  m = RENEW_BUY_RE.exec(data);
  if (m) {
    return {
      c: 'renew',
      tariffId: m[1],
      currency: m[2] as Currency,
      seqno: Number(m[3]),
      amount: m[4],
    };
  }
  m = PAY_RE.exec(data);
  if (m) return { c: 'pay', tariffId: m[1] };
  m = KEY_RE.exec(data);
  if (m) return { c: 'key', keyId: m[1] };
  m = LINK_RE.exec(data);
  if (m) return { c: 'link', keyId: m[1] };
  m = INVOICE_RE.exec(data);
  if (m) {
    const currency = m[1] as Currency;
    const network = m[3];
    if (currency === Currency.USDT) {
      if (network && isUsdtNetwork(network)) {
        return { c: 'invoice', currency, amount: m[2], network };
      }
    } else if (!network) {
      return { c: 'invoice', currency, amount: m[2] };
    }
  }
  m = BUY_RE.exec(data);
  if (m) {
    return {
      c: 'buy',
      tariffId: m[1],
      currency: m[2] as Currency,
      seqno: Number(m[3]),
      amount: m[4],
    };
  }
  return null;
}
