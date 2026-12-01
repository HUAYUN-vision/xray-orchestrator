import { BalanceAccount } from './balance-account.entity';
import { Server } from './server.entity';
import { SiteHostIp } from './site-host-ip.entity';
import { SiteVisitBatch } from './site-visit-batch.entity';
import { Tariff } from './tariff.entity';
import { Traffic } from './traffic.entity';
import { TrafficCounter } from './traffic-counter.entity';
import { Transaction } from './transaction.entity';
import { User } from './user.entity';
import { UserKey } from './user-key.entity';
import { UserKeyIp } from './user-key-ip.entity';
import { UserKeySubscriptionIp } from './user-key-subscription-ip.entity';
import { UserSiteHit } from './user-site-hit.entity';

export {
  BalanceAccount,
  Server,
  SiteHostIp,
  SiteVisitBatch,
  Tariff,
  Traffic,
  TrafficCounter,
  Transaction,
  User,
  UserKey,
  UserKeyIp,
  UserKeySubscriptionIp,
  UserSiteHit,
};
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
  SiteHostIp,
  Tariff,
  Traffic,
  TrafficCounter,
  UserKey,
  UserKeyIp,
  UserKeySubscriptionIp,
  UserSiteHit,
  SiteVisitBatch,
];
