import { Injectable, Logger } from '@nestjs/common';
import BigNumber from 'bignumber.js';
import { InsufficientFundsError, StaleBalanceError } from '../../database/balance-ops';
import type { BalanceAccount } from '../../database/entities';
import { Currency } from '../../database/enums';
import { keyIsLive } from '../../database/key-live';
import { BalanceRepository } from '../../database/repositories/balance.repository';
import { TariffsRepository } from '../../database/repositories/tariffs.repository';
import { UserKeysRepository } from '../../database/repositories/user-keys.repository';
import { UsersRepository } from '../../database/repositories/users.repository';
import { KeyPurchaseError, KeyPurchaseService } from '../../modules/keys/key-purchase.service';
import { RatesUnavailableError } from '../../modules/rates/exchange-rates.service';
import { SubscriptionService } from '../../modules/subscription/subscription.service';
import { type TopUpCurrency, TopUpService } from '../../modules/payments/top-up.service';
import type { UsdtNetwork } from '../../modules/payments/usdt-network';
import type {
  Balances,
  HomeState,
  KeyState,
  PayState,
  TariffsState,
  TopUpState,
  ScreenCommand,
  ScreenMessage,
  ScreenState,
} from './screen-state';

/**
 * Lists are capped so the menu stays short.
 * Buyers see this many tariffs, shortest first. The admin hint `admin-tariff-add-usage` names this number.
 */
const MAX_KEYS = 6;
export const MAX_TARIFFS = 6;
/** How long a renew screen remembers which key it extends. A restart forgets it (D42). */
const RENEW_MS = 10 * 60_000;

/** Builds menu screens and runs menu commands for a user. */
@Injectable()
export class ScreensService {
  private readonly logger = new Logger(ScreensService.name);
  /** Key being renewed, by user id. The pay button cannot fit a second UUID (D42). */
  private readonly renewals = new Map<string, { keyId: string; until: number }>();

  constructor(
    private readonly balances: BalanceRepository,
    private readonly tariffs: TariffsRepository,
    private readonly keys: UserKeysRepository,
    private readonly purchase: KeyPurchaseService,
    private readonly subscription: SubscriptionService,
    private readonly topUps: TopUpService,
    private readonly users: UsersRepository,
  ) {}

  /** Runs a command and returns the next screen; failures become a message on a screen. */
  async execute(userId: string, cmd: ScreenCommand): Promise<ScreenState> {
    try {
      switch (cmd.c) {
        case 'home':
          return await this.home(userId);
        case 'tariffs':
          this.renewals.delete(userId);
          return await this.tariffList();
        case 'pay':
          return await this.pay(userId, cmd.tariffId);
        case 'key':
        case 'link':
          return await this.key(userId, cmd.keyId);
        case 'buy':
          return await this.buy(userId, cmd);
        case 'trial':
          return await this.claimTrial(userId);
        case 'renewTariffs':
          return await this.renewTariffs(userId, cmd.keyId);
        case 'renewPay':
          return await this.renewPay(userId, cmd.tariffId);
        case 'renew':
          return await this.renew(userId, cmd);
        case 'deleteAsk':
          return await this.deleteAsk(userId, cmd.keyId);
        case 'delete':
          return await this.deleteKey(userId, cmd.keyId);
        // 'invoice' is handled by MenuHandler (it also sends the payment link).
        case 'topup':
        case 'invoice':
          return await this.topUp(userId);
        case 'topupMethod':
          if (cmd.method === 'stars') return await this.topUpAmounts(userId, 'xtr');
          if (cmd.method === 'crypto') return await this.topUpChains(userId);
          return await this.topUpAmounts(
            userId,
            cmd.method === 'wechat' ? Currency.CNY : Currency.RUB,
          );
        case 'topupChain':
          return await this.topUpAmounts(userId, Currency.USDT, cmd.network);
      }
    } catch (err) {
      this.logger.error(`Menu command ${cmd.c} failed for user ${userId}: ${String(err)}`);
      return this.home(userId, 'err');
    }
  }

  async home(userId: string, m?: ScreenMessage): Promise<HomeState> {
    this.renewals.delete(userId);
    const [account, keys, user, trial] = await Promise.all([
      this.balances.findByUserId(userId),
      this.keys.findByUser(userId, MAX_KEYS),
      this.users.findById(userId),
      this.tariffs.findActiveTrial(),
    ]);
    const now = Date.now();
    const offer = trial && user && !user.trialKeyId ? trial.durationDays : undefined;
    return {
      s: 'h',
      n: now,
      m,
      b: balances(account),
      k: keys.map((k) => [
        k.id,
        unix(k.expiresAt),
        keyIsLive(k, now) ? 1 : 0,
        k.trafficUsed ?? 0,
        k.trafficLimit ?? null,
      ]),
      f: this.topUpFlag(),
      ...(offer ? { trial: offer } : {}),
    };
  }

