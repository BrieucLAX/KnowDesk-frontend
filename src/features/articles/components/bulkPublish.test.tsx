import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../shared/lib/apiClient', () => {
  class ApiError extends Error { constructor(readonly code: string, message: string, readonly status: number) { super(message); } }
  return { ApiError, apiClient: { get: vi.fn(), getWithMeta: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } };
});

import { apiClient, ApiError } from '../../../shared/lib/apiClient';
import { useAuthStore } from '../../../store/authStore';
import type { UserRole } from '../../../shared/types';
import { FaqsPage } from '../../faqs/components/FaqsPage';
import { KnowledgePage } from '../../knowledge/components/KnowledgePage';
import type { BulkItem, BulkPreview } from '../api/bulkPublishApi';
import type { KindProgress, ReviewSummary } from '../api/reviewApi';
import type { ContentKind } from '../lib/contentKinds';
import { clientsSentence, draftsSentence, emptySentence, ignoredSentence, othersSentence, selectedLabel } from '../lib/bulkPublish';
import { usePublicationNotice } from '../lib/publicationNotice';
import type { ArticleStatus } from '../types';
// Réponses réelles du back local (KnowDesk feat/kd-73-lot4, tests/integration/bulk-publish.test.ts, 2026-12-16).
import ARTICLE_PREVIEW from './fixtures/lot/article-lot-apercu.response.json';
import FAQ_PREVIEW from './fixtures/lot/faq-lot-apercu.response.json';
import ARTICLE_FAILED from './fixtures/lot/article-lot-echecs.response.json';
import FAQ_FAILED from './fixtures/lot/faq-lot-echecs.response.json';
import ARTICLES from './fixtures/validation/article-liste-validation.response.json';
import FAQS from './fixtures/validation/faq-liste-validation.response.json';

/** KD-73, lot 4 : publier une sélection (KD-77) et les contenus restants (KD-78), articles et FAQ. */
type Row = Record<string, unknown> & { id: string; status: ArticleStatus };
let rows: Record<ContentKind, Row[]>;
let summary: ReviewSummary;
let preview: BulkPreview;
let publish: (items: Array<{ id: string }>) => unknown;

const NONE: KindProgress = { inReview: 0, validated: 0, incomplete: 0, empty: 0 };
const IGNORED = { published: 0, draft: 0, correction: 0, empty: 0, archived: 0, missing: 0 };
const row = (kind: ContentKind, id: string, status: ArticleStatus, over: object = {}): Row => ({
  ...(kind === 'faq' ? { ...FAQS[0], question: `T ${id}` } : { ...ARTICLES[0], title: `T ${id}` }),
  id, status, tags: [], category_id: null, missing: [], toCompleteCount: 0, stateMark: null, updated_at: '2026-12-10T10:00:00Z', ...over,
} as never);
const item = (id: string, status: BulkItem['status'], over: Partial<BulkItem> = {}): BulkItem => ({ id, title: `T ${id}`, status, isPublic: false, toComplete: false, stamp: 's'.repeat(64), ...over });
const items = (n: number, status: BulkItem['status'], publics = 0, incomplete = 0) =>
  Array.from({ length: n }, (_, i) => item(`${status}-${i}`, status, { isPublic: i < publics, toComplete: i < incomplete }));

const as = (role: UserRole) => useAuthStore.setState({
  session: {
    user: { id: 'u1', email: 'a@fixtures.local', role, onboardingDone: true, emailVerified: true },
    organization: { id: 'o1', name: 'Org', slug: 'org', plan: 'free', enabledModules: ['knowledge', 'faqs'] },
  }, isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null,
});
const toasts: string[] = [];
window.__toastBus!.subscribe(ts => ts.forEach(t => { if (!toasts.includes(t.message)) toasts.push(t.message); }));

