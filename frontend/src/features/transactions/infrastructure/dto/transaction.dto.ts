import { z } from 'zod';
import { zDisplayText } from '@/core/application/validation';
import { AI_DECISIONS, RISK_LEVELS, TRANSACTION_STATUSES, TRANSACTION_TYPES } from '@/core/domain';

export const TransactionDtoSchema = z.object({
  id: z.string(),
  account_id: z.string(),
  account_number: z.string().nullish(),
  beneficiary_id: z.string().nullish(),
  counterparty: zDisplayText().nullish(),
  description: zDisplayText().nullish(),
  amount: z.union([z.string(), z.number()]),
  currency: z.enum(['USD', 'CDF']),
  transaction_type: z.enum(TRANSACTION_TYPES),
  channel: z.enum(['WEB', 'MOBILE', 'AGENCE']).catch('WEB'),
  direction: z.enum(['DEBIT', 'CREDIT']).default('DEBIT'),
  status: z.enum(TRANSACTION_STATUSES),
  risk_level: z.enum(RISK_LEVELS).nullish(),
  ai_decision: z.enum(AI_DECISIONS).nullish(),
  ai_reason: zDisplayText().nullish(),
  incident_id: z.string().nullish(),
  fraud_confirmed: z.boolean().default(false),
  holder_name: zDisplayText().nullish(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type TransactionDto = z.infer<typeof TransactionDtoSchema>;

export const TransactionPageDtoSchema = z.object({
  items: z.array(TransactionDtoSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  page_size: z.number().int().positive(),
});

export interface TransferRequestDto {
  account_id: string;
  beneficiary_id: string;
  amount: string;
  currency: 'USD' | 'CDF';
  description: string | null;
}

export interface PaymentRequestDto {
  account_id: string;
  merchant: string;
  reference: string | null;
  amount: string;
  currency: 'USD' | 'CDF';
}

export interface InterventionRequestDto {
  decision: 'APPROVE' | 'REJECT' | 'RETRY_ANALYSIS';
  reason: string;
}

export interface TransactionQueryDto {
  page: number;
  page_size: number;
  status?: string;
  type?: string;
  search?: string;
}
