import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

vi.mock('../../../shared/lib/apiClient', () => ({
  ApiError: class extends Error {},
  apiClient: { get: vi.fn(), getWithMeta: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { apiClient } from '../../../shared/lib/apiClient';
import { useAuthStore } from '../../../store/authStore';
import type { AuthSession } from '../../auth/types';
import type { UserRole } from '../../../shared/types';
import { ArticlePage } from './ArticlePage';
// Réponses réelles du back local (KnowDesk feat/parcours-publication, onboarding-publication.test.ts, 2026-11-29) :
// la liste de la base en relecture et POST /articles/:id/comments. Le détail GET /articles/:id est la ligne de
// la liste, avec le texte que le back rend (même article, mêmes champs `review`).
import LIST from './fixtures/review-base-en-relecture.response.json';
import COMMENTS from './fixtures/review-commentaire.response.json';

const EMPTY = LIST.find(a => a.title === 'Comment parrainer un proche ?')!;
const NOT_REVIEWED = LIST.find(a => a.title === 'Comment souscrire en ligne ?')!;
const detail = (row: typeof EMPTY, html: string) => ({ ...row, content: { html }, faqs: [], versions: [] });

const sessionAs = (role: UserRole): AuthSession => ({
  user:         { id: 'u1', email: 'relecture@fixtures.local', role, onboardingDone: true, emailVerified: true },
  organization: { id: 'o1', name: 'Org A', slug: 'org-a', plan: 'free', enabledModules: ['knowledge'] },
});

function mockArticle(article: ReturnType<typeof detail>, comments: unknown[] = []) {
  vi.mocked(apiClient.get).mockImplementation(async (path: string) => {
    if (path === `/articles/${article.id}`) return article as never;
    if (path === `/articles/${article.id}/comments`) return comments as never;
    throw new Error(`inattendu : ${path}`);
  });
}

describe('ArticlePage : article en relecture (lot 5b, US 6.2, réponses réelles du back)', () => {
  beforeEach(() => {
    vi.mocked(apiClient.post).mockReset();
    vi.mocked(apiClient.post).mockResolvedValue(undefined as never);
    vi.mocked(apiClient.patch).mockReset();
    useAuthStore.setState({ session: sessionAs('reviewer'), isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null });
  });

  it('état « En relecture » et signalement : « À compléter : cet article est vide. »', async () => {
    mockArticle(detail(EMPTY, ''));
    render(<ArticlePage articleId={EMPTY.id} />);
    expect(await screen.findByText('À compléter : cet article est vide.')).toBeTruthy();
    expect(screen.getByText('En relecture', { selector: '.badge' })).toBeTruthy();
    expect(screen.getByText('À compléter', { selector: '.badge' })).toBeTruthy();
    // En relecture, l'article est un brouillon pour le back, mais l'écran ne dit pas « Brouillon ».
    expect(screen.queryByText('Brouillon')).toBeNull();
  });

  it('un vrai brouillon, hors relecture, garde « Brouillon »', async () => {
    mockArticle({ ...detail(NOT_REVIEWED, '<p>x</p>'), status: 'draft', review: { ...NOT_REVIEWED.review, inReview: false, signal: null } });
    render(<ArticlePage articleId={NOT_REVIEWED.id} />);
    await screen.findByText('Comment souscrire en ligne ?');
    expect(screen.getByText('Brouillon', { selector: '.badge' })).toBeTruthy();
    expect(screen.queryByText('En relecture', { selector: '.badge' })).toBeNull();
  });

  it('article non relu : « Signalé aux relecteurs : pas encore relu par le chargé qualité. »', async () => {
    mockArticle(detail(NOT_REVIEWED, '<p>La souscription en ligne prend 5 jours.</p>'));
    render(<ArticlePage articleId={NOT_REVIEWED.id} />);
    expect(await screen.findByText('Signalé aux relecteurs : pas encore relu par le chargé qualité.')).toBeTruthy();
    expect(screen.getByText('Non relu', { selector: '.badge' })).toBeTruthy();
  });

  it('commentaires : liste, texte vide refusé sans appel, ajout', async () => {
    mockArticle(detail(EMPTY, ''));
    render(<ArticlePage articleId={EMPTY.id} />);
    expect(await screen.findByText('Aucun commentaire pour l\'instant.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Commenter' }));
    expect(await screen.findByText('Écrivez votre commentaire.')).toBeTruthy();
    expect(apiClient.post).not.toHaveBeenCalledWith(`/articles/${EMPTY.id}/comments`, expect.anything());

    vi.mocked(apiClient.post).mockResolvedValueOnce(COMMENTS as never);
    fireEvent.change(screen.getByLabelText('Votre commentaire'), { target: { value: 'Ajouter le montant de la prime.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Commenter' }));
    expect(await screen.findByText('Ajouter le montant de la prime.')).toBeTruthy();
    expect(screen.getByText(/un membre de l'équipe ·/)).toBeTruthy();
    expect(apiClient.post).toHaveBeenCalledWith(`/articles/${EMPTY.id}/comments`, { body: 'Ajouter le montant de la prime.' });
  });

  it('un relecteur modifie sur place le titre et le texte, et rien d\'autre', async () => {
    mockArticle(detail(NOT_REVIEWED, '<p>La souscription en ligne prend 5 jours.</p>'));
    vi.mocked(apiClient.patch).mockResolvedValueOnce({} as never);
    render(<ArticlePage articleId={NOT_REVIEWED.id} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier cet article' }));
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Comment souscrire en ligne ? (relu)' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(apiClient.patch).toHaveBeenCalledTimes(1));
    const [path, body] = vi.mocked(apiClient.patch).mock.calls[0] as [string, Record<string, unknown>];
    expect(path).toBe(`/articles/${NOT_REVIEWED.id}`);
    expect(Object.keys(body).sort()).toEqual(['content', 'title']);
    expect(body.title).toBe('Comment souscrire en ligne ? (relu)');
    expect((body.content as { html: string }).html).toContain('La souscription en ligne prend 5 jours.');
  });

  it('un conseiller ne voit pas « Modifier » ; un relecteur non plus hors relecture', async () => {
    useAuthStore.setState({ session: sessionAs('advisor') });
    mockArticle(detail(NOT_REVIEWED, '<p>x</p>'));
    const { unmount } = render(<ArticlePage articleId={NOT_REVIEWED.id} />);
    await screen.findByText('Comment souscrire en ligne ?');
    expect(screen.queryByRole('button', { name: 'Modifier cet article' })).toBeNull();
    unmount();
    useAuthStore.setState({ session: sessionAs('reviewer') });
    mockArticle({ ...detail(NOT_REVIEWED, '<p>x</p>'), review: { ...NOT_REVIEWED.review, inReview: false, signal: null } });
    render(<ArticlePage articleId={NOT_REVIEWED.id} />);
    await screen.findByText('Comment souscrire en ligne ?');
    expect(screen.queryByRole('button', { name: 'Modifier cet article' })).toBeNull();
  });
});
