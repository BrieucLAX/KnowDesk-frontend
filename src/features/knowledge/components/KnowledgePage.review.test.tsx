import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../shared/lib/apiClient', () => ({
  ApiError: class extends Error {},
  apiClient: { get: vi.fn(), getWithMeta: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { apiClient } from '../../../shared/lib/apiClient';
import { useAuthStore } from '../../../store/authStore';
import type { AuthSession } from '../../auth/types';
import type { UserRole } from '../../../shared/types';
import type { ReviewSummary } from '../../articles/api/reviewApi';
import { KnowledgePage } from './KnowledgePage';
// Réponses réelles du back local (KnowDesk feat/parcours-publication, tests/integration/onboarding-publication.test.ts,
// réenregistrées le 2026-12-16, KD-73) : GET /articles?relecture=1 après « Envoyer en relecture » (9 articles, 8 non vérifiés, 1 à compléter).
// Le résumé GET /articles/review est celui que ce même test vérifie.
import LIST from '../../articles/components/fixtures/review-base-en-relecture.response.json';

const NONE = { inReview: 0, validated: 0, incomplete: 0, empty: 0 };
const SUMMARY: ReviewSummary = { progress: { visible: true, articles: { ...NONE, inReview: 9, empty: 1 }, faqs: NONE } };

const sessionAs = (role: UserRole): AuthSession => ({
  user:         { id: 'u1', email: 'relecture@fixtures.local', role, onboardingDone: true, emailVerified: true },
  organization: { id: 'o1', name: 'Org A', slug: 'org-a', plan: 'free', enabledModules: ['knowledge'] },
});

function mockBack(summary: ReviewSummary = SUMMARY) {
  vi.mocked(apiClient.get).mockImplementation(async (path: string) => {
    if (path === '/articles/review') return summary as never;
    if (path.startsWith('/categories')) return [] as never;
    if (path.startsWith('/tags')) return [] as never;
    return [] as never;
  });
  vi.mocked(apiClient.getWithMeta).mockImplementation(async () => ({ data: LIST, meta: { total: LIST.length } }) as never);
}

const renderPage = (url = '/knowledge') =>
  render(<MemoryRouter initialEntries={[url]}><KnowledgePage onOpenArticle={() => {}} /></MemoryRouter>);

const banner = () => screen.findByRole('region', { name: 'Avancement de la relecture' });
const tabCount = (name: string) =>
  within(screen.getByRole('button', { name: new RegExp(`^${name}`) })).getByText(/^\d+$/).textContent;

describe('KnowledgePage : base en relecture (lot 5b, US 6.1 et 6.2, réponses réelles du back)', () => {
  beforeEach(() => {
    vi.mocked(apiClient.post).mockReset();
    useAuthStore.setState({ session: sessionAs('admin'), isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null });
    mockBack();
  });

  it('bandeau d\'avancement, onglet « En relecture », badges et signalements', async () => {
    renderPage();
    expect((await banner()).textContent).toContain('9 articles restent à publier · 0 validé sur 9 · 9 en relecture');
    expect(screen.getByText('À regarder avant de publier : 1 article vide.')).toBeTruthy();
    // Le « 0 commentaire » et le compteur « non vérifié » ont disparu du bandeau (KD-76).
    expect((await banner()).textContent).not.toMatch(/commentaire|non vérifié/);
    await waitFor(() => expect(tabCount('En relecture')).toBe('9'));
    expect(screen.getAllByText('En relecture', { selector: '.badge' })).toHaveLength(9);
    expect(screen.getAllByText('Non vérifié', { selector: '.badge' })).toHaveLength(8);
    expect(screen.getAllByText('Vide', { selector: '.badge' })).toHaveLength(1);
    // Un article en relecture n'affiche plus « Brouillon », et n'est pas compté dans « Brouillons ».
    expect(screen.queryAllByText('Brouillon', { selector: '.badge' })).toHaveLength(0);
    expect(tabCount('Brouillons')).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: 'Voir les 9 articles en relecture' }));
    expect(screen.getByRole('button', { name: /^En relecture/ }).getAttribute('aria-selected') ?? screen.getByRole('button', { name: /^En relecture/ }).getAttribute('aria-pressed')).toBe('true');
  });

  it('un vrai brouillon hors relecture garde « Brouillon » et reste dans « Brouillons »', async () => {
    const draft = { ...LIST[0], id: 'brouillon-hors-relecture', title: 'Un brouillon ordinaire', status: 'draft', review: null };
    vi.mocked(apiClient.getWithMeta).mockImplementation(async () => ({ data: [...LIST, draft], meta: { total: LIST.length + 1 } }) as never);
    renderPage();
    await screen.findByText('Un brouillon ordinaire');
    expect(screen.getAllByText('Brouillon', { selector: '.badge' })).toHaveLength(1);
    await waitFor(() => expect(tabCount('Brouillons')).toBe('1'));
  });

  it('le lien de relecture /knowledge?relecture=1 ouvre l\'onglet « En relecture »', async () => {
    renderPage('/knowledge?relecture=1');
    await screen.findByText('Comment parrainer un proche ?');
    const tab = screen.getByRole('button', { name: /^En relecture/ });
    expect(tab.getAttribute('aria-selected') ?? tab.getAttribute('aria-pressed')).toBe('true');
  });

  it.each([['admin', true], ['manager', true], ['reviewer', false]] as const)('« Publier les articles restants » pour un %s : %s ; « Ouvrir la base » n\'existe plus', async (role, shown) => {
    useAuthStore.setState({ session: sessionAs(role) });
    renderPage();
    await banner();
    expect(!!screen.queryByRole('button', { name: 'Publier les articles restants' })).toBe(shown);
    expect(screen.queryByText(/Ouvrir la base/)).toBeNull();
  });

  it('conseiller : ni bandeau (le back n\'est pas interrogé) ni onglet', async () => {
    vi.mocked(apiClient.get).mockClear();
    vi.mocked(apiClient.getWithMeta).mockImplementation(async () => ({ data: [], meta: { total: 0 } }) as never);
    useAuthStore.setState({ session: sessionAs('advisor') });
    renderPage();
    expect(await screen.findByText('Aucun article pour l\'instant')).toBeTruthy();
    expect(apiClient.get).not.toHaveBeenCalledWith('/articles/review');
    expect(screen.queryByRole('region', { name: 'Avancement de la relecture' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^En relecture/ })).toBeNull();
  });

  it('KD-72 : archiver un article en relecture depuis la liste met à jour l\'onglet et le bandeau', async () => {
    vi.mocked(apiClient.put).mockResolvedValueOnce({ id: LIST[0].id, status: 'archived' } as never);
    renderPage();
    await waitFor(() => expect(tabCount('En relecture')).toBe('9'));
    // Ce que le back répond ensuite : l'article archivé n'est plus en relecture.
    const after = LIST.map((a, i) => i === 0 ? { ...a, status: 'archived', review: { ...a.review, inReview: false, signal: null } } : a);
    mockBack({ progress: { ...SUMMARY.progress, articles: { ...NONE, inReview: 8, empty: 1 } } });
    vi.mocked(apiClient.getWithMeta).mockImplementation(async () => ({ data: after, meta: { total: after.length } }) as never);
    const row = screen.getByText(LIST[0].title).closest('tr') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archiver' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: "Archiver l'article" }));
    expect(await screen.findByText('8 articles restent à publier')).toBeTruthy();
    expect(tabCount('En relecture')).toBe('8');
    expect(screen.getAllByText('En relecture', { selector: '.badge' })).toHaveLength(8);
  });
});
