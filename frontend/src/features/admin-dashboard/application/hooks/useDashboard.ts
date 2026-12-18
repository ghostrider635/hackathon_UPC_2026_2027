import { useQuery } from '@tanstack/react-query';
import { useInject } from '@/core/application/di';
import { DashboardRepositoryToken } from '../tokens';

export const dashboardKeys = {
  stats: ['admin', 'stats'] as const,
  charts: (days: number) => ['admin', 'charts', days] as const,
  health: ['admin', 'ai-health'] as const,
};

export function useDashboardStats() {
  const repo = useInject(DashboardRepositoryToken);
  return useQuery({ queryKey: dashboardKeys.stats, queryFn: () => repo.stats(), refetchInterval: 5000 });
}

export function useDashboardCharts(days = 7) {
  const repo = useInject(DashboardRepositoryToken);
  return useQuery({
    queryKey: dashboardKeys.charts(days),
    queryFn: () => repo.charts(days),
    refetchInterval: 15000,
  });
}

/** Disponibilité du moteur IA (GET /health relayé par le backend), sondée toutes les 5 s. */
export function useAIHealth() {
  const repo = useInject(DashboardRepositoryToken);
  return useQuery({
    queryKey: dashboardKeys.health,
    queryFn: () => repo.aiHealth(),
    refetchInterval: 5000,
    retry: false,
  });
}