beforeEach(() => {
  toasts.length = 0;
  sessionStorage.clear(); localStorage.clear();
  window.scrollTo = vi.fn() as never;
  usePublicationNotice.setState({ notice: null, undone: null, nothingLeft: {} });
  as('admin');
  rows = { article: [], faq: [] };
  summary = { progress: { visible: false, articles: NONE, faqs: NONE } };
  preview = { items: [], ignored: IGNORED, drafts: 0 };
  publish = sent => ({ published: sent.map(i => i.id), failed: [] });
  for (const fn of [apiClient.put, apiClient.post, apiClient.patch, apiClient.get, apiClient.getWithMeta]) vi.mocked(fn).mockReset();
  vi.mocked(apiClient.getWithMeta).mockImplementation(async (path: string) => {
    const q = new URLSearchParams(path.split('?')[1]);
    const all = rows[path.startsWith('/faqs') ? 'faq' : 'article'].filter(r => !q.get('categoryId') || r.category_id === q.get('categoryId'));
    const [page, per] = [Number(q.get('page')), Number(q.get('perPage'))];
    return { data: all.slice((page - 1) * per, page * per), meta: { total: all.length } } as never;
  });
  vi.mocked(apiClient.get).mockImplementation(async (path: string) =>
    (path === '/articles/review' ? summary : path === '/categories' ? [{ id: 'c1', name: 'Factures', children: [], parentId: null }] : []) as never);
  vi.mocked(apiClient.post).mockImplementation(async (path: string, body: unknown) =>
    (path.endsWith('/preview') ? preview : publish((body as { items: Array<{ id: string }> }).items)) as never);
});

const K = {
  article: { path: '/articles', preview: ARTICLE_PREVIEW as BulkPreview, failed: ARTICLE_FAILED, n: (n: number) => `${n} article${n > 1 ? 's' : ''}`, e: '', all: 'Sélectionner tous les articles de ce filtre', rest: 'Publier les articles restants',
    ready: 'Seulement les articles validés', every: 'Tous les articles restants', others: 'articles', none: 'Aucun article à publier' },
  faq: { path: '/faqs', preview: FAQ_PREVIEW as BulkPreview, failed: FAQ_FAILED, n: (n: number) => `${n} FAQ`, e: 'e', all: 'Sélectionner toutes les FAQ de ce filtre', rest: 'Publier les FAQ restantes',
    ready: 'Seulement les FAQ validées', every: 'Toutes les FAQ restantes', others: 'FAQ', none: 'Aucune FAQ à publier' },
} as const;

const open = (kind: ContentKind) => render(
  <MemoryRouter>{kind === 'faq' ? <FaqsPage onNewFaq={() => {}} onEditFaq={() => {}} /> : <KnowledgePage onOpenArticle={() => {}} />}</MemoryRouter>);
const button = (name: string) => screen.queryByRole('button', { name });
const check = (id: string) => fireEvent.click(within(screen.getByText(`T ${id}`).closest('tr')!).getByRole('checkbox'));
const bar = () => screen.queryByRole('region', { name: 'Actions sur sélection' });
const dialog = () => screen.findByRole('dialog');
const publishCalls = (kind: ContentKind) => vi.mocked(apiClient.post).mock.calls.filter(c => c[0] === `${K[kind].path}/bulk-publish`).map(c => (c[1] as { items: Array<{ id: string }> }).items.map(i => i.id));

