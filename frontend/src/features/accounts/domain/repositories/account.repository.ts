import type { Account } from '../entities/account';

export interface AccountRepository {
  listMine(): Promise<Account[]>;
}
