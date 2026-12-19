import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useInject } from '@/core/application/di';
import type { ScenarioId } from '@/features/demo-panel';
import { ResilienceRepositoryToken } from '../tokens';

/**
 * Lance un exercice Red → Blue → Purple. Comme il exécute de vrais flux (attaque + virement
 * légitime), on invalide tout le cache pour que le reste de l'interface se mette à jour.
 */
export function useRunExercise() {
  const repo = useInject(ResilienceRepositoryToken);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: ScenarioId) => repo.runExercise(id),
    onSettled: () => qc.invalidateQueries(),
  });
}
