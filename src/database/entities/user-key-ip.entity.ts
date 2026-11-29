import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { UserKey } from './user-key.entity';

/**
 * One row per key and client address (D28). A repeat of the same address moves `updated_at`
 * and does not insert another row. The source port is not stored.
 */
@Entity({ name: 'user_key_ips' })
@Unique(['userKeyId', 'ip'])
@Index(['updatedAt'])
export class UserKeyIp {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_key_id', type: 'uuid' })
  userKeyId: string;

  @Column({ type: 'inet' })
  ip: string;

  /** ISO 3166-1 alpha-2. Null when the range is not in the country database. */
  @Column({ type: 'varchar', length: 2, nullable: true })
  country: string | null;

  @Column({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @ManyToOne(() => UserKey, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_key_id' })
  userKey?: UserKey;
}
