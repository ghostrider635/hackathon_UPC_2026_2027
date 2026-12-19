import { z } from 'zod';
import { SCENARIO_IDS } from '@/features/demo-panel';

const StepSchema = z.object({
  label: z.string(),
  status: z.enum(['done', 'info', 'warning']),
});

const EventSchema = z.object({
  id: z.string(),
  event_type: z.string(),
  ip_address: z.string().nullish(),
  severity: z.string(),
  created_at: z.string(),
});

export const ExerciseReportDtoSchema = z.object({
  scenario_id: z.enum(SCENARIO_IDS),
  started_at: z.string(),
  red_teamer: z.object({
    steps: z.array(StepSchema),
    transaction_id: z.string().nullish(),
    refused_by_local_control: z.boolean(),
  }),
  blue_teamer: z.object({
    steps: z.array(StepSchema),
    events: z.array(EventSchema),
    decisions: z.array(z.string()),
    actions_count: z.number(),
    actions_verified: z.number(),
    incidents: z.array(z.string()),
    recommendations: z.array(z.string()),
  }),
  purple_teamer: z.object({
    steps: z.array(StepSchema),
    legitimate_transaction_id: z.string().nullish(),
    legitimate_status: z.string(),
  }),
  metrics: z.object({
    resilience_score: z.number(),
    components: z.record(z.boolean()),
    mttd_seconds: z.number().nullish(),
    mttr_seconds: z.number().nullish(),
    attack_status: z.string().nullish(),
    unauthorized_debit: z.boolean(),
  }),
  host: z.object({
    available: z.boolean(),
    ram_used_percent: z.number().nullish(),
    ram_available_mb: z.number().nullish(),
    cpu_percent: z.number().nullish(),
  }),
});
export type ExerciseReportDto = z.infer<typeof ExerciseReportDtoSchema>;
