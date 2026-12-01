import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { bigintToNumber } from '../transformers';

/** Telegram user of the bot. */
@Entity({ name: 'users' })
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'telegram_id', type: 'bigint', unique: true, transformer: bigintToNumber })
  telegramId: number;

  @Column({ type: 'varchar', length: 32, nullable: true })
  username: string | null;

  @Column({ name: 'first_name', type: 'varchar', length: 255 })
  firstName: string;

  /** Explicitly chosen language; `null` means "follow Telegram's language_code". */
  @Column({ type: 'varchar', length: 8, nullable: true })
  language: string | null;

  /**
   * Id of the trial key this user already took (D42). Stays set after that key
   * expires or is removed from the list, so the trial cannot be claimed again.
   * No foreign key: the value is a marker, and the key row may be soft-deleted.
   */
  @Column({ name: 'trial_key_id', type: 'uuid', nullable: true })
  trialKeyId: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
