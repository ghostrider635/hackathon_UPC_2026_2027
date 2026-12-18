import { z } from 'zod';
import { RISK_LEVELS } from '@/core/domain';

const n = z.number().int().nonnegative();
const decimal = z.union([z.string(), z.number()]);

export const StatsDtoSchema = z.object({
  clients: n,
  transactions_total: n,
  transactions_authorized: n,
  transactions_suspended: n,
  transactions_rejected: n,
  transactions_pending_analysis: n,
  fraud_confirmed: n,
  protected_funds_usd: decimal,
  attacks_detected: n,
  sessions_revoked: n,
  accounts_restricted: n,
  incidents_open: n,
  incidents_total: n,
  ai_decisions: n,
  actions_success: n,
  actions_failed: n,
  verifications_confirmed: n,
  verifications_denied: n,
  verifications_pending: n,
});
export type StatsDto = z.infer<typeof StatsDtoSchema>;

export const ChartsDtoSchema = z.object({
  transactions_by_day: z.array(
    z.object({ date: z.string(), executed: n, suspended: n, rejected: n, pending: n }),
  ),
  risk_distribution: z.array(z.object({ risk_level: z.enum(RISK_LEVELS), count: n })),
  attacks_by_type: z.array(z.object({ type: z.string(), count: n })),
  protected_funds: z.array(z.object({ date: z.string(), amount_usd: decimal })),
});
export type ChartsDto = z.infer<typeof ChartsDtoSchema>;

export const AIHealthDtoSchema = z.object({
  available: z.boolean().nullable(),
  latency_ms: z.number().nullish(),
  last_checked: z.string().nullish(),
  last_error: z.string().nullish(),
  url: z.string().nullish(),
});
export type AIHealthDto = z.infer<typeof AIHealthDtoSchema>;
