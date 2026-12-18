import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { DependencyProvider, type Container } from '@/core/application/di';
import { isAppError } from '@/core/domain';
import { authEvents } from '@/core/infrastructure/auth-events';
import { logger } from '@/core/infrastructure/logger';
import { ErrorBoundary, Toaster, setErrorReporter, toast } from '@/core/presentation';
import { useSessionStore } from '@/features/auth';

setErrorReporter((name, componentStack) => logger.error('Erreur d’affichage', { name, componentStack }));

function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 2000,
        refetchOnWindowFocus: true,
        retry: (count, error) =>
          !(
            isAppError(error) &&
            [
              'UNAUTHORIZED',
              'SESSION_REVOKED',
              'SESSION_EXPIRED',
              'FORBIDDEN',
              'NOT_FOUND',
              'INVALID_RESPONSE',
            ].includes(error.kind)
          ) && count < 2,
      },
      mutations: { retry: false },
    },
  });
}

/** Réagit aux pertes de session signalées par l'infrastructure (401, révocation, expiration). */
function AuthFailureBridge({ client }: { client: QueryClient }) {
  const signOut = useSessionStore((s) => s.signOut);
  useEffect(
    () =>
      authEvents.onFailure((reason) => {
        const wasAuthenticated = useSessionStore.getState().status === 'authenticated';
        client.clear();
        signOut(reason);
        if (wasAuthenticated && reason === 'SESSION_REVOKED')
          toast.warning('Session révoquée', 'Par mesure de sécurité, veuillez vous reconnecter.');
      }),
    [client, signOut],
  );
  return null;
}

export function AppProviders({ container, children }: { container: Container; children: ReactNode }) {
  const [client] = useState(createQueryClient);
  return (
    <ErrorBoundary fallbackTitle="RawSecure a rencontré une erreur inattendue.">
      <DependencyProvider container={container}>
        <QueryClientProvider client={client}>
          <AuthFailureBridge client={client} />
          {children}
          <Toaster />
        </QueryClientProvider>
      </DependencyProvider>
    </ErrorBoundary>
  );
}
