import { z } from 'zod';
import { SCENARIO_IDS } from '../../domain/entities/scenario';

export const ScenarioRunDtoSchema = z.object({
  scenario_id: z.enum(SCENARIO_IDS),
  steps: z.array(z.object({ label: z.string(), status: z.enum(['done', 'info', 'warning']) })),
  incident_id: z.string().nullish(),
  transaction_id: z.string().nullish(),
});
export type ScenarioRunDto = z.infer<typeof ScenarioRunDtoSchema>;

export const AiAvailabilityDtoSchema = z.object({ ai_available: z.boolean() });
