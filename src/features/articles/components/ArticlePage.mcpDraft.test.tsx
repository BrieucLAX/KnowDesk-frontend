import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../../shared/lib/apiClient', () => ({
  ApiError: class extends Error {},
  apiClient: { get: vi.fn(), getWithMeta: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { apiClient } from '../../../shared/lib/apiClient';
import { useAuthStore } from '../../../store/authStore';
import type { AuthSession } from '../../auth/types';
import { ArticlePage } from './ArticlePage';
import { readMcpDraft } from '../lib/mcpDraft';
// Réponses réelles du back local (KnowDesk feat/kd-45-create-draft, mcp-create-draft.test.ts, 2026-12-13) :
// GET /articles/:id d'un brouillon créé par create_draft, d'une correction, et GET /articles des brouillons.
import DRAFT from './fixtures/article-mcp-draft.response.json';
import CORRECTION from './fixtures/article-mcp-correction.response.json';
import LIST from './fixtures/articles-drafts-mcp.response.json';

const session: AuthSession = {
  user:         { id: 'u1', email: 'admin@fixtures.local', role: 'admin', onboardingDone: true, emailVerified: true },
  organization: { id: 'o1', name: 'Org A', slug: 'org-a', plan: 'free', enabledModules: ['knowledge'] },
};

function mockArticle(article: { id: string }) {
  vi.mocked(apiClient.get).mockImplementation(async (path: string) => {
    if (path === `/articles/${article.id}`) return { ...article, faqs: [], versions: [] } as never;
    throw new Error(`inattendu : ${path}`);
  });
}

const note = () => document.querySelector('.mcp-draft-note') as HTMLElement | null;

describe('ArticlePage : brouillon créé par un assistant IA (KD-45, réponses réelles du back)', () => {
  beforeEach(() => {
    vi.mocked(apiClient.post).mockReset();
    vi.mocked(apiClient.post).mockResolvedValue(undefined as never);
    useAuthStore.setState({ session, isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null });
  });

  it('nouvel article : « Brouillon créé par Claude », à la demande de qui, quand, et « l\'assistant ne publie jamais »', async () => {
    mockArticle(DRAFT);
    render(<ArticlePage articleId={DRAFT.id} />);
    await screen.findByText(DRAFT.title, { selector: 'h1' });
    expect(note()).toHaveTextContent('Brouillon créé par Claude');
    expect(note()).toHaveTextContent(/À la demande de Camille Martin, le \d{1,2} décembre 2026 à \d{2}:\d{2}, depuis Claude \(connecteur MCP\)\./);
    expect(note()).toHaveTextContent(/Relisez-le avant de le publier.: l.assistant ne publie jamais\./);
    expect(screen.getByText('Brouillon', { selector: '.badge' })).toBeTruthy();
  });

  it('correction : l\'article publié corrigé, inchangé, ouvert d\'un clic ; comment appliquer la correction', async () => {
    mockArticle(CORRECTION);
    const onOpenArticle = vi.fn();
    render(<ArticlePage articleId={CORRECTION.id} onOpenArticle={onOpenArticle} />);
    await screen.findByText(CORRECTION.title, { selector: 'h1' });
    expect(note()).toHaveTextContent('Correction proposée par Claude');
    // Membre sans prénom ni nom dans le jeu de test : jamais son adresse.
    expect(note()).toHaveTextContent(/À la demande de un membre de l.équipe/);
    expect(note()).toHaveTextContent(/L.article publié n.a pas été modifié\. Pour appliquer la correction, reportez ce texte dans l.article publié, puis supprimez ce brouillon\./);
    fireEvent.click(screen.getByRole('button', { name: `« ${CORRECTION.mcpDraft.sourceArticle.title} »` }));
    expect(onOpenArticle).toHaveBeenCalledWith(CORRECTION.mcpDraft.sourceArticle.id);
  });

  it('un article créé dans l\'app n\'a aucune trace', async () => {
    const plain = LIST.find(a => a.mcpDraft === null)!;
    mockArticle({ ...plain, content: { html: '<p>x</p>' } } as never);
    render(<ArticlePage articleId={plain.id} />);
    await screen.findByText(plain.title, { selector: 'h1' });
    expect(note()).toBeNull();
  });
});

describe('readMcpDraft : la trace telle que la liste la rend', () => {
  it('lit la trace des brouillons créés par le MCP, null pour les autres et pour un back d\'avant', () => {
    const traces = LIST.map(a => readMcpDraft(a.mcpDraft));
    expect(traces.filter(Boolean)).toHaveLength(2);
    expect(traces[0]).toMatchObject({ clientName: 'Claude', isCorrection: false, sourceArticle: null });
    expect(readMcpDraft(undefined)).toBeNull();
    expect(readMcpDraft({ clientName: 3 })).toBeNull();
  });
});
