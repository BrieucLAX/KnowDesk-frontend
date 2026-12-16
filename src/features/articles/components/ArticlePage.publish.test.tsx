import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../../../shared/lib/apiClient', () => {
  class ApiError extends Error { constructor(readonly code: string, message: string, readonly status: number) { super(message); } }
  return { ApiError, apiClient: { get: vi.fn(), getWithMeta: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } };
});

import { apiClient, ApiError } from '../../../shared/lib/apiClient';
import { useAuthStore } from '../../../store/authStore';
import type { UserRole } from '../../../shared/types';
import { usePublicationNotice } from '../lib/publicationNotice';
import { saveSequence } from '../lib/sequence';
import type { ArticleStatus } from '../types';
import { ArticlePage } from './ArticlePage';
// Réponses réelles du back local (KnowDesk feat/kd-73-lot1, tests/integration/articles-states.test.ts, 2026-12-16).
import TO_COMPLETE from './fixtures/etats/article-info-a-completer.response.json';
import PUBLISHED from './fixtures/etats/publication.response.json';
import HISTORY from './fixtures/etats/historique.response.json';

/** Un article complet : le détail réel, sans passage à compléter. */
const article = (id: string, status: ArticleStatus, over: object = {}) => ({
  ...TO_COMPLETE, id, title: `Article ${id}`, status, content: { html: '<p>Texte.</p>' }, toComplete: [], ...over,
});
let back: Record<string, ReturnType<typeof article>>;

const toasts: string[] = [];
window.__toastBus!.subscribe(ts => ts.forEach(t => { if (!toasts.includes(t.message)) toasts.push(t.message); }));

const as = (role: UserRole) => useAuthStore.setState({
  session: {
    user: { id: 'u1', email: 'a@fixtures.local', role, onboardingDone: true, emailVerified: true },
    organization: { id: 'o1', name: 'Org', slug: 'org', plan: 'free', enabledModules: ['knowledge'] },
  }, isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null,
});

