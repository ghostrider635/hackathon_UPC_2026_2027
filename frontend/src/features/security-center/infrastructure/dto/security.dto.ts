import { z } from 'zod';
import { zDisplayText } from '@/core/application/validation';
import {
  SESSION_STATUSES,
  TRANSACTION_STATUSES,
  TRANSACTION_TYPES,
  VERIFICATION_STATUSES,
} from '@/core/domain';

export const NotificationDtoSchema = z.object({
  id: z.string(),
  title: zDisplayText(),
  message: zDisplayText(),
  type: z.enum(['INFO', 'SECURITY', 'TRANSACTION', 'VERIFICATION', 'ADMIN', 'ESCALATION']).catch('INFO'),
  is_read: z.boolean(),
  created_at: z.string(),
});
export const NotificationListDtoSchema = z.array(NotificationDtoSchema);
export type NotificationDto = z.infer<typeof NotificationDtoSchema>;

export const SessionDtoSchema = z.object({
  id: z.string(),
  ip_address: z.string().nullish(),
  device_id: z.string().nullish(),
  device_label: zDisplayText().nullish(),
  country: zDisplayText().nullish(),
  status: z.enum(SESSION_STATUSES),
  created_at: z.string(),
  expires_at: z.string(),
  revoked_at: z.string().nullish(),
  current: z.boolean().default(false),
});
export const SessionListDtoSchema = z.array(SessionDtoSchema);
export type SessionDto = z.infer<typeof SessionDtoSchema>;

export const VerificationDtoSchema = z.object({
  id: z.string(),
  transaction_id: z.string(),
  incident_id: z.string().nullish(),
  status: z.enum(VERIFICATION_STATUSES),
  expires_at: z.string(),
  responded_at: z.string().nullish(),
  created_at: z.string(),
  transaction: z
    .object({
      id: z.string(),
      amount: z.union([z.string(), z.number()]),
      currency: z.enum(['USD', 'CDF']),
      counterparty: zDisplayText().nullish(),
      transaction_type: z.enum(TRANSACTION_TYPES),
      status: z.enum(TRANSACTION_STATUSES),
      ai_reason: zDisplayText().nullish(),
      created_at: z.string(),
    })
    .nullish(),
});
export const VerificationListDtoSchema = z.array(VerificationDtoSchema);
export type VerificationDto = z.infer<typeof VerificationDtoSchema>;

export const SystemStatusDtoSchema = z.object({
  bank: z.string(),
  ai_engine: z.object({
    available: z.boolean().nullable(),
    latency_ms: z.number().nullish(),
    last_checked: z.string().nullish(),
  }),
});
export type SystemStatusDto = z.infer<typeof SystemStatusDtoSchema>;

/** GET /api/client/security/sim-status (voir docs/API_CONTRACT_FRONTEND.md). */
export const SimStatusDtoSchema = z.object({
  phone_masked: zDisplayText().nullish(),
  sim_changed_at: z.string().datetime({ offset: true }).nullish(),
  protection_until: z.string().datetime({ offset: true }).nullish(),
});
export type SimStatusDto = z.infer<typeof SimStatusDtoSchema>;

export interface VerificationResponseRequestDto {
  response: 'CONFIRMED' | 'DENIED';
  password: string;
}
