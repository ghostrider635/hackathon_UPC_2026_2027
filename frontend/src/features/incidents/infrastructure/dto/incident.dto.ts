import { z } from 'zod';
import { zDisplayText } from '@/core/application/validation';
import {
  ACTION_STATUSES,
  INCIDENT_STATUSES,
  RISK_LEVELS,
  TRANSACTION_STATUSES,
  VERIFICATION_STATUSES,
} from '@/core/domain';
import { AGENT_DECISIONS } from '../../domain/entities/incident';

export const IncidentDtoSchema = z.object({
  id: z.string(),
  user_id: z.string().nullish(),
  transaction_id: z.string().nullish(),
  session_id: z.string().nullish(),
  incident_type: z.string(),
  severity: z.enum(RISK_LEVELS),
  status: z.enum(INCIDENT_STATUSES),
  ai_reason: zDisplayText().nullish(),
  created_at: z.string(),
  resolved_at: z.string().nullish(),
  user_name: zDisplayText().nullish(),
  actions_count: z.number().int().nonnegative().default(0),
});
export type IncidentDto = z.infer<typeof IncidentDtoSchema>;
export const IncidentListDtoSchema = z.array(IncidentDtoSchema);

export const ActionDtoSchema = z.object({
  id: z.string(),
  incident_id: z.string(),
  agent_name: z.string(),
  action_type: z.string(),
  target_type: z.string(),
  target_id: z.string(),
  reason: zDisplayText().nullish(),
  status: z.enum(ACTION_STATUSES),
  verified: z.boolean(),
  message: zDisplayText().nullish(),
  error_code: z.string().nullish(),
  created_at: z.string(),
  verified_at: z.string().nullish(),
});
export type ActionDto = z.infer<typeof ActionDtoSchema>;
export const ActionListDtoSchema = z.array(ActionDtoSchema);

export const DecisionDtoSchema = z.object({
  id: z.string(),
  created_at: z.string(),
  agent: z.string(),
  incident_id: z.string().nullish(),
  subject_type: z.enum(['TRANSACTION', 'SECURITY_EVENT', 'ACTION_RESULT', 'CLIENT_RESPONSE']),
  subject_id: z.string(),
  decision: z.enum(AGENT_DECISIONS).catch('MONITOR'),
  threat_type: z.string().nullish(),
  risk_level: z.enum(RISK_LEVELS),
  reason: zDisplayText(),
  recommended_actions: z.array(z.string()).default([]),
  results: z
    .array(
      z.object({
        action_id: z.string(),
        action_type: z.string(),
        status: z.enum(ACTION_STATUSES),
        verified: z.boolean(),
      }),
    )
    .default([]),
});
export type DecisionDto = z.infer<typeof DecisionDtoSchema>;
export const DecisionListDtoSchema = z.array(DecisionDtoSchema);

export const EventDtoSchema = z.object({
  id: z.string(),
  event_type: z.string(),
  ip_address: z.string().nullish(),
  country: zDisplayText().nullish(),
  details: z.union([zDisplayText(), z.record(z.unknown())]).nullish(),
  severity: z.enum(RISK_LEVELS),
  created_at: z.string(),
});
export type EventDto = z.infer<typeof EventDtoSchema>;

export const IncidentDetailDtoSchema = z.object({
  incident: IncidentDtoSchema,
  events: z.array(EventDtoSchema),
  decisions: z.array(DecisionDtoSchema),
  actions: z.array(ActionDtoSchema),
  verifications: z.array(
    z.object({
      id: z.string(),
      status: z.enum(VERIFICATION_STATUSES),
      created_at: z.string(),
      responded_at: z.string().nullish(),
    }),
  ),
  transaction: z
    .object({
      id: z.string(),
      amount: z.union([z.string(), z.number()]),
      currency: z.enum(['USD', 'CDF']),
      status: z.enum(TRANSACTION_STATUSES),
      counterparty: zDisplayText().nullish(),
      holder_name: zDisplayText().nullish(),
    })
    .nullish(),
});
export type IncidentDetailDto = z.infer<typeof IncidentDetailDtoSchema>;