describe.each(['article', 'faq'] as const)('Publier une sélection (KD-77) : %s', kind => {
  const k = K[kind];

  it('barre, confirmation avec les bons nombres (réponse réelle), publication, puis liste et bandeau relus', async () => {
    rows[kind] = k.preview.items.map(i => row(kind, i.id, i.status));
    preview = k.preview;
    open(kind);
    await screen.findByText(`T ${k.preview.items[0].id}`);
    expect(bar()).toBeNull();
    check(k.preview.items[0].id);
    expect(within(bar()!).getByText(`${k.n(1)} sélectionné${k.e}`)).toBeTruthy();
    for (const i of k.preview.items.slice(1)) check(i.id);
    expect(within(bar()!).getByText(`${k.n(4)} sélectionné${k.e}s`)).toBeTruthy();
    fireEvent.click(button('Publier la sélection')!);
    const d = await dialog();
    await within(d).findByText(`Publier ${k.n(4)} ?`);
    const lines = within(d).getAllByRole('listitem').map(li => li.textContent);
    expect(lines).toEqual([
      `${k.n(3)} validé${k.e}s par votre équipe`, `${k.n(1)} encore en relectureD`, `${k.n(1)} avec une information à compléterD`,
      `${k.n(2)} seront visibles par vos clients, les 2 autres seulement par vos conseillers`,
    ]);
    expect(d.textContent).toContain('ne peut pas être annulée');
    expect(publishCalls(kind)).toEqual([]);

    rows[kind] = rows[kind].map(r => ({ ...r, status: 'published' }));
    const reads = vi.mocked(apiClient.get).mock.calls.filter(c => c[0] === '/articles/review').length;
    const go = within(d).getByRole('button', { name: `Publier ${k.n(4)}` });
    // Double clic.
    fireEvent.click(go); fireEvent.click(go);
    await waitFor(() => expect(toasts).toContain(`${k.n(4)} publié${k.e}s.`));
    expect(publishCalls(kind)).toEqual([k.preview.items.map(i => i.id)]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(bar()).toBeNull();
    await waitFor(() => expect(screen.getAllByText('Publié', { selector: '.badge' })).toHaveLength(4));
    expect(vi.mocked(apiClient.get).mock.calls.filter(c => c[0] === '/articles/review').length).toBeGreaterThan(reads);
  });

  it('des contenus ignorés sont annoncés ; lignes à zéro absentes ; rien de publiable : bouton grisé et raison', async () => {
    rows[kind] = [row(kind, 'a', 'validated')];
    preview = { items: items(3, 'validated'), ignored: { ...IGNORED, published: 1 }, drafts: 0 };
    open(kind);
    await screen.findByText('T a');
    check('a');
    fireEvent.click(button('Publier la sélection')!);
    expect(await screen.findByText(`${k.n(3)} seront publié${k.e}s, 1 est déjà en ligne.`)).toBeTruthy();
    expect(within(await dialog()).getAllByRole('listitem')).toHaveLength(1);
    fireEvent.click(button('Annuler')!);
    expect(bar()).toBeTruthy();

    preview = { items: [], ignored: { ...IGNORED, draft: 2, empty: 1 }, drafts: 0 };
    fireEvent.click(button('Publier la sélection')!);
    expect(await screen.findByText(`${k.n(2)} sont des brouillons, 1 est vide.`)).toBeTruthy();
    expect(screen.getByRole('heading', { name: k.none })).toBeTruthy();
    expect(button('Publier')).toBeDisabled();
  });

  it('échec partiel (réponse réelle) : les publiés, puis chaque contenu resté avec sa raison', async () => {
    const ids = k.failed.ids as Record<string, string>;
    const names = Object.fromEntries(Object.entries(ids).map(([n, id]) => [id, n]));
    rows[kind] = Object.values(ids).map(id => row(kind, id, 'validated'));
    preview = { items: Object.values(ids).map(id => item(id, 'validated', { title: names[id] })), ignored: IGNORED, drafts: 0 };
    publish = () => ({ published: k.failed.published, failed: k.failed.failed });
    open(kind);
    await screen.findByText(`T ${ids.ok}`);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tout sélectionner' }));
    fireEvent.click(button('Publier la sélection')!);
    fireEvent.click(await screen.findByRole('button', { name: `Publier ${k.n(8)}` }));
    expect(await screen.findByRole('heading', { name: `${k.n(1)} publié${k.e}, 7 non publié${k.e}s` })).toBeTruthy();
    const lines = screen.getAllByRole('listitem').map(li => li.textContent);
    expect(lines).toHaveLength(7);
    expect(lines).toContain(`returned${kind === 'faq' ? 'Cette FAQ vient d\'être remise en relecture.' : 'Cet article vient d\'être remis en relecture.'}`);
    expect(toasts).toEqual([]);
    fireEvent.click(button('Fermer')!);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('une catégorie entière sur plusieurs pages : la page, puis tout le filtre ; gardée d\'une page à l\'autre', async () => {
    rows[kind] = [row(kind, 'ailleurs', 'validated'), ...Array.from({ length: 120 }, (_, i) => row(kind, `f${i}`, 'validated', { category_id: 'c1' }))];
    preview = { items: items(120, 'validated'), ignored: IGNORED, drafts: 0 };
    open(kind);
    await screen.findByText('Page 1 / 3');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'c1' } });
    await waitFor(() => expect(screen.queryByText('T ailleurs')).toBeNull());
    expect(button(k.all)).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tout sélectionner' }));
    expect(within(bar()!).getByText(`${k.n(50)} sélectionné${k.e}s`)).toBeTruthy();
    fireEvent.click(button('Suivant')!);
    expect(screen.getByText('Page 2 / 3')).toBeTruthy();
    // La page 2 n'est pas cochée, la page 1 l'est encore.
    expect(within(bar()!).getByText(`${k.n(50)} sélectionné${k.e}s`)).toBeTruthy();
    expect(button(k.all)).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tout sélectionner' }));
    expect(within(bar()!).getByText(`${k.n(100)} sélectionné${k.e}s`)).toBeTruthy();
    fireEvent.click(button(k.all)!);
    expect(within(bar()!).getByText(`${k.n(120)} sélectionné${k.e}s`)).toBeTruthy();
    expect(button(k.all)).toBeNull();
    fireEvent.click(button('Publier la sélection')!);
    expect((vi.mocked(apiClient.post).mock.calls[0][1] as { ids: string[] }).ids).toHaveLength(120);
    // 120 contenus : trois envois, l'un après l'autre.
    fireEvent.click(await screen.findByRole('button', { name: `Publier ${k.n(120)}` }));
    await waitFor(() => expect(toasts).toContain(`${k.n(120)} publié${k.e}s.`));
    expect(publishCalls(kind).map(c => c.length)).toEqual([50, 50, 20]);
  });

  it('vidée au changement d\'onglet ou de recherche, et par « Tout désélectionner » ; gardée au tri', async () => {
    rows[kind] = [row(kind, 'a', 'validated'), row(kind, 'b', 'in_review')];
    open(kind);
    await screen.findByText('T a');
    check('a');
    fireEvent.click(button('Tout désélectionner')!);
    expect(bar()).toBeNull();
    check('a');
    fireEvent.click(screen.getByRole('button', { name: /^Catégorie/, hidden: false }));
    await waitFor(() => expect(bar()).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /^Validés/ }));
    expect(bar()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Tous/ }));
    expect(bar()).toBeNull();
    check('a');
    fireEvent.change(screen.getByPlaceholderText('Filtrer la page…'), { target: { value: 'T' } });
    expect(bar()).toBeNull();
  });

  it.each(['reviewer', 'advisor'] as const)('%s : ni case, ni barre, ni bouton', async role => {
    as(role);
    summary = { progress: { visible: true, articles: { ...NONE, inReview: 2 }, faqs: { ...NONE, inReview: 2 } } };
    rows[kind] = [row(kind, 'a', 'published')];
    open(kind);
    await screen.findByText('T a');
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
    expect(screen.queryByRole('button', { name: /^Publier/ })).toBeNull();
  });
});

