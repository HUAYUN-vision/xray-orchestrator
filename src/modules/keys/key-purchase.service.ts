import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import BigNumber from 'bignumber.js';
import type { Tariff, Transaction, UserKey } from '../../database/entities';
import { Currency } from '../../database/enums';
import type { ServerWithKey } from '../../database/repositories/servers.repository';
import { ServersRepository } from '../../database/repositories/servers.repository';
import { TariffsRepository } from '../../database/repositories/tariffs.repository';
import {
  KeyRenewError,
  type KeyPayment,
  TrialUsedError,
  UserKeysRepository,
} from '../../database/repositories/user-keys.repository';
import { ExchangeRatesService, RatesUnavailableError } from '../rates/exchange-rates.service';
import { SubscriptionService } from '../subscription/subscription.service';
import { XrayService } from '../xray/xray.service';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Prices are shown and charged with 2 decimals, rounded up. */
export const PRICE_SCALE = 2;
const CURRENCIES = Object.values(Currency);

export class KeyPurchaseError extends Error {
  constructor(
    readonly reason:
      | 'tariff_not_found'
      | 'no_servers'
      | 'creation_failed'
      | 'price_changed'
      | 'trial_unavailable'
      | 'trial_used'
      | 'key_not_found'
      | 'key_active',
    detail?: string,
  ) {
    super(detail ? `${reason}: ${detail}` : reason);
    this.name = 'KeyPurchaseError';
  }
}

export interface PurchaseRequest {
  userId: string;
  tariffId: string;
  /** Balance to pay from; the price is converted if the tariff is in another currency. */
  currency: Currency;
  /** Balance seqno shown to the user (protects from double taps). */
  expectedSeqno?: number;
  /** Price shown to the user; the purchase fails with `price_changed` if it is now higher. */
  expectedAmount?: string;
}

/** Paying to extend one key. The tariff is added to that key, not bought as a new one. */
export interface RenewRequest extends PurchaseRequest {
  keyId: string;
}

/** Tariff price in one balance currency. */
export interface PriceQuote {
  currency: Currency;
  /** 2 decimals, e.g. `16.07`. */
  amount: string;
  /** Rate used (units of `currency` per tariff currency unit); absent for the tariff's own currency. */
  rate?: string;
}

export interface PurchaseResult {
  key: UserKey;
  subscriptionUrl: string;
  /** `null` for a free tariff. */
  payment: Transaction | null;
  /** Servers the key could not be added to now; the sync job adds it later. */
  failedServers: string[];
}

/**
 * Buying a key: price → conversion → debit + key row (one DB transaction) →
 * client on every enabled server. Succeeds if at least one server accepted the key;
 * if none did, the key is removed and the money returned.
 *
 * Errors: KeyPurchaseError, InsufficientFundsError, StaleBalanceError, RatesUnavailableError.
 */
@Injectable()
export class KeyPurchaseService {
  private readonly logger = new Logger(KeyPurchaseService.name);

  constructor(
    private readonly tariffs: TariffsRepository,
    private readonly servers: ServersRepository,
    private readonly keys: UserKeysRepository,
    private readonly rates: ExchangeRatesService,
    private readonly xray: XrayService,
    private readonly subscription: SubscriptionService,
  ) {}

