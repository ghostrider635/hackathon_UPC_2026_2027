import type { AccountStatus, Money, RiskLevel } from '@/core/domain';

export interface Account {
  readonly id: string;
  readonly number: string;
  readonly label: string;
  readonly balance: Money;
  readonly status: AccountStatus;
  readonly riskLevel: RiskLevel;
  readonly updatedAt: Date;
}
