import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';
import { useInject } from '@/core/application/di';
import type { Account } from '../../domain/entities/account';
import { AccountRepositoryToken } from '../tokens';

export const accountKeys = { mine: ['accounts', 'mine'] as const };

export async function getMyAccounts(repo: { listMine(): Promise<Account[]> }): Promise<Account[]> {
  const accounts = await repo.listMine();
  // USD d'abord, puis par solde décroissant.
  return [...accounts].sort((a, b) =>
    a.balance.currency === b.balance.currency
      ? b.balance.minor - a.balance.minor
      : a.balance.currency === 'USD'
        ? -1
        : 1,
  );
}

export function useMyAccounts() {
  const repo = useInject(AccountRepositoryToken);
  return useQuery({ queryKey: accountKeys.mine, queryFn: () => getMyAccounts(repo), refetchInterval: 5000 });
}

interface BalanceVisibility {
  hidden: boolean;
  toggle: () => void;
}

/** Préférence d'affichage : solde masqué (utile en public). */
export const useBalanceVisibility = create<BalanceVisibility>((set) => ({
  hidden: false,
  toggle: () => set((s) => ({ hidden: !s.hidden })),
}));
