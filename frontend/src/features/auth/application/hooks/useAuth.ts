import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { useInject } from '@/core/application/di';
import type { Credentials, Registration } from '../../domain/entities/user';
import { useSessionStore } from '../session.store';
import { AuthRepositoryToken } from '../tokens';
import {
  loginUseCase,
  logoutUseCase,
  registerUseCase,
  restoreSessionUseCase,
} from '../use-cases/auth.use-cases';

export function useLogin() {
  const repo = useInject(AuthRepositoryToken);
  const signIn = useSessionStore((s) => s.signIn);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (c: Credentials) => loginUseCase(repo, c),
    onSuccess: (session) => {
      queryClient.clear();
      signIn(session.user);
    },
  });
}

export function useRegister() {
  const repo = useInject(AuthRepositoryToken);
  return useMutation({ mutationFn: (d: Registration) => registerUseCase(repo, d) });
}

export function useLogout() {
  const repo = useInject(AuthRepositoryToken);
  const signOut = useSessionStore((s) => s.signOut);
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await logoutUseCase(repo);
    queryClient.clear();
    signOut('LOGOUT');
  }, [repo, signOut, queryClient]);
}

/** Au démarrage : restaure l'utilisateur à partir du jeton stocké. */
export function useSessionBootstrap(): void {
  const repo = useInject(AuthRepositoryToken);
  const status = useSessionStore((s) => s.status);
  const signIn = useSessionStore((s) => s.signIn);
  const markAnonymous = useSessionStore((s) => s.markAnonymous);
  useEffect(() => {
    if (status !== 'unknown') return;
    let active = true;
    void restoreSessionUseCase(repo).then((user) => {
      if (!active) return;
      if (user) signIn(user);
      else markAnonymous();
    });
    return () => {
      active = false;
    };
  }, [repo, status, signIn, markAnonymous]);
}

export function useCurrentUser() {
  return useSessionStore((s) => s.user);
}