describe.each(['article', 'faq'] as const)('Publier les contenus restants (KD-78) : %s', kind => {
  const k = K[kind];
  const progress = (inReview: number, validated: number, empty = 0): ReviewSummary => {
    const p = { ...NONE, inReview, validated, empty };
    return { progress: { visible: inReview + validated > 0, articles: kind === 'article' ? p : NONE, faqs: kind === 'faq' ? p : NONE } };
  };
  const openDialog = async (p: BulkPreview, s: ReviewSummary) => {
    preview = p; summary = s;
    rows[kind] = [row(kind, 'a', 'in_review')];
    open(kind);
    fireEvent.click(await screen.findByRole('button', { name: k.rest }));
    const d = await dialog();
    await waitFor(() => expect(within(d).queryByText('Vérification en cours…')).toBeNull());
    return d;
  };
  const mixed = { items: [...items(12, 'validated', 5), ...items(19, 'in_review', 9, 1)], ignored: IGNORED, drafts: 3 };

  it('19 en relecture et 12 validés : « validés seulement » d\'office, nombres des deux choix, brouillons ; puis « 0 validé sur 19 »', async () => {
    const d = await openDialog(mixed, progress(19, 12));
    const [ready, every] = within(d).getAllByRole('radio') as HTMLInputElement[];
    expect([ready.checked, every.checked]).toEqual([true, false]);
    expect(ready.closest('label')!.textContent).toBe(`${k.ready} (12)5 seront visibles par vos clients. Les 19 autres ${k.others} restent en relecture.`);
    expect(every.closest('label')!.textContent).toBe(`${k.every} (31)14 seront visibles par vos clients.Dont 19 encore en relecture et 1 avec une information à compléter`);
    expect(d.textContent).toContain('Les 3 brouillons ne sont pas concernés.');
    fireEvent.click(every);
    expect(within(d).getByRole('button', { name: `Publier ${k.n(31)}` })).toBeTruthy();
    fireEvent.click(ready);
    summary = progress(19, 0);
    fireEvent.click(within(d).getByRole('button', { name: `Publier ${k.n(12)}` }));
    await waitFor(() => expect(toasts).toContain(`${k.n(12)} publié${k.e}s.`));
    expect(publishCalls(kind)[0]).toHaveLength(12);
    expect(publishCalls(kind)[0].every(id => id.startsWith('validated'))).toBe(true);
    await waitFor(() => expect(screen.getByRole('region', { name: 'Avancement de la relecture' }).textContent).toContain(`0 validé${k.e} sur 19`));
  });

  it('« tous » : 31 publiés, le bandeau disparaît, le résultat reste lisible', async () => {
    const d = await openDialog(mixed, progress(19, 12));
    fireEvent.click(within(d).getAllByRole('radio')[1]);
    summary = { progress: { visible: false, articles: NONE, faqs: NONE } };
    fireEvent.click(within(d).getByRole('button', { name: `Publier ${k.n(31)}` }));
    await waitFor(() => expect(toasts).toContain(`${k.n(31)} publié${k.e}s.`));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Avancement de la relecture' })).toBeNull());
  });

  it('aucun validé : premier choix grisé, rien de présélectionné, bouton grisé tant qu\'on n\'a pas choisi', async () => {
    const d = await openDialog({ items: items(2, 'in_review'), ignored: { ...IGNORED, empty: 1 }, drafts: 0 }, progress(3, 0, 1));
    const [ready, every] = within(d).getAllByRole('radio') as HTMLInputElement[];
    expect([ready.disabled, ready.checked, every.checked]).toEqual([true, false, false]);
    expect(within(d).getByRole('button', { name: 'Publier' })).toBeDisabled();
    expect(d.textContent).toContain(`${k.n(1)} vide ne sera pas publié${k.e}.`);
    expect(d.textContent).not.toContain('brouillon');
    fireEvent.click(every);
    expect(within(d).getByRole('button', { name: `Publier ${k.n(2)}` })).toBeEnabled();
  });

  it('tous validés : une simple confirmation', async () => {
    const d = await openDialog({ items: items(2, 'validated', 1), ignored: IGNORED, drafts: 0 }, progress(0, 2));
    expect(within(d).queryAllByRole('radio')).toEqual([]);
    expect(d.textContent).toContain(`${k.n(2)} validé${k.e}s seront publié${k.e}s. 1 sera visible par vos clients.`);
    expect(within(d).getByRole('button', { name: `Publier ${k.n(2)}` })).toBeEnabled();
  });

  it('il ne reste que des contenus vides : le dire, bouton grisé', async () => {
    const d = await openDialog({ items: [], ignored: { ...IGNORED, empty: 2 }, drafts: 0 }, progress(2, 0, 2));
    expect(d.textContent).toContain(`${k.none} pour le moment.`);
    expect(d.textContent).toContain(`${k.n(2)} vides ne seront pas publié${k.e}s.`);
    expect(within(d).getByRole('button', { name: 'Publier' })).toBeDisabled();
  });

  it('connexion coupée au deuxième envoi : ce qui est parti, ce qui est à vérifier, ce qui n\'a pas été envoyé', async () => {
    const d = await openDialog({ items: items(120, 'validated'), ignored: IGNORED, drafts: 0 }, progress(0, 120));
    let n = 0;
    publish = sent => { if (++n === 2) throw new TypeError('Failed to fetch'); return { published: sent.map(i => i.id), failed: [] }; };
    fireEvent.click(within(d).getByRole('button', { name: `Publier ${k.n(120)}` }));
    expect(await screen.findByRole('heading', { name: `${k.n(50)} publié${k.e}s, 70 non publié${k.e}s` })).toBeTruthy();
    expect(screen.getAllByText('La connexion a été interrompue : vérifiez son état dans la liste.')).toHaveLength(50);
    expect(screen.getAllByText('La publication s\'est arrêtée avant ce contenu.')).toHaveLength(20);
    expect(n).toBe(2);
  });

  it('aperçu refusé par le back : sa raison, rien à publier', async () => {
    vi.mocked(apiClient.post).mockRejectedValueOnce(new ApiError('X', 'Réessayez plus tard.', 503));
    const d = await openDialog(preview, progress(1, 0));
    expect(within(d).getByRole('alert').textContent).toBe('Réessayez plus tard.');
    expect(within(d).getAllByRole('button').map(b => b.textContent)).toEqual(['Fermer']);
  });
});

