import type { ScenarioId, ScenarioResult } from '../entities/scenario';

export interface DemoRepository {
  run(id: ScenarioId): Promise<ScenarioResult>;
  setAiAvailability(available: boolean): Promise<boolean>;
  reset(): Promise<void>;
}
