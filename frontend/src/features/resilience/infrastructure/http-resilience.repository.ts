import { http } from '@/core/infrastructure/http-client';
import { parseDto } from '@/core/infrastructure/validate';
import type { ScenarioId } from '@/features/demo-panel';
import type { ExerciseReport } from '../domain/entities/exercise';
import type { ResilienceRepository } from '../domain/repositories/resilience.repository';
import { ExerciseReportDtoSchema } from './dto/resilience.dto';
import { toExerciseReport } from './mappers/resilience.mapper';

export class HttpResilienceRepository implements ResilienceRepository {
  async runExercise(id: ScenarioId): Promise<ExerciseReport> {
    const { data } = await http().post<unknown>(`/api/demo/exercises/${id}/run`);
    return toExerciseReport(
      parseDto(ExerciseReportDtoSchema, data, 'POST /api/demo/exercises/{id}/run'),
    );
  }
}
