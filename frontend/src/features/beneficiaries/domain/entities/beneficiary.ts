import type { Currency } from '@/core/domain';

export interface Beneficiary {
  readonly id: string;
  readonly alias: string;
  readonly accountNumber: string;
  readonly holderName: string;
  readonly currency: Currency;
  readonly status: 'ACTIVE' | 'INACTIVE';
  readonly createdAt: Date;
}

export interface NewBeneficiary {
  readonly accountNumber: string;
  readonly alias: string;
}