  /** Payment methods; with top-up off, home with "payerr". */
  async topUp(userId: string, m?: ScreenMessage): Promise<TopUpState | HomeState> {
    const state = await this.topUpBase(userId, m);
    return state ?? this.home(userId, 'payerr');
  }

  /** Amount buttons for one method. USDT needs a chain. Unknown method → methods. */
  async topUpAmounts(
    userId: string,
    currency: TopUpCurrency,
    network?: UsdtNetwork,
    m?: ScreenMessage,
  ): Promise<TopUpState | HomeState> {
    const state = await this.topUpBase(userId, m);
    if (!state) return this.home(userId, 'payerr');
    const offered = state.p.some(([c]) => c === currency);
    const chainOk = (currency === Currency.USDT) === Boolean(network);
    if (!offered || !chainOk) return state;
    return { ...state, v: 'a', y: currency, ...(network ? { r: network } : {}) };
  }

  /** USDT chains; without USDT presets, the method list. */
  async topUpChains(userId: string, m?: ScreenMessage): Promise<TopUpState | HomeState> {
    const state = await this.topUpBase(userId, m);
    if (!state) return this.home(userId, 'payerr');
    if (!state.p.some(([c]) => c === Currency.USDT)) return state;
    return { ...state, v: 'c' };
  }

  private async topUpBase(userId: string, m?: ScreenMessage): Promise<TopUpState | null> {
    const presets = this.topUps.presets();
    if (presets.length === 0) return null;
    const account = await this.balances.findByUserId(userId);
    return { s: 'd', n: Date.now(), m, v: 'm', b: balances(account), p: presets };
  }

  private topUpFlag(): 1 | undefined {
    return this.topUps.presets().length > 0 ? 1 : undefined;
  }

  private async tariffList(m?: ScreenMessage): Promise<TariffsState> {
    const list = await this.tariffs.findActive();
    return {
      s: 'b',
      n: Date.now(),
      m,
      t: list
        .slice(0, MAX_TARIFFS)
        .map((t) => [t.id, t.durationDays, trimZeros(t.price), t.currency, t.trafficLimit ?? null]),
    };
  }

  private async pay(
    userId: string,
    tariffId: string,
    m?: ScreenMessage,
  ): Promise<PayState | TariffsState> {
    const [tariff, account] = await Promise.all([
      this.tariffs.findActiveById(tariffId),
      this.balances.findByUserId(userId),
    ]);
    if (!tariff) return this.tariffList('tariff');
    const quotes = await this.purchase.quote(tariff);
    return {
      s: 't',
      n: Date.now(),
      m,
      i: tariff.id,
      d: tariff.durationDays,
      q: account?.seqno ?? 0,
      b: balances(account),
      o: quotes.map((q) => [q.currency, q.amount]),
      f: this.topUpFlag(),
    };
  }

  /** Key screen; a missing or foreign key goes home with "gone". */
  async key(userId: string, keyId: string, m?: ScreenMessage): Promise<KeyState | HomeState> {
    this.renewals.delete(userId);
    const key = await this.keys.findOwned(keyId, userId);
    if (!key) return this.home(userId, 'gone');
    const active = keyIsLive(key);
    return {
      s: 'k',
      n: Date.now(),
      m,
      i: key.id,
      e: unix(key.expiresAt),
      a: active ? 1 : 0,
      u: active && this.buildUrl(key.id) ? 1 : undefined,
      tr: [key.trafficUsed ?? 0, key.trafficLimit ?? null],
    };
  }

  /** Subscription URL of the user's active key; `null` if unavailable. */
  async subscriptionUrl(userId: string, keyId: string): Promise<string | null> {
    const key = await this.keys.findOwned(keyId, userId);
    if (!key || !keyIsLive(key)) return null;
    return this.buildUrl(key.id);
  }

  /** `null` if PUBLIC_URL is not set. */
  private buildUrl(keyId: string): string | null {
    try {
      return this.subscription.buildUrl(keyId);
    } catch (err) {
      this.logger.warn(String(err));
      return null;
    }
  }

  private async buy(
    userId: string,
    cmd: Extract<ScreenCommand, { c: 'buy' }>,
  ): Promise<ScreenState> {
    try {
      const res = await this.purchase.purchase({
        userId,
        tariffId: cmd.tariffId,
        currency: cmd.currency,
        expectedSeqno: cmd.seqno,
        expectedAmount: cmd.amount,
      });
      return await this.key(userId, res.key.id, 'ok');
    } catch (err) {
      const m = purchaseMessage(err);
      if (!m) throw err;
      if (m === 'tariff') return this.tariffList(m);
      return this.pay(userId, cmd.tariffId, m);
    }
  }

