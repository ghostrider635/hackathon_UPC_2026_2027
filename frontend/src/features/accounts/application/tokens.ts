import { createToken } from '@/core/application/di';
import type { AccountRepository } from '../domain/repositories/account.repository';

export const AccountRepositoryToken = createToken<AccountRepository>('AccountRepository');
