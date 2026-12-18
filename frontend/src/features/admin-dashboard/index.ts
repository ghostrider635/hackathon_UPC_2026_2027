export type { DashboardStats, DashboardCharts, AIHealth } from './domain/entities/dashboard';
export type { DashboardRepository } from './domain/repositories/dashboard.repository';
export { protectionRate, actionSuccessRate, healthLevel, attackLabel } from './domain/rules/dashboard-rules';
export { DashboardRepositoryToken } from './application/tokens';
export { useAIHealth } from './application/hooks/useDashboard';
export { HttpDashboardRepository } from './infrastructure/http-dashboard.repository';
export { MockDashboardRepository } from './infrastructure/mock-dashboard.repository';
export { AdminDashboardPage } from './presentation/pages/AdminDashboardPage';
export { AIHealthCard } from './presentation/components/AIHealthCard';
