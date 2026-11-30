import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { bigintToNumber } from '../transformers';
import { Server } from './server.entity';
import { UserKey } from './user-key.entity';

/**
 * Bytes a key sent through one server on one calendar day (D31).
 * `createdAt` is the Europe/Moscow date (`YYYY-MM-DD`), not the poll time.
 * A later poll the same day adds to `upLink` and `downLink`.
 */
@Entity({ name: 'traffics' })
@Unique('traffics_key_server_day', ['keyId', 'serverId', 'createdAt'])
@Index(['createdAt'])
export class Traffic {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'key_id', type: 'uuid' })
  keyId: string;

  @Column({ name: 'server_id', type: 'uuid' })
  serverId: string;

  @Column({ name: 'up_link', type: 'bigint', default: 0, transformer: bigintToNumber })
  upLink: number;

  @Column({ name: 'down_link', type: 'bigint', default: 0, transformer: bigintToNumber })
  downLink: number;

  /** Calendar day in Europe/Moscow. */
  @Column({ name: 'created_at', type: 'date' })
  createdAt: string;

  @ManyToOne(() => UserKey, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'key_id' })
  key?: UserKey;

  @ManyToOne(() => Server, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'server_id' })
  server?: Server;
}
