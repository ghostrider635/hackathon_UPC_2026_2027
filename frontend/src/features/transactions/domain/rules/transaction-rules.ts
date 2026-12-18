import { gte, isPositive, type AccountStatus, type Money, type TransactionStatus } from '@/core/domain';
import type { Transaction } from '../entities/transaction';

export type OutcomeKind = 'executed' | 'suspended' | 'verification' | 'rejected' | 'pending' | 'approved';

export interface Outcome {
  readonly kind: OutcomeKind;
  readonly title: string;
  readonly message: string;
  readonly debited: boolean;
}

/** Message de résultat affiché au client selon la décision appliquée par la banque. */
export function outcomeOf(tx: Pick<Transaction, 'status' | 'aiReason'>): Outcome {
  switch (tx.status) {
    case 'EXECUTED':
      return {
        kind: 'executed',
        title: 'Opération exécutée',
        message: 'Les contrôles bancaires et l’analyse de sécurité sont validés. Votre compte a été débité.',
        debited: true,
      };
    case 'APPROVED':
      return {
        kind: 'approved',
        title: 'Opération approuvée',
        message: 'Analyse favorable, exécution en cours.',
        debited: false,
      };
    case 'SUSPENDED':
      return {
        kind: 'suspended',
        title: 'Opération suspendue',
        message:
          'Nos agents de sécurité ont détecté un comportement inhabituel. Aucun débit n’a été effectué.',
        debited: false,
      };
    case 'PENDING_VERIFICATION':
      return {
        kind: 'verification',
        title: 'Vérification requise',
        message:
          'Confirmez ou contestez cette opération depuis le Centre de sécurité. Aucun débit n’a été effectué.',
        debited: false,
      };
    case 'REJECTED':
      return {
        kind: 'rejected',
        title: 'Opération rejetée',
        message: 'L’opération a été bloquée pour vous protéger. Aucun débit n’a été effectué.',
        debited: false,
      };
    case 'PENDING_ANALYSIS':
      return {
        kind: 'pending',
        title: 'Analyse en cours',
        message: 'Analyse en cours, votre compte n’a pas été débité.',
        debited: false,
      };
  }
}

export interface DebitCheckInput {
  readonly balance: Money;
  readonly status: AccountStatus;
}

/** Contrôles bancaires côté client (le backend les refait systématiquement). */
export function validateDebit(account: DebitCheckInput, amount: Money): string | null {
  if (account.status !== 'ACTIVE')
    return 'Ce compte est restreint : les opérations sortantes sont suspendues.';
  if (amount.currency !== account.balance.currency) return 'La devise ne correspond pas au compte débité.';
  if (!isPositive(amount)) return 'Le montant doit être supérieur à zéro.';
  if (!gte(account.balance, amount)) return 'Solde insuffisant.';
  return null;
}

/** Découpe un motif IA en éléments lisibles. */
export function readableReasons(aiReason: string | null): string[] {
  if (!aiReason) return [];
  return aiReason
    .split(/\s·\s|\s\|\s/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1));
}

export const INTERVENABLE_STATUSES: readonly TransactionStatus[] = [
  'PENDING_ANALYSIS',
  'SUSPENDED',
  'PENDING_VERIFICATION',
];

export function canIntervene(tx: Pick<Transaction, 'status'>): boolean {
  return INTERVENABLE_STATUSES.includes(tx.status);
}

export function isBlockedByAI(tx: Pick<Transaction, 'status'>): boolean {
  return tx.status === 'SUSPENDED' || tx.status === 'REJECTED' || tx.status === 'PENDING_VERIFICATION';
}
