import { Column, Entity, Index, PrimaryGeneratedColumn, Unique } from 'typeorm';

/**
 * Last address of one site (D36). One row per host. A later visit replaces `ip`
 * only when the saved address is no longer in DNS. `updated_at` is the last check.
 */
@Entity({ name: 'site_host_ips' })
@Unique(['host'])
@Index(['updatedAt'])
export class SiteHostIp {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 253 })
  host: string;

  @Column({ type: 'inet' })
  ip: string;

  /** ISO 3166-1 alpha-2 of `ip`. Null when the range is not in the country database. */
  @Column({ type: 'varchar', length: 2, nullable: true })
  country: string | null;

  @Column({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
