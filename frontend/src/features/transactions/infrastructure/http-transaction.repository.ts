import { AppError } from '@/core/domain';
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

// Only an opaque operation key is persisted; financial details stay on the server.
const PENDING_KEY = 'rawsecure.pending-operation';
async function submitOperation(path: string, body: unknown, proposedKey: string): Promise<Transaction> {
  const existing = localStorage.getItem(PENDING_KEY);
  const key = existing ?? proposedKey;
  if (existing) {
    const { data } = await http().get<unknown>('/api/client/transactions/recover', {
      headers: { 'Idempotency-Key': key },
    });
    if (data) {
      const tx = toTransaction(parseDto(TransactionDtoSchema, data, 'recover'));
      localStorage.removeItem(PENDING_KEY);
      return tx;
    }
    // An absent row is not proof that the original HTTP request cannot still arrive.
    throw new AppError('TIMEOUT', 'Transaction en cours de vérification');
  }
  localStorage.setItem(PENDING_KEY, key);
  try {
    const { data } = await http().post<unknown>(path, body, { headers: { 'Idempotency-Key': key } });
    const tx = toTransaction(parseDto(TransactionDtoSchema, data, path));
    localStorage.removeItem(PENDING_KEY);
    return tx;
  } catch (error) {
    if (error instanceof AppError && ['VALIDATION', 'BUSINESS', 'FORBIDDEN', 'NOT_FOUND', 'RATE_LIMITED'].includes(error.kind)) {
      localStorage.removeItem(PENDING_KEY);
      throw error;
    }
    try {
      const { data } = await http().get<unknown>('/api/client/transactions/recover', { headers: { 'Idempotency-Key': key } });
      if (data) {
        const tx = toTransaction(parseDto(TransactionDtoSchema, data, 'recover'));
        localStorage.removeItem(PENDING_KEY);
        return tx;
      }
    } catch { /* Keep the opaque key until the bank can reconcile. */ }
    throw new AppError('TIMEOUT', 'Transaction en cours de vérification');
  }
}

export class HttpTransactionRepository implements TransactionRepository {
  async list(filters: TransactionFilters): Promise<Page<Transaction>> {
    const { data } = await http().get<unknown>('/api/client/transactions', { params: toQuery(filters) });
    return toPage(parseDto(TransactionPageDtoSchema, data, 'GET /api/client/transactions'));
  }

  async createTransfer(draft: TransferDraft, idempotencyKey: string): Promise<Transaction> {
    return submitOperation('/api/client/transfers', toTransferRequest(draft), idempotencyKey);
  }
  async createPayment(draft: PaymentDraft, idempotencyKey: string): Promise<Transaction> {
    return submitOperation('/api/client/payments', toPaymentRequest(draft), idempotencyKey);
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
