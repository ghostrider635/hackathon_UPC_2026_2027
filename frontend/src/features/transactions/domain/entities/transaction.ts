import type { AIDecision, Money, RiskLevel, TransactionStatus, TransactionType } from '@/core/domain';

export type Direction = 'DEBIT' | 'CREDIT';
export type Channel = 'WEB' | 'MOBILE' | 'AGENCE';

export interface Transaction {
  readonly id: string;
  readonly accountId: string;
  readonly accountNumber: string;
  readonly type: TransactionType;
  readonly direction: Direction;
  readonly amount: Money;
  readonly counterparty: string;
  readonly description: string | null;
  readonly channel: Channel;
  readonly status: TransactionStatus;
  readonly riskLevel: RiskLevel | null;
  readonly aiDecision: AIDecision | null;
  readonly aiReason: string | null;
  readonly incidentId: string | null;
  readonly fraudConfirmed: boolean;
  readonly holderName: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface TransferDraft {
  readonly accountId: string;
  readonly beneficiaryId: string;
  readonly amount: Money;
  readonly description: string | null;
}

export interface PaymentDraft {
  readonly accountId: string;
  readonly merchant: string;
  readonly reference: string | null;
  readonly amount: Money;
}

export interface TransactionFilters {
  readonly page: number;
  readonly pageSize: number;
  readonly status?: TransactionStatus | undefined;
  readonly type?: TransactionType | undefined;
  readonly search?: string | undefined;
}

export type AdminDecision = 'APPROVE' | 'REJECT' | 'RETRY_ANALYSIS';
