import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';

vi.mock('../../../shared/lib/apiClient', () => {
  class ApiError extends Error { constructor(readonly code: string, message: string, readonly status: number) { super(message); } }
  return { ApiError, apiClient: { get: vi.fn(), getWithMeta: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } };
});

import { apiClient, ApiError } from '../../../shared/lib/apiClient';
import { useAuthStore } from '../../../store/authStore';
import type { UserRole } from '../../../shared/types';
import { FaqEditor } from '../../faqs/components/FaqEditor';
import { historyLines } from '../../faqs/components/FaqHistoryPanel';
import { FaqsPage } from '../../faqs/components/FaqsPage';
import { KnowledgePage } from '../../knowledge/components/KnowledgePage';
import { progressLine, toWatchLine } from '../../knowledge/components/ReviewBanner';
import type { KindProgress, ReviewSummary } from '../api/reviewApi';
import type { ContentKind } from '../lib/contentKinds';
import { usePublicationNotice } from '../lib/publicationNotice';
import { candidatesAfter, positionOf, saveSequence } from '../lib/sequence';
import { stateMarkLabel } from '../lib/states';
import type { ArticleStatus } from '../types';
import { ArticlePage } from './ArticlePage';
import { timelineText } from './ArticleTimeline';
// Réponses réelles du back local (KnowDesk feat/kd-73-lot3, tests/integration/validation.test.ts, 2026-12-16).
import ARTICLES from './fixtures/validation/article-liste-validation.response.json';
import FAQS from './fixtures/validation/faq-liste-validation.response.json';
import ARTICLE_TAKEN from './fixtures/validation/article-deja-valide.response.json';
import FAQ_TAKEN from './fixtures/validation/faq-deja-valide.response.json';
import ARTICLE_HISTORY from './fixtures/validation/article-historique-validation.response.json';
import FAQ_HISTORY from './fixtures/validation/faq-historique-validation.response.json';
import PROGRESS from './fixtures/validation/bandeau-avancement.response.json';

/**
 * KD-73, lot 3 : valider et remettre en relecture (KD-75), bandeau d'avancement (KD-76). Les mêmes cas
 * pour un article (page de lecture) et pour une FAQ (éditeur).
 */
const MARK = { by: 'Camille R.', at: `${new Date().getFullYear()}-12-15T10:00:00Z`, mine: false };
type Row = Record<string, unknown> & { id: string; status: ArticleStatus };
const row = (kind: ContentKind, id: string, status: ArticleStatus, over: object = {}): Row => ({
  ...(kind === 'faq' ? { ...FAQS[0], question: `T ${id}`, answer: 'Texte.', answer_format: 'text', views: 0, helpful_yes: 0, helpful_no: 0 } : { ...ARTICLES[0], title: `T ${id}`, content: { html: '<p>Texte.</p>' } }),
  id, status, tags: [], category_id: null, missing: [], toComplete: [], toCompleteCount: 0, stateMark: status === 'validated' ? MARK : null, ...over,
} as never);
let back: Record<string, Row>;
let summary: ReviewSummary;

const as = (role: UserRole) => useAuthStore.setState({
  session: {
    user: { id: 'u1', email: 'a@fixtures.local', role, onboardingDone: true, emailVerified: true },
    organization: { id: 'o1', name: 'Org', slug: 'org', plan: 'free', enabledModules: ['knowledge', 'faqs'] },
  }, isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null,
});
const toasts: string[] = [];
window.__toastBus!.subscribe(ts => ts.forEach(t => { if (!toasts.includes(t.message)) toasts.push(t.message); }));
const button = (name: string) => screen.queryByRole('button', { name });
const NONE: KindProgress = { inReview: 0, validated: 0, incomplete: 0, empty: 0 };

