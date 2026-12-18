import { http } from '@/core/infrastructure/http-client';
import { parseDto } from '@/core/infrastructure/validate';
import type { AIHealth, DashboardCharts, DashboardStats } from '../domain/entities/dashboard';
import type { DashboardRepository } from '../domain/repositories/dashboard.repository';
import { AIHealthDtoSchema, ChartsDtoSchema, StatsDtoSchema } from './dto/dashboard.dto';
import { toAIHealth, toCharts, toStats } from './mappers/dashboard.mapper';

export class HttpDashboardRepository implements DashboardRepository {
  async stats(): Promise<DashboardStats> {
    const { data } = await http().get<unknown>('/api/admin/stats');
    return toStats(parseDto(StatsDtoSchema, data, 'GET /api/admin/stats'));
  }
  async charts(days: number): Promise<DashboardCharts> {
    const { data } = await http().get<unknown>('/api/admin/charts', { params: { days } });
    return toCharts(parseDto(ChartsDtoSchema, data, 'GET /api/admin/charts'));
  }
  async aiHealth(): Promise<AIHealth> {
    const { data } = await http().get<unknown>('/api/admin/ai-health');
    return toAIHealth(parseDto(AIHealthDtoSchema, data, 'GET /api/admin/ai-health'));
  }
}