  private async claimTrial(userId: string): Promise<ScreenState> {
    try {
      const res = await this.purchase.claimTrial(userId);
      return await this.key(userId, res.key.id, 'trial');
    } catch (err) {
      if (!(err instanceof KeyPurchaseError)) throw err;
      if (err.reason === 'trial_used') return this.home(userId, 'tried');
      if (err.reason === 'trial_unavailable') return this.home(userId, 'notrial');
      if (err.reason === 'no_servers') return this.home(userId, 'srv');
      if (err.reason === 'creation_failed') return this.home(userId, 'tryfail');
      throw err;
    }
  }

  /** Shop tariffs that extend this key. Remembers the key for the pay step. */
  private async renewTariffs(
    userId: string,
    keyId: string,
    m?: ScreenMessage,
  ): Promise<ScreenState> {
    const key = await this.keys.findOwned(keyId, userId);
    if (!key) return this.home(userId, 'gone');
    this.renewals.set(userId, { keyId, until: Date.now() + RENEW_MS });
    const state = await this.tariffList(m);
    return { ...state, k: keyId };
  }

  private async renewPay(
    userId: string,
    tariffId: string,
    m?: ScreenMessage,
  ): Promise<ScreenState> {
    const pending = this.pendingRenewal(userId);
    if (!pending) return this.home(userId, 'again');
    const [tariff, account] = await Promise.all([
      this.tariffs.findActiveById(tariffId),
      this.balances.findByUserId(userId),
    ]);
    if (!tariff) return this.renewTariffs(userId, pending.keyId, 'tariff');
    const quotes = await this.purchase.quote(tariff);
    return {
      s: 't',
      n: Date.now(),
      m,
      i: tariff.id,
      d: tariff.durationDays,
      q: account?.seqno ?? 0,
      b: balances(account),
      o: quotes.map((q) => [q.currency, q.amount]),
      f: this.topUpFlag(),
      k: pending.keyId,
    };
  }

  private async renew(
    userId: string,
    cmd: Extract<ScreenCommand, { c: 'renew' }>,
  ): Promise<ScreenState> {
    const pending = this.pendingRenewal(userId);
    if (!pending) return this.home(userId, 'again');
    try {
      const res = await this.purchase.renew({
        userId,
        keyId: pending.keyId,
        tariffId: cmd.tariffId,
        currency: cmd.currency,
        expectedSeqno: cmd.seqno,
        expectedAmount: cmd.amount,
      });
      return await this.key(userId, res.key.id, 'renewed');
    } catch (err) {
      if (!(err instanceof KeyPurchaseError)) throw err;
      if (err.reason === 'key_not_found') return this.home(userId, 'gone');
      if (err.reason === 'key_active') return this.key(userId, pending.keyId, 'live');
      if (err.reason === 'tariff_not_found')
        return this.renewTariffs(userId, pending.keyId, 'tariff');
      const message = purchaseMessage(err);
      if (!message) throw err;
      return this.renewPay(userId, cmd.tariffId, message);
    }
  }

  private async deleteAsk(userId: string, keyId: string): Promise<ScreenState> {
    const state = await this.key(userId, keyId);
    if (state.s !== 'k' || state.a === 1) return state;
    return { ...state, x: 'del' };
  }

  private async deleteKey(userId: string, keyId: string): Promise<ScreenState> {
    try {
      await this.purchase.discard(userId, keyId);
      return await this.home(userId, 'del');
    } catch (err) {
      if (!(err instanceof KeyPurchaseError)) throw err;
      if (err.reason === 'key_active') return this.key(userId, keyId, 'live');
      return this.home(userId, 'gone');
    }
  }

  /** The remembered key, or `null` when the renew screen has expired. */
  private pendingRenewal(userId: string): { keyId: string } | null {
    const row = this.renewals.get(userId);
    if (!row) return null;
    if (row.until < Date.now()) {
      this.renewals.delete(userId);
      return null;
    }
    return row;
  }
}

function purchaseMessage(err: unknown): ScreenMessage | null {
  if (err instanceof InsufficientFundsError) return 'funds';
  if (err instanceof StaleBalanceError) return 'stale';
  if (err instanceof RatesUnavailableError) return 'rates';
  if (err instanceof KeyPurchaseError) {
    switch (err.reason) {
      case 'tariff_not_found':
        return 'tariff';
      case 'no_servers':
        return 'srv';
      case 'creation_failed':
        return 'fail';
      case 'price_changed':
        return 'price';
      case 'trial_unavailable':
      case 'trial_used':
      case 'key_not_found':
      case 'key_active':
        return null;
    }
  }
  return null;
}

/** Balances with 2 decimals, rounded down: never show more than the user has. */
function balances(account: BalanceAccount | null): Balances {
  const out = {} as Balances;
  for (const c of Object.values(Currency)) {
    out[c] = new BigNumber(account?.[c] ?? 0).decimalPlaces(2, BigNumber.ROUND_DOWN).toFixed(2);
  }
  return out;
}

function trimZeros(amount: string): string {
  return new BigNumber(amount).toFixed();
}

function unix(date: Date): number {
  return Math.floor(date.getTime() / 1000);
}