beforeEach(() => {
  toasts.length = 0;
  sessionStorage.clear();
  window.scrollTo = vi.fn() as never;
  usePublicationNotice.setState({ notice: null, undone: null, nothingLeft: {} });
  as('reviewer');
  back = {};
  summary = { inReview: 0, toComplete: 0, progress: { visible: false, articles: NONE, faqs: NONE } };
  for (const fn of [apiClient.put, apiClient.post, apiClient.patch, apiClient.get, apiClient.getWithMeta]) vi.mocked(fn).mockReset();
  vi.mocked(apiClient.getWithMeta).mockImplementation(async (path: string) => {
    const status = new URLSearchParams(path.split('?')[1]).get('status');
    const data = Object.values(back).filter(r => !status || r.status === status);
    return { data, meta: { total: data.length } } as never;
  });
  vi.mocked(apiClient.get).mockImplementation(async (path: string) => {
    if (path === '/articles/review') return summary as never;
    const [, kind, id, rest] = path.split('?')[0].split('/');
    if (rest || (kind !== 'articles' && kind !== 'faqs') || !id) return [] as never;
    if (!back[id]) throw new ApiError('NOT_FOUND', 'Introuvable.', 404);
    return back[id] as never;
  });
  vi.mocked(apiClient.put).mockImplementation(async (path: string) => {
    const [, , id, action] = path.split('/');
    const status: ArticleStatus = action === 'validate' ? 'validated' : action === 'publish' ? 'published' : 'in_review';
    back[id] = { ...back[id], status, stateMark: status === 'in_review' ? null : { ...MARK, mine: true } };
    return back[id] as never;
  });
  vi.mocked(apiClient.post).mockResolvedValue(undefined as never);
  // Le back remet « En relecture » un contenu validé dont le texte change.
  vi.mocked(apiClient.patch).mockImplementation(async (path: string, body: unknown) => {
    const id = path.split('/')[2];
    const { expectedStatus: _, ...fields } = body as Record<string, unknown>;
    back[id] = { ...back[id], ...fields, ...(back[id].status === 'validated' && { status: 'in_review', stateMark: null }) };
    return back[id] as never;
  });
});

const FOR = {
  article: { taken: ARTICLE_TAKEN, code: 'ARTICLE_ALREADY_VALIDATED', unit: 'Article', validated: 'Article validé', returned: 'Article remis en relecture.', none: 'Plus aucun article en relecture.', backTo: 'Revenir à l\'article', path: '/articles',
    note: 'L\'article passera « Validé ». Une personne habilitée le publiera.', already: 'Déjà validé par votre équipe.' },
  faq: { taken: FAQ_TAKEN, code: 'FAQ_ALREADY_VALIDATED', unit: 'FAQ', validated: 'FAQ validée', returned: 'FAQ remise en relecture.', none: 'Plus aucune FAQ en relecture.', backTo: 'Revenir à la FAQ', path: '/faqs',
    note: 'La FAQ passera « Validé ». Une personne habilitée la publiera.', already: 'Déjà validée par votre équipe.' },
} as const;

async function open(kind: ContentKind, id: string) {
  const onNext = vi.fn();
  const onList = vi.fn();
  const view = kind === 'faq'
    ? render(<MemoryRouter><FaqEditor faqId={id} onOpenFaq={onNext} onSaved={onList} onCancel={() => {}} /></MemoryRouter>)
    : render(<ArticlePage articleId={id} onOpenArticle={onNext} onBackToList={onList} />);
  if (kind === 'faq') await waitFor(() => expect(screen.getByLabelText(/^Question/)).toHaveProperty('value', `T ${id}`));
  else await screen.findByText(`T ${id}`, { selector: 'h1' });
  return { onNext, onList, view };
}
const state = (label: string) => screen.findByText(label, { selector: '.badge' });

