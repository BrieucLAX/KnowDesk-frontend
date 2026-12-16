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
import { hasBaseToPublish, openBaseText, openedLine, reviewCountsLine } from './ReviewBanner';
// Réponses réelles du back local (KnowDesk feat/parcours-publication, tests/integration/onboarding-publication.test.ts,
// réenregistrées le 2026-12-16, KD-73) : GET /articles?relecture=1 après « Publier pour relecture » (9 articles, 8 non relus, 1 à compléter)
// et POST /articles/review/open. Le résumé GET /articles/review est celui que ce même test vérifie.
import LIST from '../../articles/components/fixtures/review-base-en-relecture.response.json';
import OPENED from '../../articles/components/fixtures/review-base-ouverte.response.json';
// Réponses réelles du back (KD-73, lot 2, tests/integration/faqs-states.test.ts, 2026-12-16).
import BOTH from '../../faqs/components/fixtures/bandeau-articles-et-faq.response.json';
import BOTH_OPENED from '../../faqs/components/fixtures/base-ouverte.response.json';

const SUMMARY = { inReview: 9, notReviewed: 8, toComplete: 1, comments: 0 };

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

const tabCount = (name: string) =>
  within(screen.getByRole('button', { name: new RegExp(`^${name}`) })).getByText(/^\d+$/).textContent;

describe('KnowledgePage : base en relecture (lot 5b, US 6.1 et 6.2, réponses réelles du back)', () => {
  beforeEach(() => {
    vi.mocked(apiClient.post).mockReset();
    useAuthStore.setState({ session: sessionAs('admin'), isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null });
    mockBack();
  });

  it('bandeau « Votre base est en relecture » avec ses nombres, onglet « En relecture », badges et signalements', async () => {
    renderPage();
    expect(await screen.findByText('Votre base est en relecture')).toBeTruthy();
    expect(screen.getByText('9 articles de la base initiale en relecture · 8 non relus · 1 vide · 0 commentaire')).toBeTruthy();
    await waitFor(() => expect(tabCount('En relecture')).toBe('9'));
    expect(screen.getAllByText('En relecture', { selector: '.badge' })).toHaveLength(9);
    expect(screen.getAllByText('Non relu', { selector: '.badge' })).toHaveLength(8);
    expect(screen.getAllByText('Vide', { selector: '.badge' })).toHaveLength(1);
    // Un article en relecture n'affiche plus « Brouillon », et n'est pas compté dans « Brouillons ».
    expect(screen.queryAllByText('Brouillon', { selector: '.badge' })).toHaveLength(0);
    expect(tabCount('Brouillons')).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: 'Voir les articles en relecture' }));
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
    expect(screen.queryByRole('button', { name: 'Voir les articles en relecture' })).toBeNull();
  });

  it('« Ouvrir la base » (administrateur) : confirmation, puis « Base ouverte : 8 articles publiés »', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce(OPENED as never);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir la base' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Ouvrir la base à vos conseillers ?')).toBeTruthy();
    expect(within(dialog).getByText('8 articles, relus ou non, seront publiés et visibles de vos conseillers, et de vos clients selon leur usage. 1 article vide reste en relecture.')).toBeTruthy();
    expect(apiClient.post).not.toHaveBeenCalled();
    mockBack(OPENED.summary);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ouvrir la base' }));
    expect(await screen.findByText('Base ouverte : 8 articles publiés.')).toBeTruthy();
    expect(apiClient.post).toHaveBeenCalledWith('/articles/review/open', {});
  });

  it.each(['manager', 'reviewer'] as const)('pas de « Ouvrir la base » pour un %s', async role => {
    useAuthStore.setState({ session: sessionAs(role) });
    renderPage();
    expect(await screen.findByText('Votre base est en relecture')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ouvrir la base' })).toBeNull();
  });

  it('rien en relecture (conseiller : le back rend 0) : ni bandeau ni onglet', async () => {
    mockBack({ inReview: 0, notReviewed: 0, toComplete: 0, comments: 0 });
    vi.mocked(apiClient.getWithMeta).mockImplementation(async () => ({ data: [], meta: { total: 0 } }) as never);
    useAuthStore.setState({ session: sessionAs('advisor') });
    renderPage();
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/articles/review'));
    expect(screen.queryByText('Votre base est en relecture')).toBeNull();
    expect(screen.queryByRole('button', { name: /^En relecture/ })).toBeNull();
  });

  it('KD-72 : archiver un article en relecture depuis la liste met à jour l\'onglet et le bandeau', async () => {
    vi.mocked(apiClient.put).mockResolvedValueOnce({ id: LIST[0].id, status: 'archived' } as never);
    renderPage();
    await waitFor(() => expect(tabCount('En relecture')).toBe('9'));
    // Ce que le back répond ensuite : l'article archivé n'est plus en relecture.
    const after = LIST.map((a, i) => i === 0 ? { ...a, status: 'archived', review: { ...a.review, inReview: false, signal: null } } : a);
    mockBack({ ...SUMMARY, inReview: 8, notReviewed: 7 });
    vi.mocked(apiClient.getWithMeta).mockImplementation(async () => ({ data: after, meta: { total: after.length } }) as never);
    const row = screen.getByText(LIST[0].title).closest('tr') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archiver' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: "Archiver l'article" }));
    expect(await screen.findByText(/^8 articles de la base initiale en relecture ·/)).toBeTruthy();
    expect(tabCount('En relecture')).toBe('8');
    expect(screen.getAllByText('En relecture', { selector: '.badge' })).toHaveLength(8);
  });
});

