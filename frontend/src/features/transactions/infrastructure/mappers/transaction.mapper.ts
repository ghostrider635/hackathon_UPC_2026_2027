import { moneyFromDecimal, moneyToDecimal, type Page } from '@/core/domain';
import type {
  PaymentDraft,
  Transaction,
  TransactionFilters,
  TransferDraft,
} from '../../domain/entities/transaction';
import type {
  PaymentRequestDto,
  TransactionDto,
  TransactionQueryDto,
  TransferRequestDto,
} from '../dto/transaction.dto';

export function toTransaction(dto: TransactionDto): Transaction {
  return {
    id: dto.id,
    accountId: dto.account_id,
    accountNumber: dto.account_number ?? '',
    type: dto.transaction_type,
    direction: dto.direction,
    amount: moneyFromDecimal(dto.amount, dto.currency),
    counterparty: dto.counterparty ?? '—',
    description: dto.description ?? null,
    channel: dto.channel,
    status: dto.status,
    riskLevel: dto.risk_level ?? null,
    aiDecision: dto.ai_decision ?? null,
    aiReason: dto.ai_reason ?? null,
    incidentId: dto.incident_id ?? null,
    fraudConfirmed: dto.fraud_confirmed,
    holderName: dto.holder_name ?? null,
    createdAt: new Date(dto.created_at),
    updatedAt: new Date(dto.updated_at),
  };
}

export function toPage(dto: {
  items: TransactionDto[];
  total: number;
  page: number;
  page_size: number;
}): Page<Transaction> {
  return { items: dto.items.map(toTransaction), total: dto.total, page: dto.page, pageSize: dto.page_size };
}

export function toQuery(f: TransactionFilters): TransactionQueryDto {
  return {
    page: f.page,
    page_size: f.pageSize,
    ...(f.status ? { status: f.status } : {}),
    ...(f.type ? { type: f.type } : {}),
    ...(f.search ? { search: f.search } : {}),
  };
}

export function toTransferRequest(d: TransferDraft): TransferRequestDto {
  return {
    account_id: d.accountId,
    beneficiary_id: d.beneficiaryId,
    amount: moneyToDecimal(d.amount),
    currency: d.amount.currency,
    description: d.description,
  };
}

export function toPaymentRequest(d: PaymentDraft): PaymentRequestDto {
  return {
    account_id: d.accountId,
    merchant: d.merchant,
    reference: d.reference,
    amount: moneyToDecimal(d.amount),
    currency: d.amount.currency,
  };
}