describe.each(['article', 'faq'] as const)('Valider et remettre en relecture (KD-75) : %s', kind => {
  const k = FOR[kind];
  const sequence = (...items: Array<[string, ArticleStatus]>) => {
    for (const [id, s] of items) back[id] = row(kind, id, s);
    saveSequence(items.map(([id, status]) => ({ id, status })), kind);
  };

  it('relecteur : « Valider » laisse sur la page, sans mettre en ligne ; puis « Remettre en relecture »', async () => {
    sequence(['a', 'in_review']);
    const { onNext, onList } = await open(kind, 'a');
    expect(screen.getByText(new RegExp(k.note))).toBeTruthy();
    expect(button('Publier')).toBeNull();
    fireEvent.click(button('Valider')!);
    await state('Validé');
    expect(apiClient.put).toHaveBeenCalledWith(`${k.path}/a/validate`, { acceptIncomplete: false });
    expect(toasts).toContain(`${k.validated}.`);
    expect(screen.getByText('Camille R., le 15 déc.')).toBeTruthy();
    expect(screen.getByText(new RegExp(k.already))).toBeTruthy();
    expect([onNext.mock.calls, onList.mock.calls]).toEqual([[], []]);
    expect(button('Valider')).toBeNull();
    fireEvent.click(button('Remettre en relecture')!);
    await state('En relecture');
    expect(apiClient.put).toHaveBeenLastCalledWith(`${k.path}/a/return-to-review`);
    expect(toasts).toContain(k.returned);
  });

  it('« Valider et passer au suivant » : le prochain en relecture seulement, ceux qui ont été sautés compris', async () => {
    sequence(['a', 'in_review'], ['v', 'validated'], ['b', 'in_review'], ['c', 'in_review'], ['d', 'draft']);
    const { onNext } = await open(kind, 'b');
    expect(await screen.findByText(`${k.unit} 2 sur 3`)).toBeTruthy();
    back.c = row(kind, 'c', 'validated'); // validé par quelqu'un d'autre entre-temps
    fireEvent.click(button('Valider et passer au suivant')!);
    await waitFor(() => expect(onNext).toHaveBeenCalledWith('a'));
  });

  it('au dernier : retour à la liste, « Plus aucun … en relecture. »', async () => {
    sequence(['a', 'in_review'], ['v', 'validated']);
    const { onNext, onList, view } = await open(kind, 'a');
    fireEvent.click(button('Valider et passer au suivant')!);
    await waitFor(() => expect(onList).toHaveBeenCalled());
    expect(onNext).not.toHaveBeenCalled();
    view.unmount();
    render(<MemoryRouter>{kind === 'faq' ? <FaqsPage onNewFaq={() => {}} onEditFaq={() => {}} /> : <KnowledgePage onOpenArticle={() => {}} />}</MemoryRouter>);
    expect(await screen.findByText(k.none)).toBeTruthy();
  });

  it('administrateur : « Valider » discret à côté de « Publier » ; la position compte aussi les validés', async () => {
    as('admin');
    sequence(['a', 'in_review'], ['v', 'validated']);
    await open(kind, 'a');
    expect(await screen.findByText(`${k.unit} 1 sur 2`)).toBeTruthy();
    expect(button('Valider')!.className).toContain('ghost');
    expect(button('Publier et passer au suivant')!.className).toContain('primary');
    expect(button('Valider et passer au suivant')).toBeNull();
    expect(screen.getByText(/Publier vaut validation\./)).toBeTruthy();
  });

  it('contenu validé : « Remettre en relecture » pour qui a validé et qui publie, pas pour un autre relecteur', async () => {
    const shown = async (role: UserRole, mine: boolean) => {
      as(role);
      back.v = row(kind, 'v', 'validated', { stateMark: { ...MARK, mine } });
      const { view } = await open(kind, 'v');
      const yes = !!button('Remettre en relecture');
      expect(button('Valider')).toBeNull();
      view.unmount();
      return yes;
    };
    expect([await shown('reviewer', true), await shown('reviewer', false), await shown('manager', false), await shown('admin', false)]).toEqual([true, false, true, true]);
  });

  it('information à compléter : même alerte que pour publier, avec « Valider quand même »', async () => {
    back.a = row(kind, 'a', 'in_review', { toComplete: [{ section: null, text: 'Délai' }] });
    await open(kind, 'a');
    vi.mocked(apiClient.put).mockRejectedValueOnce(new ApiError('INFO_TO_COMPLETE', '…', 409));
    fireEvent.click(button('Valider')!);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Délai')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: k.backTo })).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: 'Publier quand même' })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Valider quand même' }));
    await state('Validé');
    expect(apiClient.put).toHaveBeenLastCalledWith(`${k.path}/a/validate`, { acceptIncomplete: true });
  });

  it('validé au même moment par quelqu\'un d\'autre : le message du back, et l\'écran se relit', async () => {
    back.a = row(kind, 'a', 'in_review');
    await open(kind, 'a');
    vi.mocked(apiClient.put).mockImplementationOnce(async () => {
      back.a = row(kind, 'a', 'validated');
      throw new ApiError(k.code, k.taken.error.message, 409);
    });
    fireEvent.click(button('Valider')!);
    await state('Validé');
    expect(k.taken.error.message).toMatch(kind === 'faq' ? /^Cette FAQ vient d'être validée par / : /^Cet article vient d'être validé par /);
    expect(toasts).toContain(k.taken.error.message);
  });

  it('vide : « Valider » est grisé, et ce qui manque est dit', async () => {
    back.a = row(kind, 'a', 'in_review', kind === 'faq' ? { answer: '', missing: ['answer'] } : { content: { html: '' }, missing: ['content'] });
    await open(kind, 'a');
    expect(button('Valider')).toBeDisabled();
    expect(button('Valider et passer au suivant')).toBeDisabled();
    if (kind === 'article') expect(screen.getByText('Il manque le contenu. Complétez l\'article avant de le valider.')).toBeTruthy();
    expect(screen.getByText('Vide', { selector: '.badge' }).getAttribute('title')).toBe(kind === 'faq' ? 'Il manque la réponse.' : 'Il manque le contenu.');
  });
});

