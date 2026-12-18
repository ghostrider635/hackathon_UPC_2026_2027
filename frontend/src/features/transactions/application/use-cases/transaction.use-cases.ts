import { AppError, type Page } from '@/core/domain';
import type {
  AdminDecision,
  PaymentDraft,
  Transaction,
  TransactionFilters,
  TransferDraft,
} from '../../domain/entities/transaction';
import type {
  AdminTransactionRepository,
  TransactionRepository,
} from '../../domain/repositories/transaction.repository';
import { canIntervene, validateDebit, type DebitCheckInput } from '../../domain/rules/transaction-rules';

/** Virement : contrôles locaux puis envoi idempotent (la banque refait tous les contrôles). */
export async function createTransfer(
  repo: TransactionRepository,
  source: DebitCheckInput,
  draft: TransferDraft,
  idempotencyKey: string,
): Promise<Transaction> {
  const error = validateDebit(source, draft.amount);
  if (error) throw new AppError('BUSINESS', error);
  if (!draft.beneficiaryId) throw new AppError('VALIDATION', 'Choisissez un bénéficiaire.');
  return repo.createTransfer(draft, idempotencyKey);
}

export async function createPayment(
  repo: TransactionRepository,
  source: DebitCheckInput,
  draft: PaymentDraft,
  idempotencyKey: string,
): Promise<Transaction> {
  const error = validateDebit(source, draft.amount);
  if (error) throw new AppError('BUSINESS', error);
  if (!draft.merchant.trim()) throw new AppError('VALIDATION', 'Indiquez le bénéficiaire du paiement.');
  return repo.createPayment(draft, idempotencyKey);
}

export function getTransactionHistory(
  repo: TransactionRepository,
  filters: TransactionFilters,
): Promise<Page<Transaction>> {
  return repo.list({ ...filters, search: filters.search?.trim() || undefined });
}

export async function interveneOnTransaction(
  repo: AdminTransactionRepository,
  tx: Transaction,
  decision: AdminDecision,
  reason: string,
): Promise<Transaction> {
  if (!canIntervene(tx))
    throw new AppError('CONFLICT', 'Cette transaction ne peut plus faire l’objet d’une intervention.');
  if (reason.trim().length < 5) throw new AppError('VALIDATION', 'Motif obligatoire (5 caractères minimum).');
  return repo.intervene(tx.id, decision, reason.trim());
}
