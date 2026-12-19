import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useInject } from '@/core/application/di';
import type { ClientResponse, UserSession, VerificationRequest } from '../../domain/entities/security';
import { remainingSeconds } from '../../domain/rules/security-rules';
import { SecurityRepositoryToken } from '../tokens';
import { respondToVerification, revokeSession } from '../use-cases/security.use-cases';

export const securityKeys = {
  notifications: ['security', 'notifications'] as const,
  sessions: ['security', 'sessions'] as const,
  verifications: ['security', 'verifications'] as const,
  status: ['system', 'status'] as const,
  sim: ['security', 'sim'] as const,
};

export function useNotifications() {
  const repo = useInject(SecurityRepositoryToken);
  return useQuery({
    queryKey: securityKeys.notifications,
    queryFn: () => repo.notifications(),
    refetchInterval: 5000,
  });
}

export function useMarkRead() {
  const repo = useInject(SecurityRepositoryToken);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string | 'all') => (id === 'all' ? repo.markAllRead() : repo.markRead(id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: securityKeys.notifications }),
  });
}

export function useSessions() {
  const repo = useInject(SecurityRepositoryToken);
  return useQuery({
    queryKey: securityKeys.sessions,
    queryFn: () => repo.sessions(),
    refetchInterval: 10000,
  });
}

export function useRevokeSession() {
  const repo = useInject(SecurityRepositoryToken);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: UserSession) => revokeSession(repo, s),
    onSuccess: () => qc.invalidateQueries({ queryKey: securityKeys.sessions }),
  });
}

export function useVerifications() {
  const repo = useInject(SecurityRepositoryToken);
  return useQuery({
    queryKey: securityKeys.verifications,
    queryFn: () => repo.verifications(),
    refetchInterval: 5000,
  });
}

export function useRespondVerification() {
  const repo = useInject(SecurityRepositoryToken);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { request: VerificationRequest; response: ClientResponse; password: string }) =>
      respondToVerification(repo, v.request, v.response, v.password),
    onSettled: () => qc.invalidateQueries(),
  });
}

export function useSystemStatus() {
  const repo = useInject(SecurityRepositoryToken);
  return useQuery({
    queryKey: securityKeys.status,
    queryFn: () => repo.systemStatus(),
    refetchInterval: 10000,
    retry: false,
  });
}

/** Compte à rebours en secondes, rafraîchi chaque seconde. */
export function useCountdown(expiresAt: Date): number {
  const [left, setLeft] = useState(() => remainingSeconds(expiresAt));
  useEffect(() => {
    setLeft(remainingSeconds(expiresAt));
    const t = setInterval(() => setLeft(remainingSeconds(expiresAt)), 1000);
    return () => clearInterval(t);
  }, [expiresAt]);
  return left;
}

/** Interrogé régulièrement : l'alerte doit apparaître dès que l'opérateur signale l'échange. */
export function useSimStatus() {
  const repo = useInject(SecurityRepositoryToken);
  return useQuery({
    queryKey: securityKeys.sim,
    queryFn: () => repo.simStatus(),
    refetchInterval: 15000,
    retry: false,
  });
}
