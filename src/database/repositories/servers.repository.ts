import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThanOrEqual, type Repository } from 'typeorm';
import { Server } from '../entities';

/** Server with its API key loaded (the column is not selected by default). */
export type ServerWithKey = Server & { apiKey: string };

const ALL_COLUMNS = {
  id: true,
  code: true,
  host: true,
  apiPort: true,
  apiKey: true,
  enabled: true,
  unreachableSince: true,
  unreachableAlertedAt: true,
  createdAt: true,
} as const;

export interface NewServer {
  code: string;
  host: string;
  apiPort: number;
  apiKey: string;
}

@Injectable()
export class ServersRepository {
  constructor(@InjectRepository(Server) private readonly repo: Repository<Server>) {}

  /** Servers new keys are created on, with API keys. */
  findEnabled(): Promise<ServerWithKey[]> {
    return this.repo.find({
      where: { enabled: true },
      select: ALL_COLUMNS,
      order: { code: 'ASC' },
    });
  }

  /** All servers, including disabled ones (they may still hold old clients). */
  findAll(): Promise<ServerWithKey[]> {
    return this.repo.find({ select: ALL_COLUMNS, order: { code: 'ASC' } });
  }

  /**
   * Enabled servers whose outage is at least as old as `olderThan`, and whose
   * last admin alert is missing or just as old (D51). One row, one message.
   */
  findUnreachableForAlert(olderThan: Date): Promise<ServerWithKey[]> {
    const silent = () => LessThanOrEqual(olderThan);
    return this.repo.find({
      select: ALL_COLUMNS,
      where: [
        { enabled: true, unreachableSince: silent(), unreachableAlertedAt: IsNull() },
        { enabled: true, unreachableSince: silent(), unreachableAlertedAt: silent() },
      ],
      order: { code: 'ASC' },
    });
  }

  findById(id: string): Promise<ServerWithKey | null> {
    return this.repo.findOne({
      where: { id },
      select: ALL_COLUMNS,
    });
  }

  /** Is the code or host already taken (unique columns). */
  async existsByCodeOrHost(code: string, host: string): Promise<boolean> {
    return this.repo.exists({ where: [{ code }, { host }] });
  }

  create(input: NewServer): Promise<ServerWithKey> {
    return this.repo.save(this.repo.create({ ...input, enabled: true }));
  }

  /**
   * `false` if there is no such server.
   * Disabling is an admin action: the outage columns are cleared in the same UPDATE,
   * so a switched-off server is not kept as "not responding" (D51).
   */
  async setEnabled(id: string, enabled: boolean): Promise<boolean> {
    const result = enabled
      ? await this.repo.update({ id }, { enabled: true })
      : await this.repo
          .createQueryBuilder()
          .update(Server)
          .set({ enabled: false, unreachableSince: null, unreachableAlertedAt: null })
          .where('id = :id', { id })
          .execute();
    return result.affected === 1;
  }

  /**
   * First network failure only. A later timeout does not move the timestamp.
   * A disabled server is left alone: turning it back on starts the clock again.
   */
  async markUnreachable(host: string): Promise<void> {
    await this.repo.query(
      `UPDATE servers
       SET unreachable_since = now()
       WHERE host = $1 AND enabled = true AND unreachable_since IS NULL`,
      [host],
    );
  }

  /** Any HTTP answer from the node: the API port is up, so both marks go away. */
  async clearUnreachable(host: string): Promise<void> {
    await this.repo.query(
      `UPDATE servers
       SET unreachable_since = NULL, unreachable_alerted_at = NULL
       WHERE host = $1 AND unreachable_since IS NOT NULL`,
      [host],
    );
  }

  /** Written after an alert attempt, including when one admin could not be reached. */
  async markUnreachableAlerted(host: string): Promise<void> {
    await this.repo.query(
      `UPDATE servers
       SET unreachable_alerted_at = now()
       WHERE host = $1 AND unreachable_since IS NOT NULL`,
      [host],
    );
  }

  async delete(id: string): Promise<void> {
    await this.repo.delete({ id });
  }

  countEnabled(): Promise<number> {
    return this.repo.countBy({ enabled: true });
  }
}