describe('Le reste (KD-73, lot 4)', () => {
  it('« Archivés » : aucune case ; un responsable publie une sélection mais ne supprime pas d\'articles', async () => {
    as('manager');
    rows.article = [row('article', 'a', 'validated'), row('article', 'z', 'archived')];
    open('article');
    await screen.findByText('T a');
    check('a');
    expect(within(bar()!).getAllByRole('button').map(b => b.textContent)).toEqual(['Tout désélectionner', 'Publier la sélection']);
    await act(async () => { fireEvent.click(button('Archivés')!); });
    expect(screen.getByText('T z')).toBeTruthy();
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
    expect(bar()).toBeNull();
  });

  it('bandeau : un bouton par type, chacun le sien', async () => {
    summary = { progress: { visible: true, articles: { ...NONE, inReview: 2 }, faqs: { ...NONE, validated: 3 } } };
    open('article');
    fireEvent.click(await screen.findByRole('button', { name: 'Publier les FAQ restantes' }));
    expect(button('Publier les articles restants')).toBeTruthy();
    expect(vi.mocked(apiClient.post).mock.calls).toEqual([['/faqs/bulk-publish/preview', { remaining: true }]]);
  });

  it('accords et singulier', () => {
    expect([selectedLabel('article', 1), selectedLabel('faq', 2)]).toEqual(['1 article sélectionné', '2 FAQ sélectionnées']);
    expect(ignoredSentence('article', 1, { ...IGNORED, published: 2, archived: 1, missing: 1, correction: 1 }))
      .toBe('1 article sera publié, 2 sont déjà en ligne, 1 est un brouillon de correction, 1 est archivé, 1 n\'existe plus.');
    expect(ignoredSentence('faq', 2, IGNORED)).toBeNull();
    expect(emptySentence('faq', 1)).toBe('1 FAQ vide ne sera pas publiée.');
    expect([draftsSentence(0), draftsSentence(1)]).toEqual([null, 'Le brouillon n\'est pas concerné.']);
    expect([othersSentence('article', 1), othersSentence('faq', 2)]).toEqual(['L\'autre article reste en relecture.', 'Les 2 autres FAQ restent en relecture.']);
    expect([clientsSentence('faq', 1, 1), clientsSentence('article', 3, 3), clientsSentence('article', 3, 0)]).toEqual(['Elle sera visible par vos clients.', 'Tous seront visibles par vos clients.', null]);
  });
});
