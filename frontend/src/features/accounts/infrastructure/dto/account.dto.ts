import { z } from 'zod';
import { zDisplayText } from '@/core/application/validation';

export const AccountDtoSchema = z.object({
  id: z.string(),
  account_number: z.string(),
  label: zDisplayText().nullish(),
  balance: z.union([z.string(), z.number()]),
  currency: z.enum(['USD', 'CDF']),
  status: z.enum(['ACTIVE', 'RESTRICTED', 'BLOCKED']),
  risk_level: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  updated_at: z.string(),
});
export const AccountListDtoSchema = z.array(AccountDtoSchema);
export type AccountDto = z.infer<typeof AccountDtoSchema>;