  async purchase(req: PurchaseRequest): Promise<PurchaseResult> {
    const tariff = await this.tariffs.findActiveById(req.tariffId);
    if (!tariff) throw new KeyPurchaseError('tariff_not_found', req.tariffId);

    const servers = await this.servers.findEnabled();
    if (servers.length === 0) throw new KeyPurchaseError('no_servers');

    const keyId = randomUUID();
    // Fails before charging if PUBLIC_URL is not configured.
    const subscriptionUrl = this.subscription.buildUrl(keyId);

    const { key, payment } = await this.keys.createPaid(
      {
        id: keyId,
        userId: req.userId,
        tariffId: tariff.id,
        expiresAt: new Date(Date.now() + tariff.durationDays * DAY_MS),
        trafficLimit: tariff.trafficLimit,
      },
      await this.payment(tariff, req),
    );

    const failedServers = await this.place(keyId, servers);

    if (failedServers.length === servers.length) {
      await this.keys.cancelPaid(keyId, payment, 'creation_failed');
      throw new KeyPurchaseError('creation_failed', `no server accepted key ${keyId}`);
    }

    this.logger.log(
      `User ${req.userId} bought key ${keyId} (tariff ${tariff.id}` +
        (payment ? `, ${payment.amount} ${payment.currency})` : ', free)'),
    );
    return { key, subscriptionUrl, payment, failedServers };
  }

  /**
   * Gives the user the active trial tariff once. Same placement as a purchase,
   * without a payment. A claim that no server accepts is released and can be repeated.
   */
  async claimTrial(userId: string): Promise<PurchaseResult> {
    const tariff = await this.tariffs.findActiveTrial();
    if (!tariff) throw new KeyPurchaseError('trial_unavailable');

    const servers = await this.servers.findEnabled();
    if (servers.length === 0) throw new KeyPurchaseError('no_servers');

    const keyId = randomUUID();
    const subscriptionUrl = this.subscription.buildUrl(keyId);
    let key: UserKey;
    try {
      key = await this.keys.createTrial({
        id: keyId,
        userId,
        tariffId: tariff.id,
        expiresAt: new Date(Date.now() + tariff.durationDays * DAY_MS),
        trafficLimit: tariff.trafficLimit,
      });
    } catch (err) {
      if (err instanceof TrialUsedError) throw new KeyPurchaseError('trial_used');
      throw err;
    }

    const failedServers = await this.place(keyId, servers);
    if (failedServers.length === servers.length) {
      await this.keys.releaseTrial(keyId);
      throw new KeyPurchaseError('creation_failed', `no server accepted trial key ${keyId}`);
    }

    this.logger.log(`User ${userId} claimed trial key ${keyId} (tariff ${tariff.id})`);
    return { key, subscriptionUrl, payment: null, failedServers };
  }

  /**
   * Extends a key on any shop tariff. The UUID stays. Days and traffic follow D43.
   * A key that still works is already on the servers, so it is not removed and
   * added again (that would drop the VPN for a moment). A key that does not is
   * placed again; if no server accepts it, the charge is returned and the old
   * term is restored.
   */
  async renew(req: RenewRequest): Promise<PurchaseResult> {
    const tariff = await this.tariffs.findActiveById(req.tariffId);
    if (!tariff) throw new KeyPurchaseError('tariff_not_found', req.tariffId);

    const servers = await this.servers.findEnabled();
    if (servers.length === 0) throw new KeyPurchaseError('no_servers');

    const owned = await this.keys.findOwned(req.keyId, req.userId);
    if (!owned) throw new KeyPurchaseError('key_not_found', req.keyId);

    const subscriptionUrl = this.subscription.buildUrl(req.keyId);
    let renewed: Awaited<ReturnType<UserKeysRepository['renewPaid']>>;
    try {
      renewed = await this.keys.renewPaid(
        req.userId,
        req.keyId,
        {
          tariffId: tariff.id,
          durationDays: tariff.durationDays,
          trafficLimit: tariff.trafficLimit,
        },
        await this.payment(tariff, req),
      );
    } catch (err) {
      if (err instanceof KeyRenewError) throw new KeyPurchaseError('key_not_found', req.keyId);
      throw err;
    }

    let failedServers: string[] = [];
    if (!renewed.wasLive) {
      failedServers = await this.place(req.keyId, servers);
      if (failedServers.length === servers.length) {
        await this.keys.revertRenew(
          req.keyId,
          renewed.previous,
          renewed.payment,
          renewed.key.expiresAt,
        );
        throw new KeyPurchaseError(
          'creation_failed',
          `no server accepted renewed key ${req.keyId}`,
        );
      }
    }

    this.logger.log(
      `User ${req.userId} renewed key ${req.keyId} (tariff ${tariff.id}` +
        (renewed.payment ? `, ${renewed.payment.amount} ${renewed.payment.currency})` : ', free)'),
    );
    return {
      key: renewed.key,
      subscriptionUrl,
      payment: renewed.payment,
      failedServers,
    };
  }

