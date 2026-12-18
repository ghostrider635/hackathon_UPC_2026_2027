import type { AIHealth, DashboardCharts, DashboardStats } from '../entities/dashboard';

export interface DashboardRepository {
  stats(): Promise<DashboardStats>;
  charts(days: number): Promise<DashboardCharts>;
  aiHealth(): Promise<AIHealth>;
}