describe('FAQ : une saisie non enregistrée (KD-75)', () => {
  const type = (value: string) => fireEvent.change(screen.getByLabelText(/^Question/), { target: { value } });

  it('« Valider » l\'enregistre d\'abord, comme « Publier » ; refusée, rien n\'est validé', async () => {
    back.a = row('faq', 'a', 'in_review');
    await open('faq', 'a');
    type('Corrigée ?');
    vi.mocked(apiClient.patch).mockRejectedValueOnce(new ApiError('NETWORK', 'Réseau.', 500));
    fireEvent.click(button('Valider')!);
    await waitFor(() => expect(toasts).toContain('Réseau.'));
    expect(apiClient.put).not.toHaveBeenCalled();
    fireEvent.click(button('Valider')!);
    await state('Validé');
    expect(apiClient.patch).toHaveBeenLastCalledWith('/faqs/a', { question: 'Corrigée ?', answer: 'Texte.', expectedStatus: 'in_review' });
  });

  it('FAQ validée modifiée : « Enregistrer » et « Remettre en relecture » le disent, sans second appel', async () => {
    const texts = 'FAQ enregistrée. Elle a changé depuis sa validation : elle est de nouveau « En relecture ».';
    for (const name of ['Enregistrer', 'Remettre en relecture']) {
      toasts.length = 0;
      back.v = row('faq', 'v', 'validated', { stateMark: { ...MARK, mine: true } });
      const { view } = await open('faq', 'v');
      type('Corrigée ?');
      fireEvent.click(button(name)!);
      await waitFor(() => expect(toasts).toContain(texts));
      expect(apiClient.put).not.toHaveBeenCalled();
      view.unmount();
    }
  });
});

describe('Article validé modifié sur place par un relecteur', () => {
  it('le message dit le retour en relecture', async () => {
    back.v = row('article', 'v', 'validated');
    await open('article', 'v');
    fireEvent.click(button('Modifier cet article')!);
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Autre' } });
    fireEvent.click(button('Enregistrer')!);
    await waitFor(() => expect(toasts).toContain('Article enregistré. Il a changé depuis sa validation : il est de nouveau « En relecture ».'));
    await state('En relecture');
  });
});

