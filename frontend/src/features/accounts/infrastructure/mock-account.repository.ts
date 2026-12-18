import { parseDto } from '@/core/infrastructure/validate';
import { mockApi } from '@/mocks';
import type { Account } from '../domain/entities/account';
import type { AccountRepository } from '../domain/repositories/account.repository';
import { AccountListDtoSchema } from './dto/account.dto';
import { toAccount } from './mappers/account.mapper';

export class MockAccountRepository implements AccountRepository {
  async listMine(): Promise<Account[]> {
    const data: unknown = await mockApi.client.accounts();
    return parseDto(AccountListDtoSchema, data, 'mock accounts').map(toAccount);
  }
}
