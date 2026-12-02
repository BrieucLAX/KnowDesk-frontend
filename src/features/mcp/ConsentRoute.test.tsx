import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { AuthSession } from '../auth/types';

vi.mock('../../shared/lib/apiClient', async importOriginal => ({
  ...(await importOriginal<typeof import('../../shared/lib/apiClient')>()),
  apiClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), getWithMeta: vi.fn() },
}));

import { apiClient, ApiError } from '../../shared/lib/apiClient';
import { useAuthStore } from '../../store/authStore';
import { App } from '../../App';
// Réponse réelle du back local (KnowDesk main b560180, 2026-12-02), données fictives.
import REQUEST from './fixtures/consent-request.response.json';

const URL_CONSENT = `/oauth/consent?request=${REQUEST.id}`;
const session: AuthSession = {
  user:         { id: 'u1', email: 'camille.martin@fixtures.local', role: 'advisor', onboardingDone: true, emailVerified: true },
  organization: { id: 'o1', name: 'Lumen Énergie', slug: 'lumen', plan: 'free', enabledModules: ['knowledge', 'mcp'] },
};

describe('App : /oauth/consent, hors de la navigation de l\'app', () => {
  beforeEach(() => {
    window.history.pushState({}, '', URL_CONSENT);
    vi.mocked(apiClient.get).mockReset();
    vi.mocked(apiClient.get).mockImplementation(async (path: string) => {
      if (path === `/oauth/requests/${REQUEST.id}`) return REQUEST as never;
      throw new ApiError('UNAUTHORIZED', 'Authentification requise.', 401);
    });
  });
  afterEach(() => { window.history.pushState({}, '', '/'); });

  it('sans session : la connexion, puis la demande à la même adresse, sans navigation de l\'app', async () => {
    useAuthStore.setState({ session: null, isLoaded: true, onboardingDone: false, sessionEndedReason: null, impersonating: null });
    render(<MemoryRouter initialEntries={[URL_CONSENT]}><App /></MemoryRouter>);
    expect(await screen.findByRole('heading', { level: 1, name: 'Connexion' })).toBeInTheDocument();
    expect(apiClient.get).not.toHaveBeenCalledWith(`/oauth/requests/${REQUEST.id}`);

    // Ce que fait la connexion réussie (`onLoginSuccess`).
    act(() => { useAuthStore.getState().setSession(session); });
    expect(await screen.findByRole('heading', { level: 1, name: /Claude demande l'accès/ })).toBeInTheDocument();
    expect(window.location.pathname + window.location.search).toBe(URL_CONSENT);
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('avec session : la demande directement, même pour une organisation que l\'assistant d\'arrivée attend', async () => {
    useAuthStore.setState({ session: { ...session, user: { ...session.user, role: 'admin', onboardingDone: false } }, isLoaded: true, onboardingDone: false, sessionEndedReason: null, impersonating: null });
    render(<MemoryRouter initialEntries={[URL_CONSENT]}><App /></MemoryRouter>);
    expect(await screen.findByRole('heading', { level: 1, name: /Claude demande l'accès/ })).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).toBeNull();
  });
});