describe('Qui, quand, historique (réponses réelles)', () => {
  it('« Mis à jour » a une date sur la page de lecture', async () => {
    back.a = row('article', 'a', 'published', { updated_at: new Date(Date.now() - 3 * 86_400_000).toISOString() });
    await open('article', 'a');
    expect(screen.getByText('Mis à jour il y a 3 jours')).toBeTruthy();
  });

  it.each([['Articles', ARTICLES], ['FAQ', FAQS]] as const)('liste %s : sous l\'état, la personne et la date ; rien sans trace', async (name, list) => {
    as('admin');
    back = Object.fromEntries(list.map((r, i) => [r.id, { ...r, [name === 'FAQ' ? 'question' : 'title']: `L${i}` } as never]));
    render(<MemoryRouter>{name === 'FAQ' ? <FaqsPage onNewFaq={() => {}} onEditFaq={() => {}} /> : <KnowledgePage onOpenArticle={() => {}} />}</MemoryRouter>);
    for (const [i, r] of list.entries()) {
      const line = (await screen.findByText(`L${i}`)).closest('tr') as HTMLElement;
      expect(line.querySelector('.state-mark')?.textContent ?? null).toBe(r.stateMark ? stateMarkLabel(r.stateMark) : null);
    }
    expect(document.querySelectorAll('.state-mark')).toHaveLength(2);
  });

  it('« Camille R., le 15 déc. » ; l\'année si elle a changé ; un nom inconnu commence par une majuscule', () => {
    const now = new Date('2026-12-16T10:00:00Z');
    expect(stateMarkLabel({ by: 'Camille R.', at: '2026-12-15T10:00:00Z', mine: false }, now)).toBe('Camille R., le 15 déc.');
    expect(stateMarkLabel({ by: 'un membre de l\'équipe', at: '2025-12-15T10:00:00Z', mine: false }, now)).toBe('Un membre de l\'équipe, le 15 déc. 2025');
  });

  it('historique : « Validé par », « Remis en relecture par », et la raison après une modification', () => {
    expect(ARTICLE_HISTORY.map(e => timelineText(e as never))).toEqual([
      'Remis en relecture par Sophie Martin : modifié après la validation (titre, texte)', 'Validé par Camille Roux',
      'Remis en relecture par Sophie Martin', 'Validé par Camille Roux',
    ]);
    expect(historyLines(FAQ_HISTORY as never).filter(l => l.text !== 'a modifié la FAQ').slice(0, 4).map(l => `${l.who} ${l.text}`)).toEqual([
      'Sophie Martin a remis la FAQ en relecture en la modifiant après sa validation (question, réponse)', 'Camille Roux a validé la FAQ',
      'Sophie Martin a remis la FAQ en relecture', 'Camille Roux a validé la FAQ',
    ]);
  });
});

describe('La suite d\'un relecteur', () => {
  it('parmi les contenus en relecture ; sur un contenu validé, ce qu\'il reste et les plus proches', () => {
    saveSequence([{ id: 'a', status: 'in_review' }, { id: 'v', status: 'validated' }, { id: 'b', status: 'in_review' }, { id: 'd', status: 'draft' }]);
    expect(positionOf('b', 'article', 'review')).toEqual({ label: 'Article 2 sur 2', previous: 'a', next: null });
    expect(positionOf('v', 'article', 'review')).toEqual({ label: '2 en relecture', previous: 'a', next: 'b' });
    expect(positionOf('v')).toEqual({ label: 'Article 2 sur 3', previous: 'a', next: 'b' });
    expect(positionOf('d', 'article', 'review')?.label).toBe('Brouillon 1 sur 1');
    expect(candidatesAfter('b', 'article', 'review')).toEqual(['a']);
  });
});

