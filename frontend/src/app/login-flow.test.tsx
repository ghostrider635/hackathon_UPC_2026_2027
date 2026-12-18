import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tokenStore } from '@/core/infrastructure/token-store';
import { SessionGate, useSessionStore } from '@/features/auth';
import { DEMO_CREDENTIALS } from '@/mocks';
import { createContainer } from './dependencies';
import { AppProviders } from './providers';
import { createRoutes } from './router';

const demo = [
  { label: 'Cliente · Grâce Mbuyi', ...DEMO_CREDENTIALS.client },
  { label: 'Administratrice', ...DEMO_CREDENTIALS.admin },
];

function renderApp() {
  const router = createMemoryRouter(createRoutes(demo), { initialEntries: ['/login'] });
  render(
    <AppProviders container={createContainer(true)}>
      <SessionGate>
        <RouterProvider router={router} />
      </SessionGate>
    </AppProviders>,
  );
  return router;
}

describe('parcours de connexion (backend simulé)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    tokenStore.clear();
    useSessionStore.setState({ user: null, status: 'unknown', logoutReason: null });
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['client', 'Cliente · Grâce Mbuyi', '/app'],
    ['administrateur', 'Administratrice', '/admin'],
  ])('redirige le %s vers son espace', async (_role, card, path) => {
    const user = userEvent.setup();
    const router = renderApp();
    await user.click(await screen.findByText(card));
    await user.click(screen.getByRole('button', { name: /Se connecter/ }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe(path), { timeout: 3000 });
  });

  it('fonctionne aussi sans crypto.randomUUID (page ouverte via une IP du réseau en http)', async () => {
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', {
      getRandomValues: <T extends ArrayBufferView>(a: T) => real.getRandomValues(a),
    } as unknown as Crypto);
    const user = userEvent.setup();
    const router = renderApp();
    await user.click(await screen.findByText(/Cliente/));
    await user.click(screen.getByRole('button', { name: /Se connecter/ }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/app'), { timeout: 3000 });
  });
});