describe('Bandeau de la base initiale : articles et FAQ comptés séparément (KD-73, lot 2)', () => {
  const sum = (articles: number, faqs: number, over: Partial<ReviewSummary> = {}): ReviewSummary =>
    ({ inReview: articles, notReviewed: 0, toComplete: 0, comments: 0, faqs: { inReview: faqs, toComplete: 0 }, ...over });

  it('les deux, un seul type, plus rien', () => {
    expect(reviewCountsLine(sum(30, 12, { notReviewed: 4, toComplete: 1, comments: 3, faqs: { inReview: 12, toComplete: 1 } })))
      .toBe('30 articles et 12 FAQ restent à publier · 4 non relus · 2 vides · 3 commentaires');
    expect(reviewCountsLine(sum(0, 12))).toBe('12 FAQ restent à publier');
    expect(reviewCountsLine(sum(0, 1, { faqs: { inReview: 1, toComplete: 1 } }))).toBe('1 FAQ reste à publier · 1 vide');
    // Articles seuls, ou organisation sans le module FAQ : la phrase du lot 1.
    expect(reviewCountsLine(sum(9, 0, { notReviewed: 8, toComplete: 1 }))).toBe('9 articles de la base initiale en relecture · 8 non relus · 1 vide · 0 commentaire');
    expect(reviewCountsLine({ inReview: 9, notReviewed: 8, toComplete: 1, comments: 0 })).toBe('9 articles de la base initiale en relecture · 8 non relus · 1 vide · 0 commentaire');
    expect([sum(1, 1), sum(1, 0), sum(0, 1), sum(0, 0), { inReview: 0, notReviewed: 0, toComplete: 0, comments: 0 }].map(hasBaseToPublish)).toEqual([true, true, true, false, false]);
  });

  it('confirmation et message : les deux nombres, et l\'accord', () => {
    expect(openBaseText(sum(30, 12, { toComplete: 2, faqs: { inReview: 12, toComplete: 1 } }))).toBe(
      '28 articles et 11 FAQ, relus ou non, seront publiés et visibles de vos conseillers, et de vos clients selon leur usage. 2 articles vides et 1 FAQ vide restent en relecture.');
    expect(openBaseText(sum(0, 12))).toBe('12 FAQ, relues ou non, seront publiées et visibles de vos conseillers, et de vos clients selon leur usage.');
    expect(openBaseText(sum(0, 1, { faqs: { inReview: 1, toComplete: 1 } }))).toBe('Aucun contenu à publier pour le moment. 1 FAQ vide reste en relecture.');
    expect(openedLine({ articles: 28, faqs: 12 })).toBe('Base ouverte : 28 articles et 12 FAQ publiés.');
    expect(openedLine({ articles: 0, faqs: 1 })).toBe('Base ouverte : 1 FAQ publiée.');
  });

  it('FAQ seules : le bandeau et « Ouvrir la base » restent ; puis plus rien (réponses réelles)', async () => {
    useAuthStore.setState({ session: sessionAs('admin') });
    mockBack({ ...BOTH, inReview: 0, notReviewed: 0 });
    renderPage();
    expect(await screen.findByText('2 FAQ restent à publier')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Voir les FAQ en relecture' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Voir les articles en relecture' })).toBeNull();
    vi.mocked(apiClient.post).mockResolvedValueOnce(BOTH_OPENED as never);
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir la base' }));
    mockBack({ inReview: 0, notReviewed: 0, toComplete: 0, comments: 0, faqs: { inReview: 0, toComplete: 0 } });
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Ouvrir la base' }));
    expect(await screen.findByText('Base ouverte : 1 article et 2 FAQ publiés.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Votre base est en relecture')).toBeNull());
  });
});
