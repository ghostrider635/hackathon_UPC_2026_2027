import { createToken } from '@/core/application/di';
import type {
  AdminTransactionRepository,
  TransactionRepository,
} from '../domain/repositories/transaction.repository';

export const TransactionRepositoryToken = createToken<TransactionRepository>('TransactionRepository');
export const AdminTransactionRepositoryToken = createToken<AdminTransactionRepository>(
  'AdminTransactionRepository',
);
