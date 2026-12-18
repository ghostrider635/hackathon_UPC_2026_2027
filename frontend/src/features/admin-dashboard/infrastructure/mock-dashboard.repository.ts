import { parseDto } from '@/core/infrastructure/validate';
import { mockApi } from '@/mocks';
import type { AIHealth, DashboardCharts, DashboardStats } from '../domain/entities/dashboard';
import type { DashboardRepository } from '../domain/repositories/dashboard.repository';
import { AIHealthDtoSchema, ChartsDtoSchema, StatsDtoSchema } from './dto/dashboard.dto';
import { toAIHealth, toCharts, toStats } from './mappers/dashboard.mapper';

export class MockDashboardRepository implements DashboardRepository {
  async stats(): Promise<DashboardStats> {
    const data: unknown = await mockApi.admin.stats();
    return toStats(parseDto(StatsDtoSchema, data, 'mock stats'));
  }
  async charts(days: number): Promise<DashboardCharts> {
    const data: unknown = await mockApi.admin.charts(days);
    return toCharts(parseDto(ChartsDtoSchema, data, 'mock charts'));
  }
  async aiHealth(): Promise<AIHealth> {
    const data: unknown = await mockApi.admin.aiHealth();
    return toAIHealth(parseDto(AIHealthDtoSchema, data, 'mock ai health'));
  }
}
