import { http } from '@/core/infrastructure/http-client';
import { parseDto } from '@/core/infrastructure/validate';
import type { ScenarioId, ScenarioResult } from '../domain/entities/scenario';
import type { DemoRepository } from '../domain/repositories/demo.repository';
import { AiAvailabilityDtoSchema, ScenarioRunDtoSchema } from './dto/demo.dto';
import { toScenarioResult } from './mappers/demo.mapper';

export class HttpDemoRepository implements DemoRepository {
  async run(id: ScenarioId): Promise<ScenarioResult> {
    const { data } = await http().post<unknown>(`/api/demo/scenarios/${id}/run`);
    return toScenarioResult(parseDto(ScenarioRunDtoSchema, data, 'POST /api/demo/scenarios/{id}/run'));
  }
  async setAiAvailability(available: boolean): Promise<boolean> {
    const { data } = await http().post<unknown>('/api/demo/ai-availability', { available });
    return parseDto(AiAvailabilityDtoSchema, data, 'POST /api/demo/ai-availability').ai_available;
  }
  async reset(): Promise<void> {
    await http().post('/api/demo/reset');
  }
}
