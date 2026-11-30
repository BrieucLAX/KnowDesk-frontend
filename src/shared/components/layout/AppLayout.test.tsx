import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { AuthSession } from '../../../features/auth/types';

vi.mock('../../lib/apiClient', () => ({
  apiClient: { get: vi.fn(() => Promise.resolve([])), post: vi.fn(), patch: vi.fn() },
  ApiError: class extends Error {},
}));
vi.mock('../../../features/notifications/hooks/useNotifications', () => ({
  useNotifications: () => ({
    notifications: [], unreadCount: 0, loading: false,
    markAsRead: vi.fn(), markAllAsRead: vi.fn(), refetch: vi.fn(),
  }),
}));

import { useAuthStore } from '../../../store/authStore';
import { AppLayout } from './AppLayout';

function sessionWith(enabledModules?: string[]): AuthSession {
  return {
    user:         { id: 'usr_1', email: 'admin@acme.fr', role: 'admin', onboardingDone: true },
    organization: { id: 'org_1', name: 'Acme', slug: 'acme', plan: 'pro', enabledModules },
  };
}

describe('AppLayout — haut de l\'écran', () => {
  it('plus de bandeau « Version de test », même pour une organisation de test', () => {
    useAuthStore.setState({ session: sessionWith(['onboarding']), isLoaded: true });
    render(<AppLayout>contenu</AppLayout>);
    expect(screen.queryByText(/Version de test/)).not.toBeInTheDocument();
    expect(screen.queryByText(/en cours de développement/)).not.toBeInTheDocument();
  });

  it('par défaut : barre du haut avec la recherche et « Déconnexion », rien en bas de la navigation', () => {
    useAuthStore.setState({ session: sessionWith(['onboarding', 'knowledge']), isLoaded: true });
    render(<AppLayout searchSlot={<input aria-label="Recherche globale" />}>contenu</AppLayout>);
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Recherche globale' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Se déconnecter' })).toHaveLength(1);
    expect(within(screen.getByRole('navigation')).queryByRole('button', { name: 'Se déconnecter' })).not.toBeInTheDocument();
  });

  it('écran d\'onboarding (hideTopbar) : ni barre du haut ni recherche ; « Se déconnecter » en bas de la navigation', () => {
    useAuthStore.setState({ session: sessionWith(['onboarding', 'knowledge']), isLoaded: true });
    const logout = vi.fn(() => Promise.resolve());
    useAuthStore.setState({ logout } as never);
    render(<AppLayout hideTopbar searchSlot={<input aria-label="Recherche globale" />}>contenu</AppLayout>);
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Recherche globale' })).not.toBeInTheDocument();
    const button = within(screen.getByRole('navigation')).getByRole('button', { name: 'Se déconnecter' });
    expect(screen.getAllByRole('button', { name: 'Se déconnecter' })).toHaveLength(1);
    fireEvent.click(button);
    expect(logout).toHaveBeenCalledTimes(1);
  });
});
