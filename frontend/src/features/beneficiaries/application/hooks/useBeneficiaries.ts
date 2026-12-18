import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useInject } from '@/core/application/di';
import type { NewBeneficiary } from '../../domain/entities/beneficiary';
import { BeneficiaryRepositoryToken } from '../tokens';
import { addBeneficiary, listBeneficiaries } from '../use-cases/beneficiary.use-cases';

export const beneficiaryKeys = { all: ['beneficiaries'] as const };

export function useBeneficiaries() {
  const repo = useInject(BeneficiaryRepositoryToken);
  return useQuery({
    queryKey: beneficiaryKeys.all,
    queryFn: () => listBeneficiaries(repo),
    refetchInterval: 15000,
  });
}

export function useAddBeneficiary() {
  const repo = useInject(BeneficiaryRepositoryToken);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: NewBeneficiary) => addBeneficiary(repo, d),
    onSuccess: () => qc.invalidateQueries({ queryKey: beneficiaryKeys.all }),
  });
}
