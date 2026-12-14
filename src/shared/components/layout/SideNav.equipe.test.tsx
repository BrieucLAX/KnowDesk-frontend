import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { AuthSession } from '../../../features/auth/types';

vi.mock('../../lib/apiClient', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/apiClient')>()),
  apiClient: { get: vi.fn(), getWithMeta: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { apiClient } from '../../lib/apiClient';
import { useAuthStore } from '../../../store/authStore';
import { App } from '../../../App';
// Réponses réelles du back local (2026-12-14) : un administrateur d'une organisation aux modules de
// Test Alviva (onboarding, knowledge, faqs, ai_answer, lecture_v2, mcp, sans `members` en base).
import ME from './fixtures/auth-me-admin-comme-test-alviva.response.json';
import MEMBERS from '../../../features/requests/fixtures/members-nadia.response.json';

const me = ME.data as unknown as { user: AuthSession['user']; organization: AuthSession['organization'] };

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ session: { user: me.user, organization: me.organization } as AuthSession, isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null });
  vi.mocked(apiClient.get).mockImplementation(async path => {
    if (path === '/auth/me') return me as never;
    if (path === '/members') return MEMBERS.data as never;
    if (path === '/reports/badge') return { tab: 'non_attribuees', count: 0 } as never;
    return [] as never;
  });
  vi.mocked(apiClient.getWithMeta).mockResolvedValue({ data: [], meta: {} } as never);
  vi.mocked(apiClient.patch).mockResolvedValue({ team: 'formation' } as never);
});

describe('Écran « Équipe » (retour du PO, 14/12) : toujours dans le menu d\'un administrateur', () => {
  it('le back rend le module « members » même sans lui en base ; l\'entrée « Équipe » est là et ouvre l\'écran', async () => {
    expect(me.organization.enabledModules).toContain('members');
    expect(me.user.role).toBe('admin');
    render(<MemoryRouter initialEntries={['/knowledge']}><App /></MemoryRouter>);
    const nav = await screen.findByRole('navigation', { name: 'Navigation principale' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Équipe' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Équipe' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Inviter un membre/ })).toBeInTheDocument();
  });

  it('l\'administrateur choisit sa propre équipe', async () => {
    render(<MemoryRouter initialEntries={['/members']}><App /></MemoryRouter>);
    const own = await screen.findByRole('combobox', { name: 'Équipe de Nadia' });
    expect(own).toHaveValue('qualite');
    fireEvent.change(own, { target: { value: 'formation' } });
    await waitFor(() => expect(apiClient.patch).toHaveBeenCalledWith(`/members/${me.user.id}/team`, { team: 'formation' }));
  });
});
