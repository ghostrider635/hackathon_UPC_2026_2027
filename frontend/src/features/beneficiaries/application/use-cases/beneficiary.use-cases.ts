import { AppError } from '@/core/domain';
import type { Beneficiary, NewBeneficiary } from '../../domain/entities/beneficiary';
import type { BeneficiaryRepository } from '../../domain/repositories/beneficiary.repository';
import { ACCOUNT_NUMBER_PATTERN } from '../../domain/rules/beneficiary-rules';

export async function listBeneficiaries(repo: BeneficiaryRepository): Promise<Beneficiary[]> {
  const list = await repo.list();
  return [...list].sort((a, b) => a.alias.localeCompare(b.alias, 'fr'));
}

export async function addBeneficiary(
  repo: BeneficiaryRepository,
  data: NewBeneficiary,
): Promise<Beneficiary> {
  const accountNumber = data.accountNumber.trim().toUpperCase();
  if (!ACCOUNT_NUMBER_PATTERN.test(accountNumber))
    throw new AppError('VALIDATION', 'Numéro de compte RawSecure invalide.');
  return repo.add({ accountNumber, alias: data.alias.trim() });
}
