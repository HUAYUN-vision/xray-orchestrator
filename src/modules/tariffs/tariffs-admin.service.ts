import { Injectable, Logger } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import type { Tariff } from '../../database/entities';
import { type NewTariff, TariffsRepository } from '../../database/repositories/tariffs.repository';
import { UserKeysRepository } from '../../database/repositories/user-keys.repository';

export type TariffsAdminErrorCode = 'not_found' | 'in_use' | 'trial_taken';

export class TariffsAdminError extends Error {
  constructor(
    readonly code: TariffsAdminErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'TariffsAdminError';
  }
}

export interface TariffStatus {
  tariff: Tariff;
  /** Keys sold on it, including ones the user removed. */
  keys: number;
}

export interface TariffChange extends TariffStatus {
  /** Nothing is on sale: the shop is empty. */
  noneActive: boolean;
}

/**
 * Tariff management for admins.
 * - add: the tariff goes on sale immediately;
 * - update: days, price, currency and traffic of a tariff that already exists.
 *   Keys already bought keep the term and limit copied at purchase;
 * - hide: it disappears from the shop, keys already bought stay valid;
 * - delete: only when nobody bought it (`user_keys.tariff_id` is ON DELETE RESTRICT).
 *   A reference used only for auto-renew is cleared by the schema (ON DELETE SET NULL).
 */
@Injectable()
export class TariffsAdminService {
  private readonly logger = new Logger(TariffsAdminService.name);

  constructor(
    private readonly tariffs: TariffsRepository,
    private readonly keys: UserKeysRepository,
  ) {}

  async list(): Promise<TariffStatus[]> {
    const tariffs = await this.tariffs.findAll();
    const counts = await Promise.all(tariffs.map((t) => this.keys.countByTariff(t.id)));
    return tariffs.map((tariff, i) => ({ tariff, keys: counts[i] }));
  }

  async add(input: NewTariff): Promise<TariffChange> {
    const tariff = await this.write(() => this.tariffs.create(input));
    this.logger.log(
      `Tariff ${tariff.id} added: ${tariff.durationDays}d ${tariff.price} ${tariff.currency}`,
    );
    return this.change(tariff);
  }

  /** New days, price, currency and traffic. Sale status stays as it was. */
  async update(id: string, input: NewTariff): Promise<TariffChange> {
    if (!(await this.write(() => this.tariffs.update(id, input)))) {
      throw new TariffsAdminError('not_found');
    }
    const tariff = await this.mustGet(id);
    this.logger.log(
      `Tariff ${tariff.id} updated: ${tariff.durationDays}d ${tariff.price} ${tariff.currency}`,
    );
    return this.change(tariff);
  }

  /** `active: false` hides the tariff from sale. */
  async setActive(id: string, active: boolean): Promise<TariffChange> {
    if (!(await this.write(() => this.tariffs.setActive(id, active)))) {
      throw new TariffsAdminError('not_found');
    }
    const tariff = await this.mustGet(id);
    this.logger.log(`Tariff ${tariff.id} ${active ? 'shown' : 'hidden'}`);
    return this.change(tariff);
  }

  /**
   * Deletes a tariff nobody bought. A purchase that lands between the check and the
   * delete hits the foreign key and is reported as `in_use` too.
   */
  async remove(id: string): Promise<TariffChange> {
    const tariff = await this.mustGet(id);
    if ((await this.keys.countByTariff(id)) > 0) throw new TariffsAdminError('in_use');
    try {
      await this.tariffs.delete(id);
    } catch (err) {
      if (isForeignKeyViolation(err)) throw new TariffsAdminError('in_use');
      throw err;
    }
    this.logger.log(`Tariff ${tariff.id} deleted`);
    return this.change(tariff);
  }

  async get(id: string): Promise<TariffStatus> {
    const tariff = await this.mustGet(id);
    return { tariff, keys: await this.keys.countByTariff(id) };
  }

  private async mustGet(id: string): Promise<Tariff> {
    const tariff = await this.tariffs.findById(id);
    if (!tariff) throw new TariffsAdminError('not_found');
    return tariff;
  }

  /** A second active trial hits the partial unique index. */
  private async write<T>(op: () => Promise<T>): Promise<T> {
    try {
      return await op();
    } catch (err) {
      if (isUniqueViolation(err)) throw new TariffsAdminError('trial_taken');
      throw err;
    }
  }

  private async change(tariff: Tariff): Promise<TariffChange> {
    const [keys, active] = await Promise.all([
      this.keys.countByTariff(tariff.id),
      this.tariffs.countActive(),
    ]);
    return { tariff, keys, noneActive: active === 0 };
  }
}

/** Postgres `foreign_key_violation`. */
function isForeignKeyViolation(err: unknown): boolean {
  return postgresCode(err) === '23503';
}

/** Postgres `unique_violation`. The only unique index on tariffs is the one active trial. */
function isUniqueViolation(err: unknown): boolean {
  return postgresCode(err) === '23505';
}

function postgresCode(err: unknown): string | undefined {
  if (!(err instanceof QueryFailedError)) return undefined;
  return (err.driverError as { code?: string }).code;
}
