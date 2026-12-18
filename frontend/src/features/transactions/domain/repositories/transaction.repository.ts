import type { Page } from '@/core/domain';
import type {
  AdminDecision,
  PaymentDraft,
  Transaction,
  TransactionFilters,
  TransferDraft,
} from '../entities/transaction';

export interface TransactionRepository {
  list(filters: TransactionFilters): Promise<Page<Transaction>>;
  createTransfer(draft: TransferDraft, idempotencyKey: string): Promise<Transaction>;
  createPayment(draft: PaymentDraft, idempotencyKey: string): Promise<Transaction>;
}

export interface AdminTransactionRepository {
  list(filters: TransactionFilters): Promise<Page<Transaction>>;
  intervene(id: string, decision: AdminDecision, reason: string): Promise<Transaction>;
}
