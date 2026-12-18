import { createToken } from '@/core/application/di';
import type { BeneficiaryRepository } from '../domain/repositories/beneficiary.repository';

export const BeneficiaryRepositoryToken = createToken<BeneficiaryRepository>('BeneficiaryRepository');
