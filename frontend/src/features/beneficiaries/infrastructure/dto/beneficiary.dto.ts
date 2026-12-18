import { z } from 'zod';
import { zDisplayText } from '@/core/application/validation';

export const BeneficiaryDtoSchema = z.object({
  id: z.string(),
  alias: zDisplayText(),
  account_number: z.string(),
  holder_name: zDisplayText(),
  currency: z.enum(['USD', 'CDF']),
  status: z.enum(['ACTIVE', 'INACTIVE']),
  created_at: z.string(),
});
export const BeneficiaryListDtoSchema = z.array(BeneficiaryDtoSchema);
export type BeneficiaryDto = z.infer<typeof BeneficiaryDtoSchema>;

export interface CreateBeneficiaryRequestDto {
  account_number: string;
  alias: string;
}
