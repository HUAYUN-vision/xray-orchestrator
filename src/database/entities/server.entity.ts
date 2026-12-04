import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * A node running xray-server-instance (VLESS + Reality).
 * Managed through its HTTP API: `POST http://{host}:{apiPort}/commands` with `X-API-Key`.
 * Reality params (public key, SNI, port, short id) are read from the node, not stored here.
 */
@Entity({ name: 'servers' })
export class Server {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Short location code, also used as an i18n key for the name/flag, e.g. `nl`. */
  @Column({ type: 'varchar', length: 32, unique: true })
  code: string;

  /** Public address used both for the API and in vless:// links. */
  @Column({ type: 'varchar', length: 255, unique: true })
  host: string;

  @Column({ name: 'api_port', type: 'int', default: 440 })
  apiPort: number;

  /** Value of the instance's API_KEY. Never expose it to users. */
  @Column({ name: 'api_key', type: 'varchar', length: 255, select: false })
  apiKey: string;

  /** New keys are created only on enabled servers. */
  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  /**
   * First `timeout` or `unreachable` from `POST /commands` (D51).
   * `null` — the subscription waits for this server. Later timeouts do not move it.
   * Not the same as `enabled = false`, which is an admin action.
   */
  @Column({ name: 'unreachable_since', type: 'timestamptz', nullable: true })
  unreachableSince: Date | null;

  /** Last admin alert for the current outage. `null` — none sent yet. */
  @Column({ name: 'unreachable_alerted_at', type: 'timestamptz', nullable: true })
  unreachableAlertedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
