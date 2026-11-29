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
 * One row per key and address that fetched the subscription (D29).
 * A repeat moves `updated_at`. This is not the tunnel address in `user_key_ips`.
 */
@Entity({ name: 'user_key_subscription_ips' })
@Unique(['userKeyId', 'ip'])
@Index(['updatedAt'])
export class UserKeySubscriptionIp {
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
