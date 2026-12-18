import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useInject } from '@/core/application/di';
import { newIdempotencyKey } from '@/core/infrastructure/token-store';
import type {
  AdminDecision,
  PaymentDraft,
  Transaction,
  TransactionFilters,
  TransferDraft,
} from '../../domain/entities/transaction';
import type { DebitCheckInput } from '../../domain/rules/transaction-rules';
import { AdminTransactionRepositoryToken, TransactionRepositoryToken } from '../tokens';
import {
  createPayment,
  createTransfer,
  getTransactionHistory,
  interveneOnTransaction,
} from '../use-cases/transaction.use-cases';

export const transactionKeys = {
  all: ['transactions'] as const,
  list: (f: TransactionFilters) => ['transactions', 'list', f] as const,
  admin: (f: TransactionFilters) => ['transactions', 'admin', f] as const,
};

export function useTransactionHistory(filters: TransactionFilters) {
  const repo = useInject(TransactionRepositoryToken);
  return useQuery({
    queryKey: transactionKeys.list(filters),
    queryFn: () => getTransactionHistory(repo, filters),
    placeholderData: keepPreviousData,
    refetchInterval: 5000,
  });
}

/** Clé d'idempotence générée côté client, une par intention de paiement (réutilisée en cas de nouvel essai). */
export function createIdempotencyKey(): string {
  return newIdempotencyKey('WEB');
}

function useInvalidateBanking() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries();
}

export function useCreateTransfer() {
  const repo = useInject(TransactionRepositoryToken);
  const invalidate = useInvalidateBanking();
  return useMutation({
    mutationFn: (v: { source: DebitCheckInput; draft: TransferDraft; idempotencyKey: string }) =>
      createTransfer(repo, v.source, v.draft, v.idempotencyKey),
    onSettled: invalidate,
  });
}

export function useCreatePayment() {
  const repo = useInject(TransactionRepositoryToken);
  const invalidate = useInvalidateBanking();
  return useMutation({
    mutationFn: (v: { source: DebitCheckInput; draft: PaymentDraft; idempotencyKey: string }) =>
      createPayment(repo, v.source, v.draft, v.idempotencyKey),
    onSettled: invalidate,
  });
}

export function useAdminTransactions(filters: TransactionFilters) {
  const repo = useInject(AdminTransactionRepositoryToken);
  return useQuery({
    queryKey: transactionKeys.admin(filters),
    queryFn: () => repo.list(filters),
    placeholderData: keepPreviousData,
    refetchInterval: 5000,
  });
}

export function useIntervention() {
  const repo = useInject(AdminTransactionRepositoryToken);
  const invalidate = useInvalidateBanking();
  return useMutation({
    mutationFn: (v: { tx: Transaction; decision: AdminDecision; reason: string }) =>
      interveneOnTransaction(repo, v.tx, v.decision, v.reason),
    onSettled: invalidate,
  });
}
