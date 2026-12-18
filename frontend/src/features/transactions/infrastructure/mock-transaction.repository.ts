import type { Page } from '@/core/domain';
import { parseDto } from '@/core/infrastructure/validate';
import { mockApi } from '@/mocks';
import type {
  AdminDecision,
  PaymentDraft,
  Transaction,
  TransactionFilters,
  TransferDraft,
} from '../domain/entities/transaction';
import type {
  AdminTransactionRepository,
  TransactionRepository,
} from '../domain/repositories/transaction.repository';
import { TransactionDtoSchema, TransactionPageDtoSchema } from './dto/transaction.dto';
import {
  toPage,
  toPaymentRequest,
  toQuery,
  toTransaction,
  toTransferRequest,
} from './mappers/transaction.mapper';

export class MockTransactionRepository implements TransactionRepository {
  async list(filters: TransactionFilters): Promise<Page<Transaction>> {
    const data: unknown = await mockApi.client.transactions(toQuery(filters));
    return toPage(parseDto(TransactionPageDtoSchema, data, 'mock transactions'));
  }

  async createTransfer(draft: TransferDraft, idempotencyKey: string): Promise<Transaction> {
    const data: unknown = await mockApi.client.transfer(toTransferRequest(draft), idempotencyKey);
    return toTransaction(parseDto(TransactionDtoSchema, data, 'mock transfer'));
  }

  async createPayment(draft: PaymentDraft, idempotencyKey: string): Promise<Transaction> {
    const data: unknown = await mockApi.client.payment(toPaymentRequest(draft), idempotencyKey);
    return toTransaction(parseDto(TransactionDtoSchema, data, 'mock payment'));
  }
}

export class MockAdminTransactionRepository implements AdminTransactionRepository {
  async list(filters: TransactionFilters): Promise<Page<Transaction>> {
    const data: unknown = await mockApi.admin.transactions(toQuery(filters));
    return toPage(parseDto(TransactionPageDtoSchema, data, 'mock admin transactions'));
  }

  async intervene(id: string, decision: AdminDecision, reason: string): Promise<Transaction> {
    const data: unknown = await mockApi.admin.intervene(id, { decision, reason });
    return toTransaction(parseDto(TransactionDtoSchema, data, 'mock intervene'));
  }
}
