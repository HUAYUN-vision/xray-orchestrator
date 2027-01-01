import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Currency, TransactionKind, TransactionStatus, TransactionType } from '../enums';
import { MONEY } from '../transformers';
import { User } from './user.entity';

export interface DepositMeta {
  /** Payment provider, e.g. `yookassa`, `wechat`, `usdt`. */
  provider: string;
  /** Original Stars invoice amount before conversion to USDT. */
  stars?: string;
  /** USDT chain: `ton`, `ethereum`, `tron`. */
  network?: string;
  /** Exact transfer amount when it differs from the order (Ethereum / TRON tail). */
  payAmount?: string;
  payAddress?: string;
  /** TON comment required to match the transfer. */
  memo?: string;
  /** Invoice id at payments-service. */
  paymentId?: string;
  /** Payment page (yookassa) or `weixin://` link for a QR code (wechat). */
  paymentUrl?: string;
  /** Menu message to refresh when the deposit is paid. */
  messageId?: number;
  /** User's language at the time of the top-up: for the "paid" notification. */
  locale?: string;
}

export interface PaymentMeta {
  tariffId: string;
  userKeyId: string;
  /** Price in the tariff currency and the rate used, when paid in another currency. */
  price?: { amount: string; currency: Currency; rate?: string };
}

export interface RefundMeta {
  /** Transaction being refunded. */
  transactionId: string;
  reason?: string;
}

export interface ExchangeMeta {
  /** The paired transaction in the other currency. */
  pairedTransactionId: string;
  rate: string;
}

export interface AdjustmentMeta {
  /** Admin who made the change. */
  byUserId?: string;
  comment?: string;
}

export type TransactionMeta =
  DepositMeta | PaymentMeta | RefundMeta | ExchangeMeta | AdjustmentMeta;

/** Append-only ledger of balance movements. `amount` is always positive; direction is `type`. */
@Entity({ name: 'transactions' })
@Index(['userId', 'createdAt'])
@Check('chk_transactions_amount_positive', 'amount > 0')
export class Transaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ ...MONEY })
  amount: string;

  @Column({ type: 'enum', enum: Currency, enumName: 'currency' })
  currency: Currency;

  @Column({ type: 'enum', enum: TransactionType, enumName: 'transaction_type' })
  type: TransactionType;

  @Column({ type: 'enum', enum: TransactionKind, enumName: 'transaction_kind' })
  kind: TransactionKind;

  @Column({
    type: 'enum',
    enum: TransactionStatus,
    enumName: 'transaction_status',
    default: TransactionStatus.Completed,
  })
  status: TransactionStatus;

  @Column({ type: 'jsonb', nullable: true })
  meta: TransactionMeta | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;
}
