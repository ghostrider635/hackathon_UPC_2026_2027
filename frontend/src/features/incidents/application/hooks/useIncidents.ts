import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useInject } from '@/core/application/di';
import type { IncidentStatus } from '@/core/domain';
import type { Incident } from '../../domain/entities/incident';
import { IncidentRepositoryToken } from '../tokens';
import { getIncidentWithTimeline, resolveIncident } from '../use-cases/incident.use-cases';

const LIVE_MS = 5000;

export const incidentKeys = {
  all: ['incidents'] as const,
  list: (s?: IncidentStatus) => ['incidents', 'list', s ?? 'all'] as const,
  detail: (id: string) => ['incidents', 'detail', id] as const,
  actions: (limit: number) => ['incidents', 'actions', limit] as const,
  feed: (limit: number) => ['incidents', 'feed', limit] as const,
};

export function useIncidents(status?: IncidentStatus) {
  const repo = useInject(IncidentRepositoryToken);
  return useQuery({
    queryKey: incidentKeys.list(status),
    queryFn: () => repo.list(status),
    refetchInterval: LIVE_MS,
  });
}

export function useIncident(id: string) {
  const repo = useInject(IncidentRepositoryToken);
  return useQuery({
    queryKey: incidentKeys.detail(id),
    queryFn: () => getIncidentWithTimeline(repo, id),
    refetchInterval: LIVE_MS,
  });
}

export function useAgentActions(limit = 50) {
  const repo = useInject(IncidentRepositoryToken);
  return useQuery({
    queryKey: incidentKeys.actions(limit),
    queryFn: () => repo.actions(limit),
    refetchInterval: LIVE_MS,
  });
}

/** Flux quasi temps réel des décisions des agents (polling 5 s). */
export function useDecisionFeed(limit = 20) {
  const repo = useInject(IncidentRepositoryToken);
  return useQuery({
    queryKey: incidentKeys.feed(limit),
    queryFn: () => repo.feed(limit),
    refetchInterval: LIVE_MS,
  });
}

export function useResolveIncident() {
  const repo = useInject(IncidentRepositoryToken);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (i: Incident) => resolveIncident(repo, i),
    onSettled: () => qc.invalidateQueries({ queryKey: incidentKeys.all }),
  });
}