describe('Bandeau d\'avancement (KD-76)', () => {
  const p = (inReview: number, validated: number, over: Partial<KindProgress> = {}): KindProgress => ({ ...NONE, inReview, validated, ...over });
  const line = (kind: ContentKind, x: KindProgress) => { const l = progressLine(kind, x); return l && `${l.left} · ${l.validated} · ${l.inReview}`; };
  const banner = () => screen.findByRole('region', { name: 'Avancement de la relecture' });
  function Where() { const l = useLocation(); return <output aria-label="adresse">{l.pathname}{l.search}</output>; }
  const page = (kind: ContentKind) => render(
    <MemoryRouter initialEntries={[kind === 'faq' ? '/faqs' : '/knowledge']}>
      {kind === 'faq' ? <FaqsPage onNewFaq={() => {}} onEditFaq={() => {}} /> : <KnowledgePage onOpenArticle={() => {}} />}<Where />
    </MemoryRouter>);

  it('les lignes, au mot près, et ce qui est à regarder', () => {
    expect(line('article', p(19, 12))).toBe('31 articles restent à publier · 12 validés sur 31 · 19 en relecture');
    expect(line('article', p(18, 13))).toBe('31 articles restent à publier · 13 validés sur 31 · 18 en relecture');
    expect(line('faq', p(8, 4))).toBe('12 FAQ restent à publier · 4 validées sur 12 · 8 en relecture');
    expect([line('article', p(1, 0)), line('faq', p(0, 1)), line('faq', NONE)]).toEqual([
      '1 article reste à publier · 0 validé sur 1 · 1 en relecture', '1 FAQ reste à publier · 1 validée sur 1 · 0 en relecture', null,
    ]);
    expect(toWatchLine({ articles: p(3, 0, { incomplete: 1, empty: 2 }), faqs: p(2, 0, { incomplete: 2, empty: 1 }) })).toBe(
      'À regarder avant de publier : 1 article avec une information à compléter, 2 articles vides, 2 FAQ avec une information à compléter, 1 FAQ vide.');
    expect(toWatchLine({ articles: p(3, 0), faqs: NONE })).toBeNull();
  });

  it.each(['article', 'faq'] as const)('identique sur les deux pages (%s) : une ligne et une barre par type (réponse réelle)', async kind => {
    summary = PROGRESS;
    page(kind);
    const b = await banner();
    expect(b.textContent).toContain('3 articles restent à publier · 1 validé sur 3 · 2 en relecture');
    expect(b.textContent).toContain('2 FAQ restent à publier · 1 validée sur 2 · 1 en relecture');
    expect(within(b).getAllByRole('progressbar').map(x => [x.getAttribute('aria-valuenow'), x.getAttribute('aria-valuemax')])).toEqual([['1', '3'], ['1', '2']]);
    // Un relecteur ne peut pas ouvrir la base.
    expect(within(b).getAllByRole('button').map(x => x.textContent)).toEqual(['Voir les 2 articles en relecture', 'Voir la FAQ en relecture']);
  });

  it('les boutons ouvrent l\'onglet « En relecture » de la bonne page ; masqués s\'il n\'y en a aucun', async () => {
    summary = { inReview: 1, toComplete: 0, progress: { visible: true, articles: p(0, 3), faqs: p(8, 4) } };
    back = { a: row('article', 'a', 'in_review') };
    const view = page('article');
    const b = await banner();
    expect(within(b).queryByRole('button', { name: /articles? en relecture/ })).toBeNull();
    fireEvent.click(within(b).getByRole('button', { name: 'Voir les 8 FAQ en relecture' }));
    expect(screen.getByLabelText('adresse').textContent).toBe('/faqs?relecture=1');
    view.unmount();
    back = { f: row('faq', 'f', 'in_review'), g: row('faq', 'g', 'draft') };
    page('faq');
    await screen.findByText('T g');
    fireEvent.change(screen.getByLabelText('Filtrer les FAQ'), { target: { value: 'T' } });
    fireEvent.click(within(await banner()).getByRole('button', { name: 'Voir les 8 FAQ en relecture' }));
    await waitFor(() => expect(screen.queryByText('T g')).toBeNull());
    expect(screen.getByLabelText('Filtrer les FAQ')).toHaveProperty('value', '');
  });

  it('un seul type : une seule ligne ; `visible` faux, ou un back d\'avant : pas de bandeau', async () => {
    summary = { inReview: 1, toComplete: 0, progress: { visible: true, articles: p(1, 0), faqs: NONE } };
    const view = page('article');
    expect(within(await banner()).getAllByRole('progressbar')).toHaveLength(1);
    view.unmount();
    for (const none of [{ inReview: 3, toComplete: 0 }, { inReview: 0, toComplete: 0, progress: { visible: false, articles: p(2, 0), faqs: NONE } }]) {
      summary = none;
      const v = page('faq');
      await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/articles/review'));
      await screen.findByText('Aucune FAQ pour l\'instant');
      expect(screen.queryByRole('region', { name: 'Avancement de la relecture' })).toBeNull();
      v.unmount();
    }
  });
});
