import { Logger } from '@nestjs/common';
import { InsufficientFundsError } from '../../database/balance-ops';
import type { Tariff, Transaction, UserKey } from '../../database/entities';
import { Currency, UserKeyStatus } from '../../database/enums';
import type { ServerWithKey } from '../../database/repositories/servers.repository';
import {
  KeyRenewError,
  TrialUsedError,
  type NewUserKey,
} from '../../database/repositories/user-keys.repository';
import { RatesUnavailableError } from '../rates/exchange-rates.service';
import { XrayNodeError } from '../xray/xray-node.client';
import { KeyPurchaseError, KeyPurchaseService } from './key-purchase.service';

const U = '00000000-0000-4000-8000-000000000001';
const tariff = {
  id: 't1',
  durationDays: 30,
  price: '199.00000000',
  currency: Currency.RUB,
  trafficLimit: null,
  active: true,
} as Tariff;
const server = (code: string) => ({ id: code, code, host: `${code}.example.com` }) as ServerWithKey;
const paymentTx = { id: 'tx1', userId: U, amount: '199.00000000', currency: Currency.RUB };

describe('KeyPurchaseService', () => {
  let deps: {
    tariffs: { findActiveById: jest.Mock; findActiveTrial: jest.Mock };
    servers: { findEnabled: jest.Mock; findAll: jest.Mock };
    keys: {
      createPaid: jest.Mock;
      cancelPaid: jest.Mock;
      createTrial: jest.Mock;
      releaseTrial: jest.Mock;
      findOwned: jest.Mock;
      renewPaid: jest.Mock;
      revertRenew: jest.Mock;
      discardOwned: jest.Mock;
    };
    rates: { convert: jest.Mock };
    xray: { addClient: jest.Mock; removeClient: jest.Mock };
    subscription: { buildUrl: jest.Mock };
  };
  let service: KeyPurchaseService;

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  beforeEach(() => {
    deps = {
      tariffs: {
        findActiveById: jest.fn().mockResolvedValue(tariff),
        findActiveTrial: jest
          .fn()
          .mockResolvedValue({ ...tariff, price: '0', trial: true, durationDays: 3 }),
      },
      servers: {
        findEnabled: jest.fn().mockResolvedValue([server('nl'), server('de')]),
        findAll: jest.fn().mockResolvedValue([server('nl'), server('de')]),
      },
      keys: {
        createPaid: jest.fn((key: NewUserKey, payment: unknown) =>
          Promise.resolve({
            key: key as UserKey,
            payment: payment ? (paymentTx as Transaction) : null,
          }),
        ),
        cancelPaid: jest.fn().mockResolvedValue(true),
        createTrial: jest.fn((key: NewUserKey) => Promise.resolve(key as UserKey)),
        releaseTrial: jest.fn().mockResolvedValue(true),
        findOwned: jest.fn().mockResolvedValue({
          id: 'key-1',
          status: UserKeyStatus.Expired,
          expiresAt: new Date(Date.now() - 1000),
          trafficLimit: null,
          trafficUsed: 0,
        }),
        renewPaid: jest.fn(
          (
            userId: string,
            keyId: string,
            next: { tariffId: string; durationDays: number; trafficLimit: number | null },
            payment: unknown,
          ) =>
            Promise.resolve({
              key: {
                id: keyId,
                userId,
                tariffId: next.tariffId,
                expiresAt: new Date(Date.now() + next.durationDays * 86_400_000),
                trafficLimit: next.trafficLimit,
                status: UserKeyStatus.Active,
                trafficUsed: 0,
              } as UserKey,
              payment: payment ? (paymentTx as Transaction) : null,
              previous: {
                tariffId: 'old',
                status: UserKeyStatus.Expired,
                expiresAt: new Date(0),
                trafficLimit: 10,
                trafficUsed: 10,
              },
              wasLive: false,
            }),
        ),
        revertRenew: jest.fn().mockResolvedValue(true),
        discardOwned: jest.fn().mockResolvedValue('ok'),
      },
      rates: {
        convert: jest
          .fn()
          .mockResolvedValue({ amount: '16.06043243', rate: '0.080705', ratesDate: 'd' }),
      },
      xray: {
        addClient: jest.fn().mockResolvedValue(undefined),
        removeClient: jest.fn().mockResolvedValue(undefined),
      },
      subscription: { buildUrl: jest.fn((id: string) => `https://x.test/api/sub/${id}`) },
    };
    service = new KeyPurchaseService(
      deps.tariffs as never,
      deps.servers as never,
      deps.keys as never,
      deps.rates as never,
      deps.xray as never,
      deps.subscription as never,
    );
  });

  const buy = (currency = Currency.RUB) =>
    service.purchase({ userId: U, tariffId: 't1', currency, expectedSeqno: 5 });

  it('charges the tariff price, creates the key on every server and returns the subscription', async () => {
    const res = await buy();

    const [key, payment] = deps.keys.createPaid.mock.calls[0] as [NewUserKey, unknown];
    expect(payment).toEqual({
      currency: Currency.RUB,
      amount: '199.00',
      expectedSeqno: 5,
      price: undefined,
    });
    expect(key.userId).toBe(U);
    expect(key.expiresAt.getTime() - Date.now()).toBeGreaterThan(29.9 * 86_400_000);
    expect(deps.xray.addClient).toHaveBeenCalledTimes(2);
    expect(deps.rates.convert).not.toHaveBeenCalled();
    expect(res.subscriptionUrl).toBe(`https://x.test/api/sub/${key.id}`);
    expect(res.failedServers).toEqual([]);
  });

  it('converts the price, rounding up, when paying from another balance', async () => {
    await buy(Currency.CNY);
    expect(deps.rates.convert).toHaveBeenCalledWith(
      '199.00000000',
      Currency.RUB,
      Currency.CNY,
      'up',
    );
    expect(deps.keys.createPaid.mock.calls[0][1]).toEqual({
      currency: Currency.CNY,
      amount: '16.07',
      expectedSeqno: 5,
      price: { amount: '199.00000000', currency: Currency.RUB, rate: '0.080705' },
    });
  });

  it('fails with price_changed if the price went above the one shown', async () => {
    await expect(
      service.purchase({
        userId: U,
        tariffId: 't1',
        currency: Currency.CNY,
        expectedAmount: '16.06',
      }),
    ).rejects.toMatchObject({ reason: 'price_changed' });
    expect(deps.keys.createPaid).not.toHaveBeenCalled();
  });

  it('quote: price in every currency, skipping those without a rate', async () => {
    deps.rates.convert
      .mockResolvedValueOnce({ amount: '16.06043243', rate: '0.08', ratesDate: 'd' })
      .mockRejectedValueOnce(new RatesUnavailableError('down'));
    await expect(service.quote(tariff)).resolves.toEqual([
      { currency: Currency.RUB, amount: '199.00' },
      { currency: Currency.CNY, amount: '16.07', rate: '0.08' },
    ]);
  });

  it('quote propagates unexpected errors', async () => {
    deps.rates.convert.mockRejectedValue(new Error('bug'));
    await expect(service.quote(tariff)).rejects.toThrow('bug');
  });

  it('does not charge for a free tariff', async () => {
    deps.tariffs.findActiveById.mockResolvedValue({ ...tariff, price: '0.00000000' });
    const res = await buy(Currency.CNY);
    expect(deps.keys.createPaid.mock.calls[0][1]).toBeNull();
    expect(res.payment).toBeNull();
  });

  it('succeeds if at least one server accepted the key', async () => {
    deps.xray.addClient
      .mockRejectedValueOnce(new XrayNodeError('nl', 'timeout', 'x'))
      .mockResolvedValueOnce(undefined);
    const res = await buy();
    expect(res.failedServers).toEqual(['nl']);
    expect(deps.keys.cancelPaid).not.toHaveBeenCalled();
  });

  it('refunds and fails if no server accepted the key', async () => {
    deps.xray.addClient.mockRejectedValue(new XrayNodeError('nl', 'unreachable', 'x'));
    await expect(buy()).rejects.toMatchObject({ reason: 'creation_failed' });
    const [keyId, payment, reason] = deps.keys.cancelPaid.mock.calls[0] as unknown[];
    expect(keyId).toBe((deps.keys.createPaid.mock.calls[0][0] as NewUserKey).id);
    expect(payment).toBe(paymentTx);
    expect(reason).toBe('creation_failed');
  });

  it.each([
    ['tariff_not_found', () => deps.tariffs.findActiveById.mockResolvedValue(null)],
    ['no_servers', () => deps.servers.findEnabled.mockResolvedValue([])],
  ])('fails with %s before charging', async (reason, arrange) => {
    arrange();
    await expect(buy()).rejects.toEqual(expect.any(KeyPurchaseError));
    await expect(buy()).rejects.toMatchObject({ reason });
    expect(deps.keys.createPaid).not.toHaveBeenCalled();
  });

  it('does not charge when PUBLIC_URL is missing', async () => {
    deps.subscription.buildUrl.mockImplementation(() => {
      throw new Error('PUBLIC_URL is not set');
    });
    await expect(buy()).rejects.toThrow(/PUBLIC_URL/);
    expect(deps.keys.createPaid).not.toHaveBeenCalled();
  });

  it('does not touch servers when the balance is too low', async () => {
    deps.keys.createPaid.mockRejectedValue(
      new InsufficientFundsError(Currency.RUB, '199', '10.00000000'),
    );
    await expect(buy()).rejects.toThrow(InsufficientFundsError);
    expect(deps.xray.addClient).not.toHaveBeenCalled();
  });

  it('claims a trial once and releases it when no server accepts the key', async () => {
    const res = await service.claimTrial(U);
    expect(deps.keys.createTrial).toHaveBeenCalled();
    expect(res.payment).toBeNull();
    expect(deps.xray.addClient).toHaveBeenCalledTimes(2);

    deps.xray.addClient.mockRejectedValue(new XrayNodeError('nl', 'unreachable', 'x'));
    await expect(service.claimTrial(U)).rejects.toMatchObject({ reason: 'creation_failed' });
    expect(deps.keys.releaseTrial).toHaveBeenCalled();
  });

  it('reports a trial that was already taken', async () => {
    deps.keys.createTrial.mockRejectedValue(new TrialUsedError());
    await expect(service.claimTrial(U)).rejects.toMatchObject({ reason: 'trial_used' });
    expect(deps.xray.addClient).not.toHaveBeenCalled();
  });

  it('renews a dead key on another tariff and restores it if no server accepts', async () => {
    const res = await service.renew({
      userId: U,
      keyId: 'key-1',
      tariffId: 't1',
      currency: Currency.RUB,
      expectedSeqno: 5,
      expectedAmount: '199.00',
    });
    expect(res.key.id).toBe('key-1');
    expect(deps.keys.renewPaid.mock.calls[0][2]).toEqual({
      tariffId: 't1',
      durationDays: 30,
      trafficLimit: null,
    });
    expect(deps.xray.addClient).toHaveBeenCalledWith(expect.anything(), 'key-1');

    deps.xray.addClient.mockRejectedValue(new XrayNodeError('nl', 'unreachable', 'x'));
    await expect(
      service.renew({ userId: U, keyId: 'key-1', tariffId: 't1', currency: Currency.RUB }),
    ).rejects.toMatchObject({ reason: 'creation_failed' });
    expect(deps.keys.revertRenew).toHaveBeenCalled();
  });

  it('extends a live key without adding it to servers again', async () => {
    deps.keys.renewPaid.mockResolvedValueOnce({
      key: { id: 'key-1', userId: U, status: UserKeyStatus.Active } as UserKey,
      payment: paymentTx as Transaction,
      previous: {
        tariffId: 'old',
        status: UserKeyStatus.Active,
        expiresAt: new Date(),
        trafficLimit: 100,
        trafficUsed: 10,
      },
      wasLive: true,
    });
    const res = await service.renew({
      userId: U,
      keyId: 'key-1',
      tariffId: 't1',
      currency: Currency.RUB,
    });
    expect(res.failedServers).toEqual([]);
    expect(deps.xray.addClient).not.toHaveBeenCalled();
    expect(deps.keys.revertRenew).not.toHaveBeenCalled();
  });

  it('maps a renewal of a missing key', async () => {
    deps.keys.renewPaid.mockRejectedValue(new KeyRenewError('gone'));
    await expect(
      service.renew({ userId: U, keyId: 'key-1', tariffId: 't1', currency: Currency.RUB }),
    ).rejects.toMatchObject({ reason: 'key_not_found' });
    expect(deps.xray.addClient).not.toHaveBeenCalled();
  });

  it('deletes a dead key and asks every server to drop it', async () => {
    await service.discard(U, 'key-1');
    expect(deps.keys.discardOwned).toHaveBeenCalledWith(U, 'key-1');
    expect(deps.xray.removeClient).toHaveBeenCalledTimes(2);
  });

  it('does not delete a key that still works', async () => {
    deps.keys.discardOwned.mockResolvedValue('live');
    await expect(service.discard(U, 'key-1')).rejects.toMatchObject({ reason: 'key_active' });
    expect(deps.xray.removeClient).not.toHaveBeenCalled();
  });
});
