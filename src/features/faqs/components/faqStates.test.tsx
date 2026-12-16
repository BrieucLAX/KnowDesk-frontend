import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../shared/lib/apiClient', () => {
  class ApiError extends Error { constructor(readonly code: string, message: string, readonly status: number) { super(message); } }
  return { ApiError, apiClient: { get: vi.fn(), getWithMeta: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } };
});

import { apiClient, ApiError } from '../../../shared/lib/apiClient';
import { useAuthStore } from '../../../store/authStore';
import type { UserRole } from '../../../shared/types';
import { usePublicationNotice } from '../../articles/lib/publicationNotice';
import { positionOf, saveSequence } from '../../articles/lib/sequence';
import type { FaqStatus } from '../types';
import { FaqEditor } from './FaqEditor';
import { FaqsPage } from './FaqsPage';
import { historyLines } from './FaqHistoryPanel';
// Réponses réelles du back local (KnowDesk feat/kd-73-lot2, tests/integration/faqs-states.test.ts, 2026-12-16).
import LIST from './fixtures/faq-liste.response.json';
import TO_COMPLETE from './fixtures/faq-info-a-completer.response.json';
import PUBLISHED from './fixtures/faq-publication.response.json';
import UNDONE from './fixtures/faq-annulee.response.json';
import HISTORY from './fixtures/faq-historique.response.json';

type Row = Record<string, unknown> & { id: string; question: string; status: FaqStatus };
const row = (id: string, status: FaqStatus, over: object = {}): Row => ({
  ...TO_COMPLETE, id, question: `Q ${id}`, answer: 'Réponse.', status, toComplete: [], missing: [], toCompleteCount: 0, category_id: null, tags: [], ...over,
} as never);
let back: Row[];
const put = (id: string, over: object) => { back = back.map(f => (f.id === id ? { ...f, ...over } : f)); };

const as = (role: UserRole) => useAuthStore.setState({
  session: {
    user: { id: 'u1', email: 'a@fixtures.local', role, onboardingDone: true, emailVerified: true },
    organization: { id: 'o1', name: 'Org', slug: 'org', plan: 'free', enabledModules: ['knowledge', 'faqs'] },
  }, isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null,
});
const toasts: string[] = [];
window.__toastBus!.subscribe(ts => ts.forEach(t => { if (!toasts.includes(t.message)) toasts.push(t.message); }));

const CATS = [{ id: 'c1', name: 'Factures', parentId: null, articleCount: 0, children: [] }];
const button = (name: string) => screen.queryByRole('button', { name });
const tabs = () => within(screen.getByRole('group', { name: 'Filtrer par état' })).getAllByRole('button').map(b => b.textContent);
const menuOf = (question: string) => {
  fireEvent.click(within(screen.getByText(question).closest('tr') as HTMLElement).getByRole('button', { name: 'Actions' }));
  return screen.getAllByRole('menuitem').map(i => i.textContent);
};
const escape = () => fireEvent.keyDown(document, { key: 'Escape' });

beforeEach(() => {
  toasts.length = 0;
  sessionStorage.clear();
  window.scrollTo = vi.fn() as never;
  usePublicationNotice.setState({ notice: null, undone: null, nothingLeft: {} });
  as('admin');
  back = [];
  for (const fn of [apiClient.put, apiClient.post, apiClient.patch, apiClient.getWithMeta, apiClient.get]) vi.mocked(fn).mockReset();
  vi.mocked(apiClient.getWithMeta).mockImplementation(async (path: string) => {
    const q = new URLSearchParams(path.split('?')[1]);
    const data = back.filter(f => (!q.get('categoryId') || f.category_id === q.get('categoryId')) && (!q.get('q') || f.question.includes(q.get('q')!)) && (!q.get('status') || f.status === q.get('status')));
    return { data, meta: { total: data.length } } as never;
  });
  vi.mocked(apiClient.get).mockImplementation(async (path: string) => {
    if (path === '/categories') return CATS as never;
    if (path.endsWith('/history')) return HISTORY as never;
    const id = /^\/faqs\/([^/?]+)/.exec(path)?.[1];
    if (!id) return [] as never;
    const faq = back.find(f => f.id === id);
    if (!faq) throw new ApiError('NOT_FOUND', 'FAQ introuvable.', 404);
    return faq as never;
  });
  // Le back publie ou envoie en relecture, et rend le reçu d'annulation.
  vi.mocked(apiClient.put).mockImplementation(async (path: string) => {
    const [, , id, action] = path.split('/');
    const previousStatus = back.find(f => f.id === id)!.status;
    put(id, { status: action === 'publish' ? 'published' : 'in_review' });
    return { ...back.find(f => f.id === id), publication: { ...PUBLISHED.publication, previousStatus } } as never;
  });
});

