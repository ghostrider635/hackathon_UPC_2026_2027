import type { ScenarioResult } from '../../domain/entities/scenario';
import type { ScenarioRunDto } from '../dto/demo.dto';

export const toScenarioResult = (d: ScenarioRunDto): ScenarioResult => ({
  scenarioId: d.scenario_id,
  steps: d.steps,
  incidentId: d.incident_id ?? null,
  transactionId: d.transaction_id ?? null,
});
