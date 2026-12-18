import { z } from 'zod';
import { zLine } from '@/core/application/validation';
import { sanitizeLine } from '@/core/domain';
import { ACCOUNT_NUMBER_PATTERN } from '../../domain/rules/beneficiary-rules';

export const beneficiarySchema = z.object({
  alias: zLine({ min: 2, max: 100, required: 'Nom trop court', pattern: /^[\p{L}\p{M}0-9'’ ().-]+$/u }),
  // Espaces retirés et majuscules : « rs-cd 1002-523662-usd » devient « RS-CD-1002-523662-USD ».
  accountNumber: z
    .string()
    .transform((v) => sanitizeLine(v).replace(/\s/g, '').toUpperCase())
    .pipe(z.string().regex(ACCOUNT_NUMBER_PATTERN, 'Format attendu : RS-CD-0000-000000-USD')),
});
export type BeneficiaryForm = z.infer<typeof beneficiarySchema>;
