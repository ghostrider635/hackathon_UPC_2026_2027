import type { Beneficiary, NewBeneficiary } from '../entities/beneficiary';

export interface BeneficiaryRepository {
  list(): Promise<Beneficiary[]>;
  add(data: NewBeneficiary): Promise<Beneficiary>;
}
