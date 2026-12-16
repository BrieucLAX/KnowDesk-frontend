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
import { openBaseText, openedLine } from './ReviewBanner';
// Réponses réelles du back local (KnowDesk feat/parcours-publication, tests/integration/onboarding-publication.test.ts,
// réenregistrées le 2026-12-16, KD-73) : GET /articles?relecture=1 après « Publier pour relecture » (9 articles, 8 non relus, 1 à compléter)
// et POST /articles/review/open. Le résumé GET /articles/review est celui que ce même test vérifie.
import LIST from '../../articles/components/fixtures/review-base-en-relecture.response.json';
import OPENED from '../../articles/components/fixtures/review-base-ouverte.response.json';
// Réponses réelles du back (KD-73, lot 2, tests/integration/faqs-states.test.ts, 2026-12-16).
import BOTH_OPENED from '../../faqs/components/fixtures/base-ouverte.response.json';

const NONE = { inReview: 0, validated: 0, incomplete: 0, empty: 0 };
const SUMMARY: ReviewSummary = { inReview: 9, toComplete: 1, progress: { visible: true, articles: { ...NONE, inReview: 9, empty: 1 }, faqs: NONE } };
const GONE: ReviewSummary = { inReview: 0, toComplete: 0, progress: { visible: false, articles: NONE, faqs: NONE } };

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
    // Le « 0 commentaire » et le compteur « non relu » ont disparu du bandeau (KD-76).
    expect((await banner()).textContent).not.toMatch(/commentaire|non relu/);
    await waitFor(() => expect(tabCount('En relecture')).toBe('9'));
    expect(screen.getAllByText('En relecture', { selector: '.badge' })).toHaveLength(9);
    expect(screen.getAllByText('Non relu', { selector: '.badge' })).toHaveLength(8);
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

  it('« Ouvrir la base » (administrateur) : confirmation, puis « Base ouverte : 8 articles publiés »', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce(OPENED as never);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir la base' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Ouvrir la base à vos conseillers ?')).toBeTruthy();
    expect(within(dialog).getByText('8 articles de votre base initiale, validés ou non, seront publiés et visibles de vos conseillers, et de vos clients selon leur usage. 1 article vide ne sera pas publié.')).toBeTruthy();
    expect(apiClient.post).not.toHaveBeenCalled();
    mockBack(GONE);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ouvrir la base' }));
    expect(await screen.findByText('Base ouverte : 8 articles publiés.')).toBeTruthy();
    expect(apiClient.post).toHaveBeenCalledWith('/articles/review/open', {});
  });

  it.each([['manager', true], ['reviewer', false]] as const)('« Ouvrir la base » pour un %s : %s', async (role, shown) => {
    useAuthStore.setState({ session: sessionAs(role) });
    renderPage();
    await banner();
    expect(!!screen.queryByRole('button', { name: 'Ouvrir la base' })).toBe(shown);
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
    mockBack({ ...SUMMARY, inReview: 8, progress: { ...SUMMARY.progress!, articles: { ...NONE, inReview: 8, empty: 1 } } });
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

describe('« Ouvrir la base » : articles et FAQ comptés séparément (KD-73, lots 2 et 3)', () => {
  const sum = (articles: number, faqs: number, over: Partial<ReviewSummary> = {}): ReviewSummary =>
    ({ inReview: articles, toComplete: 0, faqs: { inReview: faqs, toComplete: 0 }, ...over });

  it('confirmation et message : les deux nombres, l\'accord, et ce qui n\'est pas concerné', () => {
    const end = 'visibles de vos conseillers, et de vos clients selon leur usage.';
    expect(openBaseText(sum(30, 12, { toComplete: 2, faqs: { inReview: 12, toComplete: 1 } }))).toBe(
      `28 articles et 11 FAQ de votre base initiale, validés ou non, seront publiés et ${end} 2 articles vides et 1 FAQ vide ne seront pas publiés.`);
    expect(openBaseText(sum(0, 12))).toBe(`12 FAQ de votre base initiale, validées ou non, seront publiées et ${end}`);
    expect(openBaseText(sum(0, 1, { faqs: { inReview: 1, toComplete: 1 } }))).toBe('Aucun contenu à publier pour le moment. 1 FAQ vide ne sera pas publié.');
    // Le bandeau compte 31 articles, « Ouvrir la base » n'en publie que 30.
    expect(openBaseText(sum(30, 0, { progress: { visible: true, articles: { ...NONE, inReview: 19, validated: 12 }, faqs: NONE } }))).toBe(
      `30 articles de votre base initiale, validés ou non, seront publiés et ${end} Les contenus ajoutés ensuite ne sont pas concernés.`);
    expect(openedLine({ articles: 28, faqs: 12 })).toBe('Base ouverte : 28 articles et 12 FAQ publiés.');
    expect(openedLine({ articles: 0, faqs: 1 })).toBe('Base ouverte : 1 FAQ publiée.');
  });

  it('après « Ouvrir la base » : le message, et plus de bandeau (réponse réelle)', async () => {
    useAuthStore.setState({ session: sessionAs('admin') });
    mockBack();
    renderPage();
    await banner();
    vi.mocked(apiClient.post).mockResolvedValueOnce({ ...BOTH_OPENED, summary: GONE } as never);
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir la base' }));
    mockBack(GONE);
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Ouvrir la base' }));
    expect(await screen.findByText('Base ouverte : 1 article et 2 FAQ publiés.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Avancement de la relecture' })).toBeNull());
  });
});