describe('ArticlePage : publier sans modifier (KD-74) et envoyer en relecture (KD-80)', () => {
  beforeEach(() => {
    toasts.length = 0;
    sessionStorage.clear();
    usePublicationNotice.setState({ notice: null, undone: null, nothingLeft: {} });
    window.scrollTo = vi.fn() as never;
    as('admin');
    back = {};
    for (const fn of [apiClient.put, apiClient.post, apiClient.patch]) vi.mocked(fn).mockReset();
    vi.mocked(apiClient.getWithMeta).mockResolvedValue({ data: [], meta: { total: 0 } } as never);
    vi.mocked(apiClient.get).mockImplementation(async (path: string) => {
      const [, , id, rest] = path.split('/');
      if (rest === 'history') return HISTORY as never;
      if (rest) return [] as never;
      if (!back[id]) throw new ApiError('NOT_FOUND', 'Article introuvable.', 404);
      return back[id] as never;
    });
    // Le back publie : l'article change d'état et rend le reçu d'annulation.
    vi.mocked(apiClient.put).mockImplementation(async (path: string) => {
      const [, , id, action] = path.split('/');
      const previousStatus = back[id].status;
      back[id] = { ...back[id], status: action === 'publish' ? 'published' : 'in_review' };
      return { ...back[id], publication: { ...PUBLISHED.publication, previousStatus } } as never;
    });
    vi.mocked(apiClient.post).mockImplementation(async (path: string) => {
      const id = path.split('/')[2];
      if (path.endsWith('/undo')) back[id] = { ...back[id], status: 'in_review' };
      return back[id] as never;
    });
  });
  afterEach(() => { vi.useRealTimers(); });

  const open = async (id: string, props: object = {}) => {
    const view = render(<ArticlePage key={id} articleId={id} onOpenArticle={() => {}} {...props} />);
    await screen.findByText(back[id].title, { selector: 'h1' });
    return view;
  };
  const button = (name: string) => screen.queryByRole('button', { name });

  it.each([
    ['admin', 'draft', ['Publier', 'Envoyer en relecture'], 'Publier met l\'article en ligne sans relecture.'],
    ['manager', 'in_review', ['Publier', 'Publier et passer au suivant', 'Valider'], 'Publier vaut validation.'],
    ['admin', 'validated', ['Publier', 'Publier et passer au suivant', 'Remettre en relecture'], 'Déjà validé par votre équipe.'],
    ['reviewer', 'draft', ['Envoyer en relecture'], null],
    ['reviewer', 'in_review', ['Valider', 'Valider et passer au suivant'], 'L\'article passera « Validé ». Une personne habilitée le publiera.'],
    ['reviewer', 'validated', [], 'Déjà validé par votre équipe.'],
    ['advisor', 'published', [], null],
    ['admin', 'published', [], null],
    ['admin', 'archived', [], null],
  ] as const)('%s, article %s : %j', async (role, status, expected, note) => {
    as(role);
    back.a = article('a', status);
    await open('a');
    for (const name of ['Publier', 'Publier et passer au suivant', 'Envoyer en relecture', 'Valider', 'Valider et passer au suivant', 'Remettre en relecture']) {
      expect(!!button(name), name).toBe((expected as readonly string[]).includes(name));
    }
    if (note) expect(screen.getByText(note)).toBeTruthy();
  });

  it('« Publier » : sans confirmation, reste sur la page, « Article publié · Annuler » ; « Annuler » rend l\'état d\'avant', async () => {
    back.a = article('a', 'in_review');
    await open('a');
    fireEvent.click(button('Publier')!);
    const notice = await screen.findByText('Article publié');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(apiClient.put).toHaveBeenCalledWith('/articles/a/publish', { expectedStatus: 'in_review', acceptIncomplete: false });
    await screen.findByText('Publié', { selector: '.badge' });
    expect(button('Publier')).toBeNull();

    fireEvent.click(within(notice.closest('[role="status"]') as HTMLElement).getByRole('button', { name: 'Annuler' }));
    await screen.findByText('En relecture', { selector: '.badge' });
    expect(apiClient.post).toHaveBeenCalledWith('/articles/a/publish/undo', { publicationId: PUBLISHED.publication.id });
    expect(toasts).toContain('Publication annulée : l\'article est de nouveau « En relecture ».');
    expect(screen.queryByText('Article publié')).toBeNull();
  });

  it('le message dure 10 secondes', async () => {
    back.a = article('a', 'in_review');
    await open('a');
    vi.useFakeTimers();
    act(() => usePublicationNotice.getState().show({ articleId: 'a', title: 'A', publicationId: 'p', previousStatus: 'in_review' }));
    act(() => { vi.advanceTimersByTime(9_900); });
    expect(screen.getByText('Article publié')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(200); });
    expect(screen.queryByText('Article publié')).toBeNull();
  });

  it('annulation refusée (modifié entre-temps) : le back le dit, l\'article reste publié', async () => {
    back.a = article('a', 'in_review');
    await open('a');
    fireEvent.click(button('Publier')!);
    await screen.findByText('Publié', { selector: '.badge' });
    vi.mocked(apiClient.post).mockRejectedValueOnce(new ApiError('PUBLICATION_UNDO_REFUSED', 'L\'article a été modifié depuis sa publication : elle ne peut plus être annulée.', 409));
    fireEvent.click(button('Annuler')!);
    await waitFor(() => expect(toasts).toContain('L\'article a été modifié depuis sa publication : elle ne peut plus être annulée.'));
    expect(screen.getByText('Publié', { selector: '.badge' })).toBeTruthy();
  });

  it('« Publier et passer au suivant » : l\'ordre de la liste, en sautant ce qu\'un autre a publié ; message et annulation sur le suivant', async () => {
    for (const [id, s] of [['a', 'in_review'], ['b', 'in_review'], ['c', 'validated']] as const) back[id] = article(id, s);
    saveSequence([back.a, back.b, back.c]);
    const onOpenArticle = vi.fn();
    const view = await open('a', { onOpenArticle });
    expect(screen.getByText('Article 1 sur 3')).toBeTruthy();
    back.b = article('b', 'published');
    fireEvent.click(button('Publier et passer au suivant')!);
    await waitFor(() => expect(onOpenArticle).toHaveBeenCalledWith('c'));
    view.unmount();
    await open('c');
    expect(screen.getByText('Article publié : « Article a »')).toBeTruthy();
    expect(screen.getByText('Article 1 sur 1')).toBeTruthy();
    fireEvent.click(button('Annuler')!);
    await waitFor(() => expect(screen.getByText('Article 2 sur 2')).toBeTruthy());
  });

  it('au dernier : retour à la liste, qui dira « Plus aucun article à publier. »', async () => {
    back.a = article('a', 'validated');
    saveSequence([back.a]);
    const onBackToList = vi.fn();
    const onOpenArticle = vi.fn();
    await open('a', { onBackToList, onOpenArticle });
    fireEvent.click(button('Publier et passer au suivant')!);
    await waitFor(() => expect(onBackToList).toHaveBeenCalled());
    expect(onOpenArticle).not.toHaveBeenCalled();
    expect(usePublicationNotice.getState().nothingLeft).toEqual({ article: 'publish' });
  });

  it('information à compléter : le passage, qui verra l\'article ; « Revenir à l\'article » ne publie pas, « Publier quand même » publie', async () => {
    back.x = { ...TO_COMPLETE, id: 'x' } as never;
    const refused = new ApiError('INFO_TO_COMPLETE', 'Il reste une information à compléter.', 409);
    await open('x');
    expect(screen.getByText('1 info à compléter', { selector: '.badge' })).toBeTruthy();
    vi.mocked(apiClient.put).mockRejectedValueOnce(refused);
    fireEvent.click(button('Publier')!);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Il reste une information à compléter')).toBeTruthy();
    expect(within(dialog).getByText('Dans « À savoir »')).toBeTruthy();
    expect(within(dialog).getByText('Logement neuf sans numéro de compteur')).toBeTruthy();
    expect(within(dialog).getByText('Cet article sera visible par vos conseillers et par vos clients dès sa publication.')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revenir à l\'article' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(back.x.status).toBe('in_review');

    vi.mocked(apiClient.put).mockRejectedValueOnce(refused);
    fireEvent.click(button('Publier')!);
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Publier quand même' }));
    await screen.findByText('Publié', { selector: '.badge' });
    expect(apiClient.put).toHaveBeenLastCalledWith('/articles/x/publish', { expectedStatus: 'in_review', acceptIncomplete: true });
  });

  it('article interne : l\'alerte ne parle pas des clients', async () => {
    back.x = { ...TO_COMPLETE, id: 'x', visibility: 'internal' } as never;
    await open('x');
    vi.mocked(apiClient.put).mockRejectedValueOnce(new ApiError('INFO_TO_COMPLETE', '…', 409));
    fireEvent.click(button('Publier')!);
    expect(await screen.findByText('Cet article sera visible par vos conseillers dès sa publication.')).toBeTruthy();
  });

  it('article vide : les actions sont grisées et la barre dit ce qui manque', async () => {
    back.a = article('a', 'draft', { content: { html: '' }, missing: ['content'] });
    await open('a');
    expect(screen.getByText('Il manque le contenu. Complétez l\'article avant de le publier.')).toBeTruthy();
    expect(screen.getByText('Vide', { selector: '.badge' })).toBeTruthy();
    expect(button('Publier')).toHaveProperty('disabled', true);
    expect(button('Envoyer en relecture')).toHaveProperty('disabled', true);
  });

  it('publié par quelqu\'un d\'autre au même moment : le back dit par qui, la page se relit', async () => {
    back.a = article('a', 'in_review');
    await open('a');
    vi.mocked(apiClient.put).mockImplementationOnce(async () => {
      back.a = article('a', 'published');
      throw new ApiError('ARTICLE_ALREADY_PUBLISHED', 'Cet article vient d\'être publié par Sophie M.', 409);
    });
    fireEvent.click(button('Publier')!);
    await screen.findByText('Publié', { selector: '.badge' });
    expect(toasts).toContain('Cet article vient d\'être publié par Sophie M.');
    expect(screen.queryByText('Article publié')).toBeNull();
  });

  it('« Envoyer en relecture » : l\'article passe « En relecture », la position suit', async () => {
    as('reviewer');
    back.a = article('a', 'draft');
    saveSequence([back.a]);
    await open('a');
    expect(screen.getByText('Brouillon 1 sur 1')).toBeTruthy();
    fireEvent.click(button('Envoyer en relecture')!);
    await screen.findByText('En relecture', { selector: '.badge' });
    expect(apiClient.put).toHaveBeenCalledWith('/articles/a/send-to-review');
    expect(screen.getByText('Article 1 sur 1')).toBeTruthy();
  });

  it('brouillon « [Correction] » : aucune des deux actions', async () => {
    back.a = article('a', 'draft', { mcpDraft: { clientName: 'Claude', createdAt: '2026-12-13T10:00:00Z', createdBy: null, sourceArticle: { id: 's', title: 'Source', status: 'published' }, isCorrection: true } });
    await open('a');
    expect(button('Publier')).toBeNull();
    expect(button('Envoyer en relecture')).toBeNull();
    expect(screen.getByText(/Il ne peut être ni publié, ni envoyé en relecture\./)).toBeTruthy();
  });

  it('historique : qui, quoi, quand ; « Publié sans validation » ; rien pour un conseiller', async () => {
    back.a = article('a', 'published');
    const view = await open('a');
    expect(await screen.findAllByText('Publié sans validation par Sophie martin')).toBeTruthy();
    expect(screen.getByText('Publication annulée par Sophie martin')).toBeTruthy();
    expect(screen.getByText('Envoyé en relecture par Camille Roux')).toBeTruthy();
    view.unmount();
    as('advisor');
    vi.mocked(apiClient.get).mockClear();
    await open('a');
    expect(screen.queryByText('Historique')).toBeNull();
    expect(apiClient.get).not.toHaveBeenCalledWith('/articles/a/history');
  });
});
