import { randomUUID } from 'node:crypto';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../../src/database/database.config';
import {
  BalanceAccount,
  Server,
  Tariff,
  Transaction,
  User,
  UserKey,
} from '../../src/database/entities';
import {
  Currency,
  TransactionKind,
  TransactionStatus,
  TransactionType,
  UserKeyStatus,
} from '../../src/database/enums';
import { InsufficientFundsError, StaleBalanceError } from '../../src/database/balance-ops';
import { BalanceRepository } from '../../src/database/repositories/balance.repository';
import { ServersRepository } from '../../src/database/repositories/servers.repository';
import { SiteVisitsRepository } from '../../src/database/repositories/site-visits.repository';
import { TrafficRepository } from '../../src/database/repositories/traffic.repository';
import {
  KeyRenewError,
  TrialUsedError,
  UserKeysRepository,
} from '../../src/database/repositories/user-keys.repository';
import { UsersRepository } from '../../src/database/repositories/users.repository';

/** Runs against a real Postgres in Docker: schema sync, constraints and repository queries. */
describe('Database (db)', () => {
  let container: StartedPostgreSqlContainer;
  let dataSource: DataSource;
  let users: UsersRepository;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:17-alpine').start();
    dataSource = await new DataSource(
      buildDataSourceOptions(container.getConnectionUri()),
    ).initialize();
    users = new UsersRepository(dataSource.getRepository(User), dataSource);
  });

  afterAll(async () => {
    await dataSource?.destroy();
    await container?.stop();
  });

  beforeEach(async () => {
    await dataSource.query(
      'TRUNCATE users, balance_accounts, transactions, user_keys, tariffs, servers, user_site_hits, user_key_ips, user_key_subscription_ips, site_host_ips, site_visit_batches, traffics, traffic_counters RESTART IDENTITY CASCADE',
    );
  });

  const newUser = (telegramId = 1) =>
    users.syncFromTelegram({ telegramId, username: null, firstName: 'U' });

  it('schema is created from the entities; a restart changes nothing', async () => {
    const sql = await dataSource.driver.createSchemaBuilder().log();
    expect(sql.upQueries.map((q) => q.query)).toEqual([]);
    const second = await new DataSource(
      buildDataSourceOptions(container.getConnectionUri()),
    ).initialize();
    await second.destroy();
  });

  it('all primary keys are uuid', async () => {
    const rows: { table_name: string; data_type: string }[] = await dataSource.query(`
      SELECT c.table_name, c.data_type
      FROM information_schema.table_constraints t
      JOIN information_schema.key_column_usage k
        ON k.constraint_name = t.constraint_name AND k.table_name = t.table_name
      JOIN information_schema.columns c
        ON c.table_name = k.table_name AND c.column_name = k.column_name
      WHERE t.constraint_type = 'PRIMARY KEY' AND t.table_schema = 'public'`);
    expect(rows.length).toBeGreaterThanOrEqual(6);
    expect(rows.filter((r) => r.data_type !== 'uuid')).toEqual([]);
  });

  describe('UsersRepository', () => {
    it('creates a user with an empty balance account; telegram_id is a number', async () => {
      const user = await users.syncFromTelegram({
        telegramId: 7_000_000_001,
        username: 'ann',
        firstName: 'Ann',
      });
      expect(user).toMatchObject({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        telegramId: 7_000_000_001,
        language: null,
      });
      expect(typeof user.telegramId).toBe('number');

      const balance = await dataSource.getRepository(BalanceAccount).findOneByOrFail({
        userId: user.id,
      });
      expect(balance).toMatchObject({ rub: '0.00000000', cny: '0.00000000', usdt: '0.00000000' });
      expect(balance.seqno).toBe(1);
    });

    it('updates the profile on change and keeps the same row and balance', async () => {
      const first = await newUser();
      const second = await users.syncFromTelegram({ telegramId: 1, username: 'a', firstName: 'B' });
      expect(second.id).toBe(first.id);
      expect(second).toMatchObject({ username: 'a', firstName: 'B' });
      expect(await dataSource.getRepository(User).count()).toBe(1);
      expect(await dataSource.getRepository(BalanceAccount).count()).toBe(1);
    });

    it('survives concurrent first syncs of the same user', async () => {
      const [a, b] = await Promise.all([newUser(2), newUser(2)]);
      expect(a.id).toBe(b.id);
      expect(await dataSource.getRepository(BalanceAccount).count()).toBe(1);
    });

    it('keeps the chosen language across syncs', async () => {
      await newUser(3);
      await users.setLanguage(3, 'en');
      const user = await users.syncFromTelegram({ telegramId: 3, username: 'd', firstName: 'D' });
      expect(user.language).toBe('en');
    });
  });

  describe('BalanceRepository', () => {
    let balance: BalanceRepository;
    beforeEach(() => {
      balance = new BalanceRepository(dataSource);
    });

    const deposit = (userId: string, amount: string, currency = Currency.RUB) =>
      balance.credit({ userId, currency, amount, kind: TransactionKind.Deposit });
    const pay = (userId: string, amount: string, expectedSeqno?: number) =>
      balance.debit({
        userId,
        currency: Currency.RUB,
        amount,
        kind: TransactionKind.Payment,
        expectedSeqno,
      });

    it('credits and debits exactly, writing the ledger; only debits bump seqno', async () => {
      const user = await newUser();
      await deposit(user.id, '100.1');
      await deposit(user.id, '0.00000001');
      expect(await balance.findByUserId(user.id)).toMatchObject({
        rub: '100.10000001',
        seqno: 1,
      });

      const tx = await pay(user.id, '100.10000001', 1);
      expect(tx).toMatchObject({ type: TransactionType.Debit, amount: '100.10000001' });
      expect(await balance.findByUserId(user.id)).toMatchObject({ rub: '0.00000000', seqno: 2 });
      expect(await dataSource.getRepository(Transaction).count()).toBe(3);
    });

    it('refuses to overdraw and leaves no ledger entry', async () => {
      const user = await newUser();
      await deposit(user.id, '10');
      await expect(pay(user.id, '10.00000001')).rejects.toThrow(InsufficientFundsError);
      expect(await balance.findByUserId(user.id)).toMatchObject({ rub: '10.00000000', seqno: 1 });
      expect(await dataSource.getRepository(Transaction).count()).toBe(1);
    });

    it('rejects a stale seqno (double tap pays once)', async () => {
      const user = await newUser();
      await deposit(user.id, '500');
      const results = await Promise.allSettled([pay(user.id, '199', 1), pay(user.id, '199', 1)]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const failed = results.find((r) => r.status === 'rejected');
      expect(failed?.reason).toBeInstanceOf(StaleBalanceError);
      expect((await balance.findByUserId(user.id))?.rub).toBe('301.00000000');
    });

    it('serializes concurrent debits so the balance never goes negative', async () => {
      const user = await newUser();
      await deposit(user.id, '1000');
      const results = await Promise.allSettled(
        Array.from({ length: 15 }, () => pay(user.id, '100')),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(10);
      expect((await balance.findByUserId(user.id))?.rub).toBe('0.00000000');
    });

    it.each(['0', '-1', '1e3', '0.000000001', 'abc'])('rejects amount %p', async (amount) => {
      const user = await newUser();
      await expect(deposit(user.id, amount)).rejects.toThrow(RangeError);
    });

    describe('top-up (pending deposit)', () => {
      const pending = (userId: string, amount = '300') =>
        balance.createDeposit({
          userId,
          currency: Currency.RUB,
          amount,
          meta: { provider: 'yookassa' },
        });

      it('a pending deposit does not change the balance; meta is merged', async () => {
        const user = await newUser();
        const dep = await pending(user.id);
        expect(dep.status).toBe(TransactionStatus.Pending);
        await balance.updateDepositMeta(dep.id, { paymentId: 'i1', paymentUrl: 'https://p/1' });
        expect((await balance.findDeposit(dep.id))?.meta).toEqual({
          provider: 'yookassa',
          paymentId: 'i1',
          paymentUrl: 'https://p/1',
        });
        expect(await balance.findByUserId(user.id)).toMatchObject({ rub: '0.00000000' });
      });

      it('concurrent callbacks credit exactly once and do not bump seqno', async () => {
        const user = await newUser();
        const dep = await pending(user.id, '99.5');
        const seqno = (await balance.findByUserId(user.id))?.seqno;
        const results = await Promise.all(
          Array.from({ length: 5 }, () => balance.completeDeposit(dep.id, { paymentId: 'i1' })),
        );
        expect(results.filter((r) => r?.applied)).toHaveLength(1);
        expect(await balance.findByUserId(user.id)).toMatchObject({ rub: '99.50000000', seqno });
        expect(await balance.findDeposit(dep.id)).toMatchObject({
          status: TransactionStatus.Completed,
          meta: { provider: 'yookassa', paymentId: 'i1' },
        });
      });

      it('a canceled deposit is never credited; a paid one is never failed', async () => {
        const user = await newUser();
        const canceled = await pending(user.id);
        expect((await balance.failDeposit(canceled.id))?.applied).toBe(true);
        expect((await balance.completeDeposit(canceled.id))?.applied).toBe(false);

        const paid = await pending(user.id);
        await balance.completeDeposit(paid.id);
        expect((await balance.failDeposit(paid.id))?.applied).toBe(false);
        expect((await balance.findByUserId(user.id))?.rub).toBe('300.00000000');
      });

      it('unknown or non-deposit transaction → null', async () => {
        const user = await newUser();
        const tx = await pay(user.id, '1').catch(() => null);
        expect(tx).toBeNull();
        const credit = await deposit(user.id, '5');
        await expect(balance.completeDeposit(randomUUID())).resolves.toBeNull();
        // A completed regular deposit is found but not applied again.
        expect((await balance.completeDeposit(credit.id))?.applied).toBe(false);
      });

      it('findReusableDeposit: recent pending one with a link, same amount', async () => {
        const user = await newUser();
        const since = new Date(Date.now() - 60_000);
        const dep = await pending(user.id);
        expect(await balance.findReusableDeposit(user.id, Currency.RUB, '300', since)).toBeNull();
        await balance.updateDepositMeta(dep.id, { paymentUrl: 'https://p/1' });
        expect((await balance.findReusableDeposit(user.id, Currency.RUB, '300', since))?.id).toBe(
          dep.id,
        );
        expect(await balance.findReusableDeposit(user.id, Currency.RUB, '100', since)).toBeNull();
        await balance.failDeposit(dep.id);
        expect(await balance.findReusableDeposit(user.id, Currency.RUB, '300', since)).toBeNull();
      });
    });
  });

  describe('UserKeysRepository', () => {
    let keys: UserKeysRepository;
    let tariffId: string;
    let userId: string;
    beforeEach(async () => {
      keys = new UserKeysRepository(dataSource.getRepository(UserKey), dataSource);
      userId = (await newUser()).id;
      tariffId = (
        await dataSource
          .getRepository(Tariff)
          .save({ durationDays: 30, price: '199', currency: Currency.RUB })
      ).id;
      await new BalanceRepository(dataSource).credit({
        userId,
        currency: Currency.RUB,
        amount: '300',
        kind: TransactionKind.Deposit,
      });
    });

    const newKey = (expiresAt = new Date(Date.now() + 86_400_000)) => ({
      id: randomUUID(),
      userId,
      tariffId,
      expiresAt,
      trafficLimit: null,
    });
    const rub = async () =>
      (await dataSource.getRepository(BalanceAccount).findOneByOrFail({ userId })).rub;

    it('createPaid charges and stores the key together', async () => {
      const input = newKey();
      const { key, payment } = await keys.createPaid(input, {
        currency: Currency.RUB,
        amount: '199',
        expectedSeqno: 1,
      });
      expect(key.id).toBe(input.id);
      expect(payment?.meta).toMatchObject({ tariffId, userKeyId: input.id });
      expect(await rub()).toBe('101.00000000');
    });

    it('createPaid stores nothing when the payment fails', async () => {
      const input = newKey();
      await expect(
        keys.createPaid(input, { currency: Currency.RUB, amount: '301' }),
      ).rejects.toThrow(InsufficientFundsError);
      expect(await dataSource.getRepository(UserKey).count({ withDeleted: true })).toBe(0);
      expect(await rub()).toBe('300.00000000');
    });

    it('cancelPaid removes the key and refunds exactly once', async () => {
      const input = newKey();
      const { payment } = await keys.createPaid(input, { currency: Currency.RUB, amount: '199' });
      const results = await Promise.all([
        keys.cancelPaid(input.id, payment, 'creation_failed'),
        keys.cancelPaid(input.id, payment, 'creation_failed'),
      ]);
      expect(results.sort()).toEqual([false, true]);
      expect(await rub()).toBe('300.00000000');
      expect(await keys.findActive(input.id)).toBeNull();
      const refund = await dataSource
        .getRepository(Transaction)
        .findOneByOrFail({ kind: TransactionKind.Refund });
      expect(refund.meta).toEqual({ transactionId: payment?.id, reason: 'creation_failed' });
    });

    it('createTrial claims once and release lets the user claim again', async () => {
      const first = newKey();
      await keys.createTrial(first);
      expect(
        (await dataSource.getRepository(User).findOneByOrFail({ id: userId })).trialKeyId,
      ).toBe(first.id);
      await expect(keys.createTrial(newKey())).rejects.toBeInstanceOf(TrialUsedError);
      expect(await dataSource.getRepository(UserKey).count()).toBe(1);

      expect(await keys.releaseTrial(first.id)).toBe(true);
      expect(
        (await dataSource.getRepository(User).findOneByOrFail({ id: userId })).trialKeyId,
      ).toBeNull();
      const second = newKey();
      await keys.createTrial(second);
      expect(
        (await dataSource.getRepository(User).findOneByOrFail({ id: userId })).trialKeyId,
      ).toBe(second.id);
    });

    it('renewPaid replaces the term and revertRenew puts the old one back', async () => {
      const input = newKey(new Date(Date.now() - 1000));
      await keys.createPaid(input, null);
      await dataSource.getRepository(UserKey).update(input.id, {
        trafficLimit: 50,
        trafficUsed: 50,
        status: UserKeyStatus.Expired,
      });
      const nextTariff = await dataSource.getRepository(Tariff).save({
        durationDays: 7,
        price: '10',
        currency: Currency.RUB,
      });
      const { previous, payment, key, wasLive } = await keys.renewPaid(
        userId,
        input.id,
        { tariffId: nextTariff.id, durationDays: 7, trafficLimit: 1024 },
        { currency: Currency.RUB, amount: '10', expectedSeqno: 1 },
      );
      const row = await dataSource.getRepository(UserKey).findOneByOrFail({ id: input.id });
      expect(wasLive).toBe(false);
      expect(row.status).toBe(UserKeyStatus.Active);
      expect(row.trafficUsed).toBe(0);
      expect(row.trafficLimit).toBe(1024);
      expect(row.tariffId).toBe(nextTariff.id);
      expect(row.expiresAt.getTime()).toBeGreaterThan(Date.now() + 6.9 * 86_400_000);
      expect(await rub()).toBe('290.00000000');

      await expect(
        keys.renewPaid(
          userId,
          randomUUID(),
          { tariffId: nextTariff.id, durationDays: 7, trafficLimit: null },
          null,
        ),
      ).rejects.toBeInstanceOf(KeyRenewError);

      expect(await keys.revertRenew(input.id, previous, payment, key.expiresAt)).toBe(true);
      expect(await keys.revertRenew(input.id, previous, payment, key.expiresAt)).toBe(false);
      const back = await dataSource.getRepository(UserKey).findOneByOrFail({ id: input.id });
      expect(back.tariffId).toBe(tariffId);
      expect(back.trafficUsed).toBe(50);
      expect(back.status).toBe(UserKeyStatus.Expired);
      expect(await rub()).toBe('300.00000000');
    });

    it('renewPaid extends a live key from its expiry and stacks traffic', async () => {
      const expiresAt = new Date(Date.now() + 10 * 86_400_000);
      const input = newKey(expiresAt);
      await keys.createPaid(input, null);
      await dataSource.getRepository(UserKey).update(input.id, {
        trafficLimit: 1000,
        trafficUsed: 400,
      });

      const stacked = await keys.renewPaid(
        userId,
        input.id,
        { tariffId, durationDays: 7, trafficLimit: 500 },
        null,
      );
      expect(stacked.wasLive).toBe(true);
      expect(stacked.key.trafficUsed).toBe(400);
      expect(stacked.key.trafficLimit).toBe(1500);
      const added = stacked.key.expiresAt.getTime() - expiresAt.getTime();
      expect(added).toBeGreaterThan(6.9 * 86_400_000);
      expect(added).toBeLessThan(7.1 * 86_400_000);

      const unlimited = await keys.renewPaid(
        userId,
        input.id,
        { tariffId, durationDays: 1, trafficLimit: null },
        null,
      );
      expect(unlimited.wasLive).toBe(true);
      expect(unlimited.key.trafficLimit).toBeNull();
      expect(unlimited.key.trafficUsed).toBe(400);

      const capped = await keys.renewPaid(
        userId,
        input.id,
        { tariffId, durationDays: 1, trafficLimit: 10 },
        null,
      );
      expect(capped.wasLive).toBe(true);
      expect(capped.key.trafficLimit).toBe(10);
      expect(capped.key.trafficUsed).toBe(0);
    });

    it('expiry: findExpired → markExpired; live and dead ids for node sync', async () => {
      const live = newKey();
      const past = newKey(new Date(Date.now() - 1000));
      const drained = newKey();
      const deleted = newKey();
      for (const k of [live, past, drained, deleted]) await keys.createPaid(k, null);
      await dataSource.getRepository(UserKey).update(drained.id, {
        trafficLimit: 100,
        trafficUsed: 100,
      });
      await dataSource.getRepository(UserKey).softDelete(deleted.id);

      const expired = await keys.findExpired(new Date(), 10);
      expect(expired.map((k) => k.id)).toEqual([past.id, drained.id]);
      expect((await keys.markExpired([past.id, drained.id, live.id])).sort()).toEqual(
        [past.id, drained.id].sort(),
      );
      expect(await keys.markExpired([past.id, drained.id])).toEqual([]);
      expect(await keys.findExpired(new Date(), 10)).toEqual([]);

      expect(await keys.findLiveIds()).toEqual([live.id]);
      const unknown = randomUUID();
      const dead = await keys.findDeadIds([live.id, past.id, deleted.id, unknown]);
      expect(dead.sort()).toEqual([past.id, deleted.id].sort());

      // Cleaning a disabled server: every key of ours, in any status; unknown ids are not ours.
      const known = await keys.findKnownIds([live.id, past.id, deleted.id, unknown]);
      expect(known.sort()).toEqual([live.id, past.id, deleted.id].sort());
    });

    it('reminds once inside 24h and once inside 12h, and renewal clears the mark', async () => {
      const now = new Date('2026-12-10T12:00:00.000Z');
      const hour = 3_600_000;
      const at = (hours: number) => new Date(now.getTime() + hours * hour);
      const in24 = newKey(at(24));
      const mid = newKey(at(18));
      const edge12 = newKey(at(12));
      const in12 = newKey(at(1));
      const far = newKey(new Date(at(24).getTime() + 1));
      const past = newKey(new Date(now.getTime() - 1000));
      const drained = newKey(at(20));
      const removed = newKey(at(20));
      const repo = dataSource.getRepository(UserKey);
      for (const key of [in24, mid, edge12, in12, far, past, drained, removed]) {
        await keys.createPaid(key, null);
      }
      await repo.update(drained.id, { trafficLimit: 100, trafficUsed: 100 });
      await repo.softDelete(removed.id);

      const due12 = await keys.findDueExpiryWarnings(now, 12, 10);
      expect(due12.map((key) => key.id)).toEqual([in12.id, edge12.id]);
      const due24 = await keys.findDueExpiryWarnings(now, 24, 10);
      expect(due24.map((key) => key.id)).toEqual([mid.id, in24.id]);

      const claimed12 = await keys.claimExpiryWarnings(
        [in12.id, edge12.id, in24.id, drained.id, removed.id, far.id],
        now,
        12,
      );
      expect(claimed12.map((key) => key.id).sort()).toEqual([edge12.id, in12.id].sort());
      const claimedIn12 = claimed12.find((key) => key.id === in12.id)!;
      expect(claimedIn12).toMatchObject({ userId, trafficUsed: 0, trafficLimit: null });
      expect(claimedIn12.expiresAt.toISOString()).toBe(in12.expiresAt.toISOString());
      expect((await repo.findOneByOrFail({ id: in12.id })).expiryWarn).toBe(12);
      expect((await repo.findOneByOrFail({ id: in24.id })).expiryWarn).toBeNull();

      await repo.update(in24.id, { expiresAt: at(48) });
      expect(await keys.claimExpiryWarnings([in24.id, mid.id], now, 24)).toEqual([
        expect.objectContaining({ id: mid.id, userId }),
      ]);

      expect(await keys.findDueExpiryWarnings(now, 12, 10)).toEqual([]);
      expect(await keys.findDueExpiryWarnings(now, 24, 10)).toEqual([]);
      expect(await keys.claimExpiryWarnings([in12.id, mid.id], now, 12)).toEqual([]);

      const renewed = await keys.renewPaid(
        userId,
        mid.id,
        { tariffId, durationDays: 30, trafficLimit: null },
        null,
      );
      expect(renewed.previous.expiryWarn).toBe(24);
      expect(renewed.key.expiryWarn).toBeNull();
      expect((await repo.findOneByOrFail({ id: mid.id })).expiryWarn).toBeNull();

      expect(
        await keys.revertRenew(mid.id, renewed.previous, renewed.payment, renewed.key.expiresAt),
      ).toBe(true);
      expect((await repo.findOneByOrFail({ id: mid.id })).expiryWarn).toBe(24);
      expect(await keys.findDueExpiryWarnings(now, 24, 10)).toEqual([]);
      expect(await keys.findDueExpiryWarnings(now, 12, 10)).toEqual([]);
    });
  });

  describe('ServersRepository', () => {
    it('create → setEnabled → countEnabled → delete; code and host are unique', async () => {
      const servers = new ServersRepository(dataSource.getRepository(Server));
      const input = { code: 'sg', host: '10.0.0.1', apiPort: 440, apiKey: 'secret' };
      const created = await servers.create(input);
      expect(created).toMatchObject({ ...input, enabled: true });

      expect(await servers.existsByCodeOrHost('sg', 'other')).toBe(true);
      expect(await servers.existsByCodeOrHost('xx', '10.0.0.1')).toBe(true);
      expect(await servers.existsByCodeOrHost('xx', 'other')).toBe(false);

      const before = await servers.countEnabled();
      expect(await servers.setEnabled(created.id, false)).toBe(true);
      expect(await servers.countEnabled()).toBe(before - 1);
      expect((await servers.findEnabled()).map((s) => s.id)).not.toContain(created.id);
      expect((await servers.findById(created.id))?.apiKey).toBe('secret');

      await servers.delete(created.id);
      expect(await servers.findById(created.id)).toBeNull();
      expect(await servers.setEnabled(created.id, true)).toBe(false);
    });

    it('keeps the first unreachable_since and alerts only while the server stays silent', async () => {
      const servers = new ServersRepository(dataSource.getRepository(Server));
      const created = await servers.create({
        code: 'un',
        host: '10.9.9.9',
        apiPort: 440,
        apiKey: 'secret',
      });
      const since = new Date('2026-12-04T12:00:00.000Z');
      const alerted = new Date('2026-12-04T13:00:00.000Z');
      const ids = async (olderThan: Date) =>
        (await servers.findUnreachableForAlert(olderThan)).map((row) => row.id);

      await servers.markUnreachable(created.host);
      const first = (await servers.findById(created.id))!.unreachableSince!;
      expect(first).toBeInstanceOf(Date);
      await new Promise((resolve) => setTimeout(resolve, 30));
      await servers.markUnreachable(created.host);
      expect((await servers.findById(created.id))!.unreachableSince!.toISOString()).toBe(
        first.toISOString(),
      );

      await dataSource.getRepository(Server).update(created.id, {
        unreachableSince: since,
        unreachableAlertedAt: null,
      });
      expect(await ids(new Date(since.getTime() - 1))).not.toContain(created.id);
      expect(await ids(since)).toContain(created.id);

      await dataSource.getRepository(Server).update(created.id, { unreachableAlertedAt: alerted });
      expect(await ids(new Date(alerted.getTime() - 1))).not.toContain(created.id);
      expect(await ids(alerted)).toContain(created.id);

      await dataSource.getRepository(Server).update(created.id, { enabled: false });
      expect(await ids(alerted)).not.toContain(created.id);

      await servers.clearUnreachable(created.host);
      const cleared = await servers.findById(created.id);
      expect(cleared!.unreachableSince).toBeNull();
      expect(cleared!.unreachableAlertedAt).toBeNull();
      expect(await ids(alerted)).not.toContain(created.id);

      await dataSource.getRepository(Server).update(created.id, {
        enabled: true,
        unreachableSince: since,
        unreachableAlertedAt: alerted,
      });
      expect(await servers.setEnabled(created.id, false)).toBe(true);
      const disabled = await servers.findById(created.id);
      expect(disabled!.enabled).toBe(false);
      expect(disabled!.unreachableSince).toBeNull();
      expect(disabled!.unreachableAlertedAt).toBeNull();

      await servers.markUnreachable(created.host);
      expect((await servers.findById(created.id))!.unreachableSince).toBeNull();

      await servers.delete(created.id);
    });
  });

  describe('UsersRepository.findByIds', () => {
    it('finds users by uuid; empty list → no query', async () => {
      const a = await newUser(901);
      await newUser(902);
      expect((await users.findByIds([a.id, randomUUID()])).map((u) => u.id)).toEqual([a.id]);
      expect(await users.findByIds([])).toEqual([]);
    });
  });

  describe('UserKeysRepository.findActive', () => {
    it('findActive returns only active, unexpired, not deleted keys', async () => {
      const user = await newUser();
      const tariff = await dataSource
        .getRepository(Tariff)
        .save({ durationDays: 30, price: '199', currency: Currency.RUB });
      const repo = dataSource.getRepository(UserKey);
      const base = { userId: user.id, tariffId: tariff.id };
      const future = new Date(Date.now() + 86_400_000);
      const [active, expired, past, deleted, drained] = [
        randomUUID(),
        randomUUID(),
        randomUUID(),
        randomUUID(),
        randomUUID(),
      ];
      await repo.insert([
        { ...base, id: active, expiresAt: future },
        { ...base, id: expired, expiresAt: future, status: UserKeyStatus.Expired },
        { ...base, id: past, expiresAt: new Date(Date.now() - 1000) },
        { ...base, id: deleted, expiresAt: future },
        { ...base, id: drained, expiresAt: future, trafficLimit: 100, trafficUsed: 100 },
      ]);
      await repo.softDelete(deleted);

      const keys = new UserKeysRepository(repo, dataSource);
      expect((await keys.findActive(active))?.id).toBe(active);
      for (const id of [expired, past, deleted, drained, randomUUID()]) {
        expect(await keys.findActive(id)).toBeNull();
      }
    });
  });

  describe('constraints', () => {
    it('rejects a negative balance', async () => {
      const user = await newUser();
      await expect(
        dataSource.getRepository(BalanceAccount).update({ userId: user.id }, { rub: '-0.01' }),
      ).rejects.toThrow(/chk_balance_accounts_non_negative/);
    });

    it('keeps 8 decimal places exactly', async () => {
      const user = await newUser();
      const repo = dataSource.getRepository(BalanceAccount);
      await repo.update({ userId: user.id }, { usdt: '0.1' });
      await repo.increment({ userId: user.id }, 'usdt', '0.2');
      expect((await repo.findOneByOrFail({ userId: user.id })).usdt).toBe('0.30000000');
    });

    it('rejects a non-positive transaction amount', async () => {
      const user = await newUser();
      await expect(
        dataSource.getRepository(Transaction).insert({
          userId: user.id,
          amount: '0',
          currency: Currency.RUB,
          type: TransactionType.Credit,
          kind: TransactionKind.Deposit,
        }),
      ).rejects.toThrow(/chk_transactions_amount_positive/);
    });

    it('does not allow deleting a tariff that sold keys; deleting a user removes its data', async () => {
      const user = await newUser();
      const tariff = await dataSource
        .getRepository(Tariff)
        .save({ durationDays: 30, price: '199', currency: Currency.RUB });
      await dataSource.getRepository(UserKey).insert({
        id: randomUUID(),
        userId: user.id,
        tariffId: tariff.id,
        expiresAt: new Date(Date.now() + 86_400_000),
      });

      await expect(dataSource.getRepository(Tariff).delete(tariff.id)).rejects.toThrow(
        /foreign key/,
      );

      await dataSource.getRepository(User).delete(user.id);
      expect(await dataSource.getRepository(UserKey).count({ withDeleted: true })).toBe(0);
      expect(await dataSource.getRepository(BalanceAccount).count()).toBe(0);
    });

    it('does not select the server api_key unless asked', async () => {
      await dataSource
        .getRepository(Server)
        .insert({ code: 'nl', host: 'nl.example.com', apiKey: 'k'.repeat(64) });
      const repo = dataSource.getRepository(Server);
      expect((await repo.findOneByOrFail({ code: 'nl' })).apiKey).toBeUndefined();
      const withKey = await repo.findOneOrFail({
        where: { code: 'nl' },
        select: { id: true, apiKey: true },
      });
      expect(withKey.apiKey).toHaveLength(64);
    });
  });

  describe('SiteVisitsRepository', () => {
    it('upserts one host, skips an unknown key, and ignores the same batch the second time', async () => {
      const user = await newUser();
      const tariff = await dataSource
        .getRepository(Tariff)
        .save({ durationDays: 30, price: '199', currency: Currency.RUB });
      const keyId = randomUUID();
      const deletedId = randomUUID();
      await dataSource.getRepository(UserKey).insert([
        {
          id: keyId,
          userId: user.id,
          tariffId: tariff.id,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
        {
          id: deletedId,
          userId: user.id,
          tariffId: tariff.id,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      ]);
      await dataSource.getRepository(UserKey).softDelete(deletedId);
      const server = await dataSource.getRepository(Server).save({
        code: 'nl',
        host: 'nl.example.com',
        apiPort: 440,
        apiKey: 'secret',
      });
      const visits = new SiteVisitsRepository(dataSource);
      const batchId = randomUUID();
      const seenAt = new Date('2026-11-01T00:00:00Z');
      const entries = [
        { userKeyId: keyId, host: 'example.com', hits: 2 },
        { userKeyId: randomUUID(), host: 'nope.example', hits: 5 },
        { userKeyId: deletedId, host: 'gone.example', hits: 4 },
      ];

      expect(await visits.applyBatch({ serverId: server.id, batchId, entries, seenAt })).toBe(
        'applied',
      );
      expect(await visits.listHosts([keyId, deletedId], 30)).toEqual({
        total: 1,
        rows: [{ host: 'example.com', hits: 2, lastSeen: seenAt }],
      });

      const later = new Date('2026-11-02T00:00:00Z');
      expect(
        await visits.applyBatch({
          serverId: server.id,
          batchId,
          entries: [{ userKeyId: keyId, host: 'example.com', hits: 9 }],
          seenAt: later,
        }),
      ).toBe('duplicate');
      expect((await visits.listHosts([keyId], 30)).rows[0]).toMatchObject({ hits: 2 });

      const again = randomUUID();
      expect(
        await visits.applyBatch({
          serverId: server.id,
          batchId: again,
          entries: [{ userKeyId: keyId, host: 'example.com', hits: 3 }],
          seenAt: later,
        }),
      ).toBe('applied');
      const row = (await visits.listHosts([keyId], 30)).rows[0];
      expect(row).toMatchObject({ host: 'example.com', hits: 5, lastSeen: later });
      const stored = await dataSource.query(
        `SELECT first_seen FROM user_site_hits WHERE user_key_id = $1`,
        [keyId],
      );
      expect(new Date(stored[0].first_seen as string).toISOString()).toBe(seenAt.toISOString());

      const quiet = new Date('2026-11-10T00:00:00Z');
      const recent = new Date('2026-11-11T00:00:00Z');
      expect(
        await visits.applyBatch({
          serverId: server.id,
          batchId: randomUUID(),
          entries: [
            { userKeyId: keyId, host: 'rare.example', hits: 1 },
            { userKeyId: keyId, host: 'busy.example', hits: 9 },
            { userKeyId: keyId, host: 'zeta.example', hits: 4 },
            { userKeyId: keyId, host: 'alpha.example', hits: 4 },
          ],
          seenAt: quiet,
        }),
      ).toBe('applied');
      expect(
        await visits.applyBatch({
          serverId: server.id,
          batchId: randomUUID(),
          entries: [{ userKeyId: keyId, host: 'rare.example', hits: 1 }],
          seenAt: recent,
        }),
      ).toBe('applied');
      const listed = await visits.listHosts([keyId], 30);
      expect(listed.total).toBe(5);
      expect(listed.rows.map((row) => row.host)).toEqual([
        'busy.example',
        'example.com',
        'alpha.example',
        'zeta.example',
        'rare.example',
      ]);

      await visits.markAcked(server.id, batchId, new Date('2026-11-03T00:00:00Z'));
      expect(await visits.deleteSeenBefore(new Date('2026-11-03T00:00:00Z'))).toBe(1);
      expect(await visits.deleteAckedBefore(new Date('2026-11-04T00:00:00Z'))).toBe(1);
      expect(await visits.deleteAckedBefore(new Date('2026-11-04T00:00:00Z'))).toBe(0);
    });

    it('keeps one address per site and replaces it only with a newer check', async () => {
      const visits = new SiteVisitsRepository(dataSource);
      const first = new Date('2026-11-01T00:00:00.000Z');
      const later = new Date('2026-11-20T00:00:00.000Z');
      const older = new Date('2026-10-01T00:00:00.000Z');

      await visits.saveSiteIps(
        [
          { host: 'example.com', ip: '203.0.113.9', country: 'US' },
          { host: 'example.com', ip: '203.0.113.8', country: 'DE' },
          { host: 'v6.example', ip: '2001:db8::1', country: null },
        ],
        first,
      );
      const listed = async () =>
        dataSource.query<{ host: string; ip: string; country: string | null; updated_at: Date }[]>(
          `SELECT host, host(ip) AS ip, country, updated_at FROM site_host_ips ORDER BY host`,
        );
      expect(await listed()).toEqual([
        { host: 'example.com', ip: '203.0.113.8', country: 'DE', updated_at: first },
        { host: 'v6.example', ip: '2001:db8::1', country: null, updated_at: first },
      ]);

      await visits.saveSiteIps([{ host: 'example.com', ip: '203.0.113.10', country: 'NL' }], later);
      const moved = (await listed()).find((row) => row.host === 'example.com');
      expect(moved?.ip).toBe('203.0.113.10');
      expect(moved?.country).toBe('NL');
      expect(new Date(moved?.updated_at ?? 0).toISOString()).toBe(later.toISOString());

      const after = new Date('2026-11-21T00:00:00.000Z');
      await visits.saveSiteIps([{ host: 'example.com', ip: '203.0.113.10', country: null }], after);
      expect((await listed()).find((row) => row.host === 'example.com')?.country).toBe('NL');
      await visits.saveSiteIps([{ host: 'example.com', ip: '203.0.113.11', country: null }], after);
      expect((await listed()).find((row) => row.host === 'example.com')?.country).toBeNull();

      await visits.saveSiteIps([{ host: 'example.com', ip: '198.51.100.1', country: 'FR' }], older);
      const kept = (await visits.currentSiteIps(['example.com'])).get('example.com');
      expect(kept?.ip).toBe('203.0.113.11');
      expect(kept?.updatedAt.toISOString()).toBe(after.toISOString());

      expect(await visits.listHostsByCountry(['RU', 'CN'])).toEqual([]);

      expect(await visits.deleteSiteIpsUpdatedBefore(new Date('2026-11-10T00:00:00.000Z'))).toBe(1);
      expect([...(await visits.currentSiteIps(['example.com', 'v6.example'])).keys()]).toEqual([
        'example.com',
      ]);
    });

    it('lists RU and CN site addresses by total hits', async () => {
      const user = await newUser();
      const tariff = await dataSource
        .getRepository(Tariff)
        .save({ durationDays: 30, price: '199', currency: Currency.RUB });
      const keyId = randomUUID();
      const otherId = randomUUID();
      await dataSource.getRepository(UserKey).insert([
        {
          id: keyId,
          userId: user.id,
          tariffId: tariff.id,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
        {
          id: otherId,
          userId: user.id,
          tariffId: tariff.id,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      ]);
      const server = await dataSource.getRepository(Server).save({
        code: 'geo',
        host: 'geo.example.com',
        apiPort: 440,
        apiKey: 'secret',
      });
      const visits = new SiteVisitsRepository(dataSource);
      const seenAt = new Date('2026-12-01T00:00:00.000Z');
      await visits.saveSiteIps(
        [
          { host: 'cdn.example', ip: '203.0.113.1', country: 'RU' },
          { host: 'pay.example', ip: '203.0.113.2', country: 'CN' },
          { host: 'a.example', ip: '203.0.113.3', country: 'RU' },
          { host: 'b.example', ip: '203.0.113.4', country: 'RU' },
          { host: 'swiss.example', ip: '203.0.113.5', country: 'CH' },
          { host: 'plain.example', ip: '203.0.113.6', country: null },
          { host: 'quiet.example', ip: '203.0.113.7', country: 'CN' },
        ],
        seenAt,
      );
      await visits.applyBatch({
        serverId: server.id,
        batchId: randomUUID(),
        entries: [
          { userKeyId: keyId, host: 'cdn.example', hits: 2 },
          { userKeyId: otherId, host: 'cdn.example', hits: 3 },
          { userKeyId: keyId, host: 'pay.example', hits: 4 },
          { userKeyId: keyId, host: 'a.example', hits: 1 },
          { userKeyId: keyId, host: 'b.example', hits: 1 },
          { userKeyId: keyId, host: 'swiss.example', hits: 9 },
        ],
        seenAt,
      });

      expect(await visits.listHostsByCountry(['RU', 'CN'])).toEqual([
        { host: 'cdn.example', country: 'RU', hits: 5 },
        { host: 'pay.example', country: 'CN', hits: 4 },
        { host: 'a.example', country: 'RU', hits: 1 },
        { host: 'b.example', country: 'RU', hits: 1 },
        { host: 'quiet.example', country: 'CN', hits: 0 },
      ]);
      expect(await visits.listHostsByCountry([])).toEqual([]);
    });

    it('keeps one row per address and only moves updated_at forward', async () => {
      const user = await newUser();
      const tariff = await dataSource
        .getRepository(Tariff)
        .save({ durationDays: 30, price: '199', currency: Currency.RUB });
      const keyId = randomUUID();
      const deletedId = randomUUID();
      await dataSource.getRepository(UserKey).insert([
        {
          id: keyId,
          userId: user.id,
          tariffId: tariff.id,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
        {
          id: deletedId,
          userId: user.id,
          tariffId: tariff.id,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      ]);
      await dataSource.getRepository(UserKey).softDelete(deletedId);
      const server = await dataSource.getRepository(Server).save({
        code: 'ip',
        host: 'ip.example.com',
        apiPort: 440,
        apiKey: 'secret',
      });
      const visits = new SiteVisitsRepository(dataSource);
      const seenAt = new Date('2026-11-01T00:00:00.000Z');
      const later = new Date('2026-11-20T00:00:00.000Z');
      const older = new Date('2026-10-01T00:00:00.000Z');

      expect(
        await visits.applyBatch({
          serverId: server.id,
          batchId: randomUUID(),
          entries: [],
          ips: [
            { userKeyId: keyId, ip: '203.0.113.9', country: 'DE' },
            { userKeyId: keyId, ip: '203.0.113.9', country: 'DE' },
            { userKeyId: keyId, ip: '2001:db8::1', country: null },
            { userKeyId: randomUUID(), ip: '203.0.113.10', country: 'US' },
            { userKeyId: deletedId, ip: '198.51.100.1', country: 'FR' },
          ],
          seenAt,
        }),
      ).toBe('applied');

      const listed = async () =>
        dataSource.query<{ ip: string; country: string | null; updated_at: Date }[]>(
          `SELECT host(ip) AS ip, country, updated_at FROM user_key_ips WHERE user_key_id = $1 ORDER BY host(ip)`,
          [keyId],
        );
      const first = await listed();
      expect(first.map((row) => row.ip)).toEqual(['2001:db8::1', '203.0.113.9']);
      expect(first.map((row) => row.country)).toEqual([null, 'DE']);
      expect(
        first.every((row) => new Date(row.updated_at).toISOString() === seenAt.toISOString()),
      ).toBe(true);

      const same = randomUUID();
      expect(
        await visits.applyBatch({
          serverId: server.id,
          batchId: same,
          entries: [],
          ips: [{ userKeyId: keyId, ip: '203.0.113.9', country: null }],
          seenAt: later,
        }),
      ).toBe('applied');
      expect(
        await visits.applyBatch({
          serverId: server.id,
          batchId: same,
          entries: [],
          ips: [{ userKeyId: keyId, ip: '203.0.113.9', country: null }],
          seenAt: later,
        }),
      ).toBe('duplicate');
      const moved = await listed();
      expect(moved).toHaveLength(2);
      const v4 = moved.find((row) => row.ip === '203.0.113.9');
      const v6 = moved.find((row) => row.ip === '2001:db8::1');
      expect(new Date(v4?.updated_at ?? 0).toISOString()).toBe(later.toISOString());
      expect(v4?.country).toBe('DE');
      expect(new Date(v6?.updated_at ?? 0).toISOString()).toBe(seenAt.toISOString());

      expect(
        await visits.applyBatch({
          serverId: server.id,
          batchId: randomUUID(),
          entries: [],
          ips: [{ userKeyId: keyId, ip: '203.0.113.9', country: null }],
          seenAt: older,
        }),
      ).toBe('applied');
      const kept = (await listed()).find((row) => row.ip === '203.0.113.9');
      expect(new Date(kept?.updated_at ?? 0).toISOString()).toBe(later.toISOString());

      expect(await visits.deleteIpsUpdatedBefore(new Date('2026-11-10T00:00:00.000Z'))).toBe(1);
      expect((await listed()).map((row) => row.ip)).toEqual(['203.0.113.9']);

      await visits.noteSubscription({
        userKeyId: keyId,
        ip: '198.51.100.20',
        country: 'NL',
        seenAt,
      });
      await visits.noteSubscription({
        userKeyId: keyId,
        ip: '198.51.100.20',
        country: null,
        seenAt: later,
      });
      await visits.noteSubscription({
        userKeyId: keyId,
        ip: '198.51.100.21',
        country: 'JP',
        seenAt,
      });
      await visits.noteSubscription({
        userKeyId: deletedId,
        ip: '198.51.100.22',
        country: 'FR',
        seenAt,
      });
      await visits.noteSubscription({
        userKeyId: keyId,
        ip: '198.51.100.21',
        country: 'JP',
        seenAt: older,
      });
      const subs = await visits.listSubscriptions([keyId], 30);
      expect(subs.total).toBe(2);
      expect(subs.rows.map((row) => row.ip)).toEqual(['198.51.100.20', '198.51.100.21']);
      expect(subs.rows.map((row) => row.country)).toEqual(['NL', 'JP']);
      expect(subs.rows[1]?.updatedAt.toISOString()).toBe(seenAt.toISOString());
      expect(
        await visits.deleteSubscriptionsUpdatedBefore(new Date('2026-11-10T00:00:00.000Z')),
      ).toBe(1);
      expect((await visits.listSubscriptions([keyId], 30)).rows.map((row) => row.ip)).toEqual([
        '198.51.100.20',
      ]);
    });
  });

  describe('TrafficRepository', () => {
    it('adds bytes to the same day and opens a new row for another day', async () => {
      const user = await newUser();
      const tariff = await dataSource
        .getRepository(Tariff)
        .save({ durationDays: 30, price: '199', currency: Currency.RUB });
      const keyId = randomUUID();
      const deletedId = randomUUID();
      await dataSource.getRepository(UserKey).insert([
        {
          id: keyId,
          userId: user.id,
          tariffId: tariff.id,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
        {
          id: deletedId,
          userId: user.id,
          tariffId: tariff.id,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      ]);
      await dataSource.getRepository(UserKey).softDelete(deletedId);
      const server = await dataSource.getRepository(Server).save({
        code: 'tr',
        host: 'tr.example.com',
        apiPort: 440,
        apiKey: 'secret',
      });
      const other = await dataSource.getRepository(Server).save({
        code: 'tr2',
        host: 'tr2.example.com',
        apiPort: 440,
        apiKey: 'secret',
      });
      const traffic = new TrafficRepository(dataSource);

      expect(
        await traffic.add(server.id, '2026-11-30', [
          { keyId, upLink: 10, downLink: 20 },
          { keyId: randomUUID(), upLink: 1, downLink: 1 },
          { keyId: deletedId, upLink: 5, downLink: 5 },
          { keyId, upLink: 1, downLink: 2 },
          { keyId: keyId, upLink: 0, downLink: 0 },
        ]),
      ).toBe(1);
      expect(await traffic.add(server.id, '2026-11-30', [{ keyId, upLink: 3, downLink: 4 }])).toBe(
        1,
      );
      expect(await traffic.add(other.id, '2026-11-30', [{ keyId, upLink: 7, downLink: 8 }])).toBe(
        1,
      );
      expect(
        await traffic.add(server.id, '2026-12-01', [{ keyId, upLink: 100, downLink: 200 }]),
      ).toBe(1);

      const rows: { server_id: string; up_link: string; down_link: string; created_at: string }[] =
        await dataSource.query(
          `SELECT server_id, up_link, down_link, created_at::text
           FROM traffics WHERE key_id = $1 ORDER BY created_at, up_link`,
          [keyId],
        );
      expect(rows).toEqual([
        { server_id: other.id, up_link: '7', down_link: '8', created_at: '2026-11-30' },
        { server_id: server.id, up_link: '14', down_link: '26', created_at: '2026-11-30' },
        { server_id: server.id, up_link: '100', down_link: '200', created_at: '2026-12-01' },
      ]);
      const used = await dataSource.getRepository(UserKey).findOneByOrFail({ id: keyId });
      expect(used.trafficUsed).toBe(26 + 8 + 200);
      const deleted = await dataSource.getRepository(UserKey).findOne({
        where: { id: deletedId },
        withDeleted: true,
      });
      expect(deleted?.trafficUsed).toBe(0);
    });

    it('stores only the growth when the node counters are not reset', async () => {
      const user = await newUser(9);
      const tariff = await dataSource
        .getRepository(Tariff)
        .save({ durationDays: 30, price: '199', currency: Currency.RUB });
      const keyId = randomUUID();
      await dataSource.getRepository(UserKey).insert({
        id: keyId,
        userId: user.id,
        tariffId: tariff.id,
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      const server = await dataSource.getRepository(Server).save({
        code: 'abs',
        host: 'abs.example.com',
        apiPort: 440,
        apiKey: 'secret',
      });
      const traffic = new TrafficRepository(dataSource);

      expect(
        await traffic.addCumulative(server.id, '2026-11-30', [
          { keyId, upLink: 100, downLink: 200 },
          { keyId: randomUUID(), upLink: 9, downLink: 9 },
        ]),
      ).toBe(1);
      expect(
        await traffic.addCumulative(server.id, '2026-11-30', [
          { keyId, upLink: 100, downLink: 200 },
        ]),
      ).toBe(0);
      expect(
        await traffic.addCumulative(server.id, '2026-11-30', [
          { keyId, upLink: 140, downLink: 250 },
        ]),
      ).toBe(1);
      expect(
        await traffic.addCumulative(server.id, '2026-11-30', [{ keyId, upLink: 5, downLink: 7 }]),
      ).toBe(1);

      const rows: { up_link: string; down_link: string }[] = await dataSource.query(
        `SELECT up_link, down_link FROM traffics WHERE key_id = $1`,
        [keyId],
      );
      expect(rows).toEqual([{ up_link: '145', down_link: '257' }]);
      const used = await dataSource.getRepository(UserKey).findOneByOrFail({ id: keyId });
      expect(used.trafficUsed).toBe(257);
      const counter: { up_link: string; down_link: string }[] = await dataSource.query(
        `SELECT up_link, down_link FROM traffic_counters WHERE key_id = $1`,
        [keyId],
      );
      expect(counter).toEqual([{ up_link: '5', down_link: '7' }]);
    });
  });
});
