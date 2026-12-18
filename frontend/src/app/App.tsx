import { useState } from 'react';
import { RouterProvider } from 'react-router-dom';
import { env } from '@/core/infrastructure/env';
import { SessionGate, type DemoAccountHint } from '@/features/auth';
import { DEMO_CREDENTIALS } from '@/mocks';
import { createContainer } from './dependencies';
import { AppProviders } from './providers';
import { createAppRouter } from './router';

// Les identifiants de démonstration ne sont proposés qu'avec le backend simulé.
const demoAccounts: DemoAccountHint[] =
  env.useMocks && env.demoMode
    ? [
        { label: 'Cliente · Grâce Mbuyi', ...DEMO_CREDENTIALS.client },
        { label: 'Administratrice', ...DEMO_CREDENTIALS.admin },
      ]
    : [];

export function App() {
  const [container] = useState(() => createContainer());
  const [router] = useState(() => createAppRouter(demoAccounts));
  return (
    <AppProviders container={container}>
      <SessionGate>
        <RouterProvider router={router} />
      </SessionGate>
    </AppProviders>
  );
}
