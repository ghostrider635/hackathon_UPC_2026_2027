export type { Beneficiary, NewBeneficiary } from './domain/entities/beneficiary';
export type { BeneficiaryRepository } from './domain/repositories/beneficiary.repository';
export { isNewBeneficiary, eligibleBeneficiaries } from './domain/rules/beneficiary-rules';
export { BeneficiaryRepositoryToken } from './application/tokens';
export { useBeneficiaries, beneficiaryKeys } from './application/hooks/useBeneficiaries';
export { HttpBeneficiaryRepository } from './infrastructure/http-beneficiary.repository';
export { MockBeneficiaryRepository } from './infrastructure/mock-beneficiary.repository';
export { BeneficiariesPage } from './presentation/pages/BeneficiariesPage';
