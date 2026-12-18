import type { Page } from '@/core/domain';
import { http } from '@/core/infrastructure/http-client';
import { parseDto } from '@/core/infrastructure/validate';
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
import {
  TransactionDtoSchema,
  TransactionPageDtoSchema,
  type InterventionRequestDto,
} from './dto/transaction.dto';
import {
  toPage,
  toPaymentRequest,
  toQuery,
  toTransaction,
  toTransferRequest,
} from './mappers/transaction.mapper';

export class HttpTransactionRepository implements TransactionRepository {
  async list(filters: TransactionFilters): Promise<Page<Transaction>> {
    const { data } = await http().get<unknown>('/api/client/transactions', { params: toQuery(filters) });
    return toPage(parseDto(TransactionPageDtoSchema, data, 'GET /api/client/transactions'));
  }

  async createTransfer(draft: TransferDraft, idempotencyKey: string): Promise<Transaction> {
    const { data } = await http().post<unknown>('/api/client/transfers', toTransferRequest(draft), {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
    return toTransaction(parseDto(TransactionDtoSchema, data, 'POST /api/client/transfers'));
  }

  async createPayment(draft: PaymentDraft, idempotencyKey: string): Promise<Transaction> {
    const { data } = await http().post<unknown>('/api/client/payments', toPaymentRequest(draft), {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
    return toTransaction(parseDto(TransactionDtoSchema, data, 'POST /api/client/payments'));
  }
}

export class HttpAdminTransactionRepository implements AdminTransactionRepository {
  async list(filters: TransactionFilters): Promise<Page<Transaction>> {
    const { data } = await http().get<unknown>('/api/admin/transactions', { params: toQuery(filters) });
    return toPage(parseDto(TransactionPageDtoSchema, data, 'GET /api/admin/transactions'));
  }

  async intervene(id: string, decision: AdminDecision, reason: string): Promise<Transaction> {
    const body: InterventionRequestDto = { decision, reason };
    const { data } = await http().post<unknown>(
      `/api/admin/transactions/${encodeURIComponent(id)}/intervene`,
      body,
    );
    return toTransaction(parseDto(TransactionDtoSchema, data, 'POST /api/admin/transactions/{id}/intervene'));
  }
}
