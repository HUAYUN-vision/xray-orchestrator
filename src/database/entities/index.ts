import { BalanceAccount } from './balance-account.entity';
import { Server } from './server.entity';
import { SiteVisitBatch } from './site-visit-batch.entity';
import { Tariff } from './tariff.entity';
import { Transaction } from './transaction.entity';
import { User } from './user.entity';
import { UserKey } from './user-key.entity';
import { UserSiteHit } from './user-site-hit.entity';

export { BalanceAccount, Server, SiteVisitBatch, Tariff, Transaction, User, UserKey, UserSiteHit };
export type {
  AdjustmentMeta,
  DepositMeta,
  ExchangeMeta,
  PaymentMeta,
  RefundMeta,
  TransactionMeta,
} from './transaction.entity';

/** Every entity must be listed here: used by the Nest module and the CLI data source. */
export const ENTITIES = [
  User,
  BalanceAccount,
  Transaction,
  Server,
  Tariff,
  UserKey,
  UserSiteHit,
  SiteVisitBatch,
];
