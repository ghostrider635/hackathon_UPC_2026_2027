import type { Currency } from '@/core/domain';
import type { Beneficiary } from '../entities/beneficiary';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Un bénéficiaire ajouté depuis moins de 24 h est considéré comme nouveau (signal de fraude). */
export function isNewBeneficiary(b: Pick<Beneficiary, 'createdAt'>, now: Date = new Date()): boolean {
  return now.getTime() - b.createdAt.getTime() < DAY_MS;
}

export function eligibleBeneficiaries(list: readonly Beneficiary[], currency: Currency): Beneficiary[] {
  return list.filter((b) => b.status === 'ACTIVE' && b.currency === currency);
}

export const ACCOUNT_NUMBER_PATTERN = /^RS-CD-\d{4}-\d{6}-(USD|CDF)$/i;
