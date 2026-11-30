import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { bigintToNumber } from '../transformers';
import { Server } from './server.entity';
import { UserKey } from './user-key.entity';

/**
 * Last absolute uplink/downlink read from a node without `-reset` (D33).
 * The next local poll stores only the growth since this row.
 */
@Entity({ name: 'traffic_counters' })
@Unique('traffic_counters_key_server', ['keyId', 'serverId'])
export class TrafficCounter {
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

  @ManyToOne(() => UserKey, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'key_id' })
  key?: UserKey;

  @ManyToOne(() => Server, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'server_id' })
  server?: Server;
}
