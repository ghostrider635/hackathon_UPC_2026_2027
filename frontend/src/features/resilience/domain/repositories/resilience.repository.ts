import type { ScenarioId } from '@/features/demo-panel';
import type { ExerciseReport } from '../entities/exercise';

export interface ResilienceRepository {
  /** Lance un exercice Red → Blue → Purple sur un scénario et renvoie le rapport réel. */
  runExercise(id: ScenarioId): Promise<ExerciseReport>;
}