describe('FaqsPage : états et publication depuis la liste (KD-73, lot 2)', () => {
  const open = (url = '/faqs') => {
    const onEdit = vi.fn();
    render(<MemoryRouter initialEntries={[url]}><FaqsPage onNewFaq={() => {}} onEditFaq={onEdit} /></MemoryRouter>);
    return onEdit;
  };

  it('les cinq onglets des articles, colonne « État », ni « À réviser » ni « Archivés »', async () => {
    back = [row('d', 'draft'), row('r', 'in_review'), row('r2', 'in_review'), row('p', 'published', { is_stale: true })];
    open();
    await screen.findByText('Q d');
    expect(tabs()).toEqual(['Tous4', 'Brouillons1', 'En relecture2', 'Validés0', 'Publiés1']);
    expect(screen.getByRole('columnheader', { name: /État/ })).toBeTruthy();
    for (const gone of ['À réviser', 'Statut', 'Archivés']) expect(screen.queryByText(gone)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^En relecture/ }));
    expect(screen.queryByText('Q d')).toBeNull();
    expect(screen.getByText('Q r2')).toBeTruthy();
  });

  it('les nombres suivent la catégorie, pas la recherche ; `?relecture=1` ouvre « En relecture »', async () => {
    back = [row('a', 'draft', { category_id: 'c1' }), row('b', 'in_review'), row('c', 'in_review', { category_id: 'c1' })];
    open('/faqs?relecture=1');
    await screen.findByText('Q b');
    expect(screen.queryByText('Q a')).toBeNull();
    fireEvent.change(screen.getByLabelText('Filtrer les FAQ'), { target: { value: 'Q c' } });
    await waitFor(() => expect(screen.queryByText('Q b')).toBeNull());
    expect(tabs()).toEqual(['Tous3', 'Brouillons1', 'En relecture2', 'Validés0', 'Publiés0']);
    fireEvent.change(document.querySelector('.faqs-page__filters-extra select') as HTMLSelectElement, { target: { value: 'c1' } });
    await waitFor(() => expect(tabs()).toEqual(['Tous2', 'Brouillons1', 'En relecture1', 'Validés0', 'Publiés0']));
  });

  it('repères « Vide » et « 2 infos à compléter » (réponse réelle)', async () => {
    back = LIST as never;
    open();
    const line = async (t: string) => (await screen.findByText(t, { selector: '.faqs-cell-question__text' })).closest('tr') as HTMLElement;
    expect(within(await line('Vide')).getByText('Vide', { selector: '.badge' }).getAttribute('title')).toBe('Il manque la réponse.');
    expect(within(await line('Deux')).getByText('2 infos à compléter')).toBeTruthy();
  });

  it('menu « … » selon l\'état et le rôle', async () => {
    back = [row('d', 'draft'), row('r', 'in_review'), row('v', 'validated'), row('p', 'published')];
    open();
    await screen.findByText('Q d');
    expect(menuOf('Q d')).toEqual(['Modifier', 'Publier', 'Envoyer en relecture', 'Supprimer']); escape();
    expect(menuOf('Q r')).toEqual(['Modifier', 'Publier', 'Supprimer']); escape();
    expect(menuOf('Q v')).toEqual(['Modifier', 'Publier', 'Supprimer']); escape();
    expect(menuOf('Q p')).toEqual(['Modifier', 'Supprimer']);
  });

  it('relecteur : modifie et envoie en relecture, ne publie ni ne supprime ; conseiller : ni onglets ni menu', async () => {
    as('reviewer');
    back = [row('d', 'draft'), row('p', 'published')];
    open();
    await screen.findByText('Q d');
    expect(menuOf('Q d')).toEqual(['Modifier', 'Envoyer en relecture']); escape();
    expect(within(screen.getByText('Q p').closest('tr') as HTMLElement).queryByRole('button', { name: 'Actions' })).toBeNull();
    expect(button('Nouvelle FAQ')).toBeNull();
    document.body.innerHTML = '';
    as('advisor');
    back = [row('p', 'published')];
    open();
    await screen.findByText('Q p');
    expect(screen.queryByRole('group', { name: 'Filtrer par état' })).toBeNull();
    expect(button('Actions')).toBeNull();
  });

  it('publier depuis le menu : sans enregistrer, nombres à jour, « FAQ publiée · Annuler » ; annuler rend l\'état d\'avant', async () => {
    back = [row('r', 'in_review')];
    open();
    await screen.findByText('Q r');
    menuOf('Q r');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Publier' }));
    expect(await screen.findByText('FAQ publiée : « Q r »')).toBeTruthy();
    expect(apiClient.put).toHaveBeenCalledWith('/faqs/r/publish', { expectedStatus: 'in_review', acceptIncomplete: false });
    expect(apiClient.patch).not.toHaveBeenCalled();
    await waitFor(() => expect(tabs()).toEqual(['Tous1', 'Brouillons0', 'En relecture0', 'Validés0', 'Publiés1']));
    vi.mocked(apiClient.post).mockImplementationOnce(async () => { put('r', { status: 'in_review' }); return UNDONE as never; });
    fireEvent.click(button('Annuler')!);
    await waitFor(() => expect(tabs()[2]).toBe('En relecture1'));
    expect(apiClient.post).toHaveBeenCalledWith('/faqs/r/publish/undo', { publicationId: PUBLISHED.publication.id });
    expect(toasts).toContain('Publication annulée : la FAQ est de nouveau « En relecture ».');
  });

  it('information à compléter : le passage, « Revenir à la FAQ » et « Publier quand même »', async () => {
    back = [row('i', 'in_review', { toComplete: TO_COMPLETE.toComplete, toCompleteCount: 1 })];
    open();
    await screen.findByText('Q i');
    vi.mocked(apiClient.put).mockRejectedValueOnce(new ApiError('INFO_TO_COMPLETE', 'Il reste une information à compléter.', 409));
    menuOf('Q i');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Publier' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(TO_COMPLETE.toComplete[0].text)).toBeTruthy();
    expect(within(dialog).getByText('Cette FAQ sera visible par vos conseillers et par vos clients dès sa publication.')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Revenir à la FAQ' }).className).toContain('primary');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publier quand même' }));
    await waitFor(() => expect(apiClient.put).toHaveBeenLastCalledWith('/faqs/i/publish', { expectedStatus: 'in_review', acceptIncomplete: true }));
  });

  it('publication simultanée : le nom est dit, la liste se relit', async () => {
    back = [row('r', 'in_review')];
    open();
    await screen.findByText('Q r');
    vi.mocked(apiClient.put).mockImplementationOnce(async () => { put('r', { status: 'published' }); throw new ApiError('FAQ_ALREADY_PUBLISHED', 'Cette FAQ vient d\'être publiée par Camille R.', 409); });
    menuOf('Q r');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Publier' }));
    await waitFor(() => expect(tabs()[4]).toBe('Publiés1'));
    expect(toasts).toContain('Cette FAQ vient d\'être publiée par Camille R.');
  });

  it('au retour de la dernière : « Plus aucune FAQ à publier. », une seule fois', async () => {
    usePublicationNotice.getState().setNothingLeft('faq', 'publish');
    open();
    expect(await screen.findByText('Plus aucune FAQ à publier.')).toBeTruthy();
    expect(usePublicationNotice.getState().nothingLeft.faq).toBeUndefined();
  });
});

