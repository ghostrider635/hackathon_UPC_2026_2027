import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useInject } from '@/core/application/di';
import type { ScenarioId } from '../../domain/entities/scenario';
import { DemoRepositoryToken } from '../tokens';

/** Chaque scénario invalide tout le cache : l'interface se met à jour en direct. */
export function useRunScenario() {
  const repo = useInject(DemoRepositoryToken);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: ScenarioId) => repo.run(id),
    onSettled: () => qc.invalidateQueries(),
  });
}

export function useAiAvailability() {
  const repo = useInject(DemoRepositoryToken);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (available: boolean) => repo.setAiAvailability(available),
    onSettled: () => qc.invalidateQueries(),
  });
}

export function useResetDemo() {
  const repo = useInject(DemoRepositoryToken);
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => repo.reset(), onSettled: () => qc.clear() });
}