  /**
   * Removes a key that no longer works from the list and from every server.
   * A live key is refused. Nodes that are down are cleaned by the next sync.
   */
  async discard(userId: string, keyId: string): Promise<void> {
    const result = await this.keys.discardOwned(userId, keyId);
    if (result === 'gone') throw new KeyPurchaseError('key_not_found', keyId);
    if (result === 'live') throw new KeyPurchaseError('key_active', keyId);

    const servers = await this.servers.findAll();
    const removed = await Promise.allSettled(servers.map((s) => this.xray.removeClient(s, keyId)));
    removed.forEach((r, i) => {
      if (r.status === 'rejected') {
        this.logger.warn(`Key ${keyId} not removed from ${servers[i].code}: ${String(r.reason)}`);
      }
    });
    this.logger.log(`User ${userId} deleted key ${keyId}`);
  }

  /** Adds the client to every server. Returns the codes that refused it. */
  private async place(keyId: string, servers: ServerWithKey[]): Promise<string[]> {
    const results = await Promise.allSettled(servers.map((s) => this.xray.addClient(s, keyId)));
    const failedServers: string[] = [];
    results.forEach((r, i) => {
      if (r.status === 'rejected') {
        failedServers.push(servers[i].code);
        this.logger.warn(`Key ${keyId} not added to ${servers[i].code}: ${String(r.reason)}`);
      }
    });
    return failedServers;
  }

  /**
   * Tariff price in every balance currency. Currencies that need a rate are skipped
   * when rates are unavailable; the tariff's own currency is always present.
   */
  async quote(tariff: Pick<Tariff, 'price' | 'currency'>): Promise<PriceQuote[]> {
    const out: PriceQuote[] = [];
    for (const currency of CURRENCIES) {
      try {
        out.push(await this.priceIn(tariff, currency));
      } catch (err) {
        if (!(err instanceof RatesUnavailableError)) throw err;
      }
    }
    return out;
  }

  /** Price in one currency. Throws RatesUnavailableError if a needed rate is missing. */
  async priceIn(
    tariff: Pick<Tariff, 'price' | 'currency'>,
    currency: Currency,
  ): Promise<PriceQuote> {
    if (tariff.currency === currency) {
      return { currency, amount: roundPrice(tariff.price) };
    }
    // Rounded up: a converted price never comes out below the tariff price.
    const conv = await this.rates.convert(tariff.price, tariff.currency, currency, 'up');
    return { currency, amount: roundPrice(conv.amount), rate: conv.rate };
  }

  /** What to charge. `null` — free tariff, nothing to charge. */
  private async payment(tariff: Tariff, req: PurchaseRequest): Promise<KeyPayment | null> {
    if (new BigNumber(tariff.price).isZero()) return null;
    const q = await this.priceIn(tariff, req.currency);
    if (req.expectedAmount !== undefined && new BigNumber(q.amount).gt(req.expectedAmount)) {
      throw new KeyPurchaseError('price_changed', `${q.amount} > ${req.expectedAmount}`);
    }
    return {
      currency: req.currency,
      amount: q.amount,
      expectedSeqno: req.expectedSeqno,
      price: q.rate ? { amount: tariff.price, currency: tariff.currency, rate: q.rate } : undefined,
    };
  }
}

function roundPrice(amount: string): string {
  return new BigNumber(amount).decimalPlaces(PRICE_SCALE, BigNumber.ROUND_UP).toFixed(PRICE_SCALE);
}
