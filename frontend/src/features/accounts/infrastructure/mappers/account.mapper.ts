import { moneyFromDecimal } from '@/core/domain';
import type { Account } from '../../domain/entities/account';
import type { AccountDto } from '../dto/account.dto';

export function toAccount(dto: AccountDto): Account {
  return {
    id: dto.id,
    number: dto.account_number,
    label: dto.label ?? `Compte ${dto.currency}`,
    balance: moneyFromDecimal(dto.balance, dto.currency),
    status: dto.status,
    riskLevel: dto.risk_level,
    updatedAt: new Date(dto.updated_at),
  };
}
