import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { AuthSession } from './features/auth/types';

const MB = 1024 * 1024;
const project = {
  id: 'p1', name: 'Base SAV', createdAt: '', updatedAt: '', documentsCount: 0, totalBytes: 0, cadrageVersion: null,
  status: 'documents', currentStep: 1, completedSteps: 0, publishedAt: null,
  limits: { maxFileBytes: 50 * MB, maxDocumentsPerProject: 50, maxProjectBytes: 300 * MB, maxFilesPerUpload: 10 },
};
const session: AuthSession = {
  user:         { id: 'u1', email: 'admin@test.fr', role: 'admin', onboardingDone: true, emailVerified: true },
  organization: { id: 'o1', name: 'Test', slug: 'test', plan: 'free', enabledModules: ['onboarding'] },
};

const SHEET = {
  prefill: { status: 'sans_objet' }, documentsCount: 0, validatedCount: 0, totalCount: 5,
  sections: {
    entreprise:  { status: 'a_valider', origin: null, modifiedByUser: false, content: '', sources: [] },
    offres:      { status: 'a_valider', origin: null, modifiedByUser: false, items: [] },
    publics:     { status: 'a_valider', origin: null, modifiedByUser: false, items: [] },
    documents:   { status: 'a_valider', origin: 'knowdesk', modifiedByUser: false, types: [] },
    changements: { status: 'facultatif', origin: null, modifiedByUser: false, content: '', sources: [] },
  },
  launch: { allowed: false, code: 'CONTEXT_NOT_VALIDATED', message: 'x', section: 'entreprise' },
};

vi.mock('./shared/lib/apiClient', () => ({
  ApiError: class extends Error {},
  apiClient: {
    get: vi.fn((path: string) => {
      if (path === '/auth/me') return Promise.resolve({ user: session.user, organization: session.organization });
      if (path === '/onboarding/projects/p1') return Promise.resolve(project);
      if (path === '/onboarding/notice') return Promise.resolve({ version: 'v', text: 'Texte', sha256: 'h', acceptedAt: null });
      if (path.endsWith('/documents')) return Promise.resolve([]);
      if (path === '/onboarding/projects/p1/context') return Promise.resolve(SHEET);
      return Promise.reject(new Error(`appel inattendu : ${path}`));
    }),
    getWithMeta: vi.fn((path: string) => {
      if (path === '/onboarding/projects/p1/analyses') return Promise.resolve({ data: [], meta: { quota: { used: 0, max: 5 } } });
      return Promise.reject(new Error(`appel inattendu : ${path}`));
    }),
    post: vi.fn(() => Promise.resolve({})),
    patch: vi.fn(() => Promise.resolve({})),
  },
}));

import { useAuthStore } from './store/authStore';
import { App } from './App';

describe('App — aiguillage', () => {
  beforeEach(() => {
    useAuthStore.setState({ session, isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null });
  });

  it('la page d\'un projet d\'onboarding s\'affiche seule, sans page 404 en dessous, sur l\'étape en cours', async () => {
    render(<MemoryRouter initialEntries={['/onboarding/projects/p1']}><App /></MemoryRouter>);
    // Bandeau du parcours (lot 1 « Socle ») : l'organisation en eyebrow, le titre de l'étape en cours.
    expect(await screen.findByText('Test · Base de connaissance')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: 'Importez vos documents' })).toBeInTheDocument();
    expect(screen.queryByText(/introuvable/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /tableau de bord/i })).not.toBeInTheDocument();
  });

  it('/onboarding/projects/:id/cadrage ouvre l\'étape 2, où l\'analyse se lance', async () => {
    render(<MemoryRouter initialEntries={['/onboarding/projects/p1/cadrage']}><App /></MemoryRouter>);
    await screen.findByText('Test · Base de connaissance');
    expect(screen.getByRole('heading', { level: 1, name: 'Votre contexte métier' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Valider et lancer l'analyse/ })).toBeDisabled();
    expect(screen.getByText(/Importez au moins un document/)).toBeInTheDocument();
    expect(screen.queryByText(/introuvable/i)).not.toBeInTheDocument();
  });

  it('ancienne adresse /analyse : l\'étape 3 « Questions »', async () => {
    render(<MemoryRouter initialEntries={['/onboarding/projects/p1/analyse']}><App /></MemoryRouter>);
    await screen.findByText('Test · Base de connaissance');
    expect(screen.getByRole('heading', { level: 1, name: 'Questions' })).toBeInTheDocument();
  });

  it('/onboarding/projects/:id/base/validee/:v/base-de-connaissance ouvre « Créer la base de connaissance » ; sans le module, le message et aucun appel', async () => {
    const { apiClient } = await import('./shared/lib/apiClient');
    render(<MemoryRouter initialEntries={['/onboarding/projects/p1/base/validee/v1/base-de-connaissance']}><App /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'Créer la base de connaissance' })).toBeInTheDocument();
    expect(screen.getByText(/La base de connaissance n'est pas activée pour votre organisation/)).toBeInTheDocument();
    expect(vi.mocked(apiClient.post)).not.toHaveBeenCalled();
    expect(vi.mocked(apiClient.get).mock.calls.map(c => c[0]).filter(p => p.includes('knowledge-base') || p.includes('validations'))).toEqual([]);
  });
});
