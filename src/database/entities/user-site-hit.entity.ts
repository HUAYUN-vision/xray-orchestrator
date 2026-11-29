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
 * One row per key and host (D26). A repeat visit adds to `hits` and moves `last_seen`.
 * `first_seen` stays at the earliest time. The full URL is not stored: the tunnel only shows the host.
 */
@Entity({ name: 'user_site_hits' })
@Unique(['userKeyId', 'host'])
@Index(['lastSeen'])
export class UserSiteHit {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_key_id', type: 'uuid' })
  userKeyId: string;

  @Column({ type: 'varchar', length: 253 })
  host: string;

  @Column({ name: 'first_seen', type: 'timestamptz' })
  firstSeen: Date;

  @Column({ name: 'last_seen', type: 'timestamptz' })
  lastSeen: Date;

  @Column({ type: 'int' })
  hits: number;

  @ManyToOne(() => UserKey, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_key_id' })
  userKey?: UserKey;
}
