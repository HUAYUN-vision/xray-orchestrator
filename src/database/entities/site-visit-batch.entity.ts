import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Server } from './server.entity';

/**
 * One row per batch taken from a node. It stays until the node has dropped `pending.json`,
 * so a repeated pull of the same `batchId` does not add the hits again.
 * After `ackedAt` is set, the daily cleanup may remove the row.
 */
@Entity({ name: 'site_visit_batches' })
@Unique(['serverId', 'batchId'])
@Index(['ackedAt'])
export class SiteVisitBatch {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'server_id', type: 'uuid' })
  serverId: string;

  @Column({ name: 'batch_id', type: 'uuid' })
  batchId: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  /** Set after the node deleted `pending.json`. */
  @Column({ name: 'acked_at', type: 'timestamptz', nullable: true })
  ackedAt: Date | null;

  @ManyToOne(() => Server, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'server_id' })
  server?: Server;
}
