import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import type { Currency } from '../enums';
import { Tariff } from '../entities';

export interface NewTariff {
  durationDays: number;
  /** Non-negative decimal string. `0` is a free tariff. A trial tariff is always `0`. */
  price: string;
  currency: Currency;
  /** Bytes; `null` — unlimited. */
  trafficLimit: number | null;
  /** Trial offer: hidden from the shop, one active row (D42). */
  trial: boolean;
}

@Injectable()
export class TariffsRepository {
  constructor(@InjectRepository(Tariff) private readonly repo: Repository<Tariff>) {}

  /** Tariffs on sale, shortest first. The trial tariff is not in the shop (D42). */
  findActive(): Promise<Tariff[]> {
    return this.repo.find({
      where: { active: true, trial: false },
      order: { durationDays: 'ASC' },
    });
  }

  /** The trial tariff on sale, if there is one. */
  findActiveTrial(): Promise<Tariff | null> {
    return this.repo.findOne({
      where: { active: true, trial: true },
      order: { durationDays: 'ASC' },
    });
  }

  /** Every tariff, on sale first, then shortest. */
  findAll(): Promise<Tariff[]> {
    return this.repo.find({ order: { active: 'DESC', durationDays: 'ASC', price: 'ASC' } });
  }

  /** On sale and not a trial. A trial key is claimed, not bought. */
  findActiveById(id: string): Promise<Tariff | null> {
    return this.repo.findOneBy({ id, active: true, trial: false });
  }

  /** Active or hidden. */
  findById(id: string): Promise<Tariff | null> {
    return this.repo.findOneBy({ id });
  }

  create(input: NewTariff): Promise<Tariff> {
    return this.repo.save(this.repo.create({ ...input, active: true }));
  }

  /** `false` if there is no such tariff. */
  async setActive(id: string, active: boolean): Promise<boolean> {
    const result = await this.repo.update({ id }, { active });
    return result.affected === 1;
  }

  /**
   * Replaces days, price, currency and traffic. Does not touch `active`.
   * `false` if there is no such tariff.
   */
  async update(id: string, input: NewTariff): Promise<boolean> {
    const result = await this.repo.update({ id }, input);
    return result.affected === 1;
  }

  async delete(id: string): Promise<void> {
    await this.repo.delete({ id });
  }

  /** Shop tariffs. An active trial does not count: buyers do not see it in the list. */
  countActive(): Promise<number> {
    return this.repo.countBy({ active: true, trial: false });
  }
}
