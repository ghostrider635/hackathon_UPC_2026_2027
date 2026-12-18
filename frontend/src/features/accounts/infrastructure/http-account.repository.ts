import { http } from '@/core/infrastructure/http-client';
import { parseDto } from '@/core/infrastructure/validate';
import type { Account } from '../domain/entities/account';
import type { AccountRepository } from '../domain/repositories/account.repository';
import { AccountListDtoSchema } from './dto/account.dto';
import { toAccount } from './mappers/account.mapper';

export class HttpAccountRepository implements AccountRepository {
  async listMine(): Promise<Account[]> {
    const { data } = await http().get<unknown>('/api/client/accounts');
    return parseDto(AccountListDtoSchema, data, 'GET /api/client/accounts').map(toAccount);
  }
}
