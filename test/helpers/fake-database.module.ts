import { Global, Module } from '@nestjs/common';
import { DatabaseHealthIndicator } from '../../src/database/database.health';
import { BalanceRepository } from '../../src/database/repositories/balance.repository';
import { ServersRepository } from '../../src/database/repositories/servers.repository';
import { TariffsRepository } from '../../src/database/repositories/tariffs.repository';
import { SiteVisitsRepository } from '../../src/database/repositories/site-visits.repository';
import { TrafficRepository } from '../../src/database/repositories/traffic.repository';
import { UserKeysRepository } from '../../src/database/repositories/user-keys.repository';
import { UsersRepository } from '../../src/database/repositories/users.repository';
import { InMemoryUsersRepository } from './in-memory-users.repository';

const none = () => Promise.resolve(null);
const empty = () => Promise.resolve([]);

/** Replaces DatabaseModule in e2e tests: same exports, no Postgres. */
@Global()
@Module({
  providers: [
    { provide: UsersRepository, useClass: InMemoryUsersRepository },
    { provide: BalanceRepository, useValue: { findByUserId: none } },
    {
      provide: TariffsRepository,
      useValue: { findActive: empty, findActiveById: none, findActiveTrial: none },
    },
    {
      provide: ServersRepository,
      useValue: {
        findEnabled: empty,
        findAll: empty,
        findUnreachableForAlert: empty,
        markUnreachable: () => Promise.resolve(),
        clearUnreachable: () => Promise.resolve(),
        markUnreachableAlerted: () => Promise.resolve(),
      },
    },
    {
      provide: UserKeysRepository,
      useValue: {
        findActive: none,
        findOwned: none,
        findByUser: empty,
        findExpired: empty,
        findDueExpiryWarnings: empty,
        claimExpiryWarnings: empty,
        findLiveIds: empty,
        findDeadIds: empty,
        findById: none,
      },
    },
    {
      provide: SiteVisitsRepository,
      useValue: {
        applyBatch: () => Promise.resolve('applied'),
        markAcked: () => Promise.resolve(),
        listHosts: () => Promise.resolve({ total: 0, rows: [] }),
        listHostsByCountry: empty,
        deleteSeenBefore: () => Promise.resolve(0),
        deleteIpsUpdatedBefore: () => Promise.resolve(0),
        deleteSubscriptionsUpdatedBefore: () => Promise.resolve(0),
        noteSubscription: () => Promise.resolve(),
        listConnections: () => Promise.resolve({ total: 0, rows: [] }),
        listSubscriptions: () => Promise.resolve({ total: 0, rows: [] }),
        deleteAckedBefore: () => Promise.resolve(0),
      },
    },
    { provide: TrafficRepository, useValue: { add: () => Promise.resolve(0) } },
    {
      provide: DatabaseHealthIndicator,
      useValue: { check: () => Promise.resolve({ database: { status: 'up' } }) },
    },
  ],
  exports: [
    UsersRepository,
    BalanceRepository,
    TariffsRepository,
    ServersRepository,
    UserKeysRepository,
    SiteVisitsRepository,
    TrafficRepository,
    DatabaseHealthIndicator,
  ],
})
export class FakeDatabaseModule {}
