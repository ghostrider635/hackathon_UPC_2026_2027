import { parseDto } from '@/core/infrastructure/validate';
import { mockApi } from '@/mocks';
import type { ScenarioId, ScenarioResult } from '../domain/entities/scenario';
import type { DemoRepository } from '../domain/repositories/demo.repository';
import { AiAvailabilityDtoSchema, ScenarioRunDtoSchema } from './dto/demo.dto';
import { toScenarioResult } from './mappers/demo.mapper';

export class MockDemoRepository implements DemoRepository {
  async run(id: ScenarioId): Promise<ScenarioResult> {
    const data: unknown = await mockApi.demo.run(id);
    return toScenarioResult(parseDto(ScenarioRunDtoSchema, data, 'mock scenario'));
  }
  async setAiAvailability(available: boolean): Promise<boolean> {
    const data: unknown = await mockApi.demo.setAiAvailability(available);
    return parseDto(AiAvailabilityDtoSchema, data, 'mock ai availability').ai_available;
  }
  async reset(): Promise<void> {
    await mockApi.demo.reset();
  }
}