describe('FaqEditor : relire, publier, passer au suivant (KD-73, lot 2)', () => {
  const edit = (faqId?: string) => {
    const fns = { onSaved: vi.fn(), onCancel: vi.fn(), onOpenFaq: vi.fn() };
    render(<MemoryRouter><FaqEditor faqId={faqId} {...fns} /></MemoryRouter>);
    return fns;
  };
  const question = async () => await screen.findByLabelText(/^Question/) as HTMLInputElement;

  it('« Publier et passer au suivant » : rien n\'est enregistré, la FAQ suivante s\'ouvre, jamais un article', async () => {
    back = [row('a', 'in_review'), row('b', 'published'), row('c', 'validated')];
    // La liste des FAQ a été ouverte avant que « b » soit publiée ; une suite d'articles existe aussi.
    saveSequence([{ id: 'a', status: 'in_review' }, { id: 'b', status: 'in_review' }, { id: 'c', status: 'validated' }], 'faq');
    saveSequence([{ id: 'article-1', status: 'in_review' }]);
    const { onOpenFaq, onSaved } = edit('a');
    expect((await question()).value).toBe('Q a');
    expect(await screen.findByText('FAQ 1 sur 3')).toBeTruthy();
    fireEvent.click(button('Publier et passer au suivant')!);
    await waitFor(() => expect(onOpenFaq).toHaveBeenCalledWith('c'));
    expect(onSaved).not.toHaveBeenCalled();
    expect(apiClient.patch).not.toHaveBeenCalled();
    expect(usePublicationNotice.getState().notice).toMatchObject({ kind: 'faq', articleId: 'a', title: 'Q a', previousStatus: 'in_review' });
    expect(positionOf('article-1')?.label).toBe('Article 1 sur 1');
  });

  it('précédente et suivante : bloquées tant qu\'une saisie n\'est pas enregistrée', async () => {
    back = [row('a', 'in_review'), row('b', 'in_review')];
    saveSequence([{ id: 'a', status: 'in_review' }, { id: 'b', status: 'in_review' }], 'faq');
    const { onOpenFaq } = edit('a');
    const field = await question();
    await waitFor(() => expect(button('FAQ suivante')).toBeEnabled());
    fireEvent.change(field, { target: { value: 'Autre ?' } });
    expect(button('FAQ suivante')).toBeDisabled();
    fireEvent.change(field, { target: { value: 'Q a' } });
    fireEvent.click(button('FAQ suivante')!);
    expect(onOpenFaq).toHaveBeenCalledWith('b');
  });

  it('la dernière : retour à la liste, « Plus aucune FAQ à publier. »', async () => {
    back = [row('a', 'in_review')];
    saveSequence([{ id: 'article-1', status: 'in_review' }]);
    const { onOpenFaq, onSaved } = edit('a');
    await question();
    fireEvent.click(button('Publier et passer au suivant')!);
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('a'));
    expect(onOpenFaq).not.toHaveBeenCalled();
    expect(usePublicationNotice.getState().nothingLeft).toEqual({ faq: 'publish' });
  });

  it('un texte modifié est enregistré puis publié ; publiée entre-temps par quelqu\'un d\'autre, rien ne part', async () => {
    back = [row('a', 'draft')];
    vi.mocked(apiClient.patch).mockImplementation(async (_: string, body: unknown) => { put('a', body as object); return back[0] as never; });
    const { onSaved } = edit('a');
    fireEvent.change(await question(), { target: { value: 'Corrigée ?' } });
    fireEvent.click(button('Publier')!);
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('a'));
    expect(apiClient.patch).toHaveBeenCalledWith('/faqs/a', { question: 'Corrigée ?', answer: 'Réponse.', expectedStatus: 'draft' });

    vi.mocked(apiClient.put).mockClear();
    put('a', { status: 'draft' });
    document.body.innerHTML = '';
    edit('a');
    vi.mocked(apiClient.patch).mockRejectedValueOnce(new ApiError('FAQ_ALREADY_PUBLISHED', 'Cette FAQ vient d\'être publiée par Camille R.', 409));
    fireEvent.change(await question(), { target: { value: 'Autre ?' } });
    fireEvent.click(button('Publier')!);
    await waitFor(() => expect(toasts).toContain('Cette FAQ vient d\'être publiée par Camille R. Vos modifications ne sont pas enregistrées.'));
    expect(apiClient.put).not.toHaveBeenCalled();
  });

  it('nouvelle FAQ : créée en brouillon une seule fois, même si l\'alerte interrompt la publication', async () => {
    vi.mocked(apiClient.post).mockImplementation(async () => { back = [row('neuve', 'draft', { question: 'Neuve ?', toComplete: TO_COMPLETE.toComplete })]; return back[0] as never; });
    const { onSaved } = edit();
    fireEvent.change(await question(), { target: { value: 'Neuve ?' } });
    fireEvent.change(screen.getByLabelText(/^Réponse/), { target: { value: 'Réponse.' } });
    vi.mocked(apiClient.put).mockRejectedValueOnce(new ApiError('INFO_TO_COMPLETE', 'Il reste une information à compléter.', 409));
    fireEvent.click(button('Publier')!);
    fireEvent.click(await screen.findByRole('button', { name: 'Revenir à la FAQ' }));
    expect(vi.mocked(apiClient.post).mock.calls[0][1]).not.toHaveProperty('status');
    fireEvent.click(button('Publier')!);
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('neuve'));
    expect(apiClient.post).toHaveBeenCalledTimes(1);
    expect(apiClient.patch).not.toHaveBeenCalled();
  });

  it('boutons selon l\'état ; une FAQ vide ne se publie pas', async () => {
    const buttons = async (faq: Row) => {
      document.body.innerHTML = ''; sessionStorage.clear();
      back = [faq]; edit(faq.id); await question();
      return ['Enregistrer', 'Enregistrer le brouillon', 'Envoyer en relecture', 'Remettre en relecture', 'Valider', 'Valider et passer au suivant', 'Publier', 'Publier et passer au suivant', 'Publier les modifications'].filter(n => button(n));
    };
    expect(await buttons(row('d', 'draft'))).toEqual(['Enregistrer le brouillon', 'Envoyer en relecture', 'Publier']);
    expect(await buttons(row('r', 'in_review'))).toEqual(['Enregistrer', 'Valider', 'Publier', 'Publier et passer au suivant']);
    expect(await buttons(row('v', 'validated'))).toEqual(['Enregistrer', 'Remettre en relecture', 'Publier', 'Publier et passer au suivant']);
    expect(await buttons(row('p', 'published'))).toEqual(['Enregistrer', 'Publier les modifications']);
    await buttons(row('e', 'in_review', { answer: '', missing: ['answer'] }));
    expect(button('Publier')).toBeDisabled();
    expect(button('Publier et passer au suivant')).toBeDisabled();
    expect(screen.getByText('Vide', { selector: '.badge' })).toBeTruthy();
  });

  it('enregistrer : une FAQ en relecture garde son état ; une FAQ publiée reste en ligne, même libellé que pour un article (KD-75)', async () => {
    vi.mocked(apiClient.patch).mockImplementation(async () => back[0] as never);
    back = [row('r', 'in_review')];
    edit('r');
    fireEvent.change(await question(), { target: { value: 'Relue ?' } });
    fireEvent.click(button('Enregistrer')!);
    await waitFor(() => expect(apiClient.patch).toHaveBeenCalledWith('/faqs/r', { question: 'Relue ?', answer: 'Réponse.', expectedStatus: 'in_review' }));
    document.body.innerHTML = '';
    back = [row('p', 'published')];
    edit('p');
    fireEvent.change(await question(), { target: { value: 'Corrigée ?' } });
    expect(button('Enregistrer le brouillon')).toBeNull();
    fireEvent.click(button('Enregistrer')!);
    await waitFor(() => expect(apiClient.patch).toHaveBeenLastCalledWith('/faqs/p', { question: 'Corrigée ?', answer: 'Réponse.', expectedStatus: 'published' }));
    await waitFor(() => expect(toasts).toContain('FAQ enregistrée. Elle reste publiée, avec vos modifications.'));
  });

  it('relecteur : question et réponse seulement, envoie en relecture, ne publie pas ; une FAQ publiée est en lecture seule', async () => {
    as('reviewer');
    back = [row('d', 'draft', { visibility: 'public', category_id: 'c1' })];
    vi.mocked(apiClient.patch).mockImplementation(async () => back[0] as never);
    const { onSaved } = edit('d');
    fireEvent.change(await question(), { target: { value: 'Relue ?' } });
    expect(screen.queryByLabelText('Catégorie')).toBeNull();
    expect(button('Publier')).toBeNull();
    fireEvent.click(button('Envoyer en relecture')!);
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('d'));
    expect(apiClient.patch).toHaveBeenCalledWith('/faqs/d', { question: 'Relue ?', answer: 'Réponse.', expectedStatus: 'draft' });
    expect(apiClient.put).toHaveBeenCalledWith('/faqs/d/send-to-review');
    document.body.innerHTML = '';
    back = [row('p', 'published')];
    edit('p');
    expect((await question()).readOnly).toBe(true);
    for (const n of ['Enregistrer', 'Enregistrer le brouillon', 'Publier les modifications', 'Publier']) expect(button(n)).toBeNull();
  });

  it('historique : le panneau se charge à l\'ouverture', async () => {
    back = [row('r', 'in_review')];
    edit('r');
    await question();
    const panel = document.querySelector('.faq-history') as HTMLDetailsElement;
    panel.open = true;
    fireEvent(panel, new Event('toggle'));
    expect(await screen.findByText(/a publié la FAQ sans validation/)).toBeTruthy();
    expect(document.querySelectorAll('.faq-history__entry')).toHaveLength(5);
  });

  it('historique : états et modifications mêlés, du plus récent au plus ancien (réponse réelle)', () => {
    expect(historyLines(HISTORY as never).map(l => `${l.who} ${l.text}`)).toEqual([
      'Sophie martin a annulé la publication', 'Sophie martin a publié la FAQ sans validation', 'Camille Roux a modifié la FAQ',
      'Camille Roux a envoyé la FAQ en relecture', 'Sophie martin a créé la FAQ',
    ]);
    // Une FAQ d'avant le journal des états garde sa date de création.
    expect(historyLines({ ...HISTORY, states: [] } as never).slice(-1)[0]).toMatchObject({ who: null, text: 'FAQ créée' });
  });
});
