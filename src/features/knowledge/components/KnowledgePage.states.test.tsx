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
import { positionOf } from '../../articles/lib/sequence';
import { KnowledgePage } from './KnowledgePage';
// Réponses réelles du back local (KnowDesk feat/kd-73-lot1, articles-states.test.ts, 2026-12-16).
import LIST from '../../articles/components/fixtures/etats/liste.response.json';
import PUBLISHED from '../../articles/components/fixtures/etats/publication.response.json';

type Row = Record<string, unknown> & { id: string; title: string; status: string };
const row = (id: string, status: string, over: object = {}): Row => ({ ...LIST[0], review: null, id, title: `T ${id}`, status, ...over } as never);
let rows: Row[];

const as = (role: UserRole) => useAuthStore.setState({
  session: {
    user: { id: 'u1', email: 'a@fixtures.local', role, onboardingDone: true, emailVerified: true },
    organization: { id: 'o1', name: 'Org', slug: 'org', plan: 'free', enabledModules: ['knowledge'] },
  }, isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null,
});
const toasts: string[] = [];
window.__toastBus!.subscribe(ts => ts.forEach(t => { if (!toasts.includes(t.message)) toasts.push(t.message); }));

const CATS = [{ id: 'c1', name: 'Factures', parentId: null, articleCount: 0, children: [{ id: 'c2', name: 'Relevés', parentId: 'c1', articleCount: 0, children: [] }] }];
const tabs = () => within(screen.getByRole('group', { name: 'Filtrer par état' })).getAllByRole('button').map(b => b.textContent);
const menuOf = (title: string) => {
  fireEvent.click(within(screen.getByText(title).closest('tr') as HTMLElement).getByRole('button', { name: 'Actions' }));
  return screen.getAllByRole('menuitem').map(i => i.textContent);
};

describe('KnowledgePage : états et publication depuis la liste (KD-80, KD-74)', () => {
  beforeEach(() => {
    toasts.length = 0;
    sessionStorage.clear();
    usePublicationNotice.setState({ notice: null, undone: null, nothingLeft: {} });
    as('admin');
    vi.mocked(apiClient.put).mockReset();
    vi.mocked(apiClient.get).mockImplementation(async (path: string) => (path === '/articles/review'
      ? { inReview: 0, notReviewed: 0, toComplete: 0, comments: 0 } : path === '/categories' ? CATS : []) as never);
    // Comme le back : la catégorie demandée et ses sous-catégories.
    vi.mocked(apiClient.getWithMeta).mockImplementation(async (path: string) => {
      const cat = new URLSearchParams(path.split('?')[1]).get('categoryId');
      const data = rows.filter(r => !cat || r.category_id === cat || (cat === 'c1' && r.category_id === 'c2'));
      return { data, meta: { total: data.length } } as never;
    });
  });
  const open = (onOpenArticle = vi.fn()) => { render(<MemoryRouter><KnowledgePage onOpenArticle={onOpenArticle} /></MemoryRouter>); return onOpenArticle; };

  it('cinq onglets avec leur nombre : 42, 3, 31, 0, 8 ; colonne « État » ; plus de « À réviser »', async () => {
    rows = [
      ...Array.from({ length: 3 }, (_, i) => row(`d${i}`, 'draft')), ...Array.from({ length: 31 }, (_, i) => row(`r${i}`, 'in_review')),
      ...Array.from({ length: 8 }, (_, i) => row(`p${i}`, 'published', { is_stale: true })), row('z', 'archived'),
    ];
    open();
    await screen.findByText('T d0');
    expect(tabs()).toEqual(['Tous42', 'Brouillons3', 'En relecture31', 'Validés0', 'Publiés8']);
    expect(screen.getByRole('columnheader', { name: /État/ })).toBeTruthy();
    expect(screen.queryByText('Statut')).toBeNull();
    expect(screen.queryByText('À réviser')).toBeNull();
    expect(screen.queryByText('T z')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Archivés' }));
    expect(screen.getByText('T z')).toBeTruthy();
    expect(tabs()[0]).toBe('Tous42');
  });

  it('les nombres suivent la catégorie, sous-catégories comprises', async () => {
    rows = [row('a', 'draft', { category_id: 'c1' }), row('b', 'in_review', { category_id: 'c2' }), row('c', 'in_review', { category_id: null }), row('d', 'published', { category_id: 'c1' })];
    open();
    await screen.findByText('T a');
    expect(tabs()).toEqual(['Tous4', 'Brouillons1', 'En relecture2', 'Validés0', 'Publiés1']);
    const select = document.querySelector('.knowledge-list__filters-extra select') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'c1' } });
    await waitFor(() => expect(tabs()).toEqual(['Tous3', 'Brouillons1', 'En relecture1', 'Validés0', 'Publiés1']));
  });

  it('repères « Vide » et « 2 infos à compléter », commentaires (réponse réelle)', async () => {
    rows = LIST as never;
    open();
    await screen.findByText('Deux');
    const line = (t: string) => screen.getByText(t, { selector: '.knowledge-list__title' }).closest('tr') as HTMLElement;
    expect(within(line('Vide')).getByText('Vide', { selector: '.badge' })).toBeTruthy();
    expect(within(line('Deux')).getByText('2 infos à compléter')).toBeTruthy();
    expect(within(line('En ligne')).queryByText(/à compléter/)).toBeNull();
    expect(within(line('Commenté')).getByLabelText('1 commentaire')).toBeTruthy();
  });

  it('menu « … » selon l\'état et le rôle', async () => {
    const correction = { mcpDraft: { clientName: 'Claude', createdAt: '2026-12-13T10:00:00Z', createdBy: null, sourceArticle: { id: 's', title: 'S', status: 'published' }, isCorrection: true } };
    rows = [row('d', 'draft'), row('r', 'in_review'), row('v', 'validated'), row('p', 'published'), row('k', 'draft', correction)];
    open();
    await screen.findByText('T d');
    expect(menuOf('T d')).toEqual(expect.arrayContaining(['Publier', 'Envoyer en relecture']));
    fireEvent.keyDown(document, { key: 'Escape' });
    for (const t of ['T r', 'T v']) {
      const items = menuOf(t);
      expect(items).toContain('Publier');
      expect(items).not.toContain('Envoyer en relecture');
      fireEvent.keyDown(document, { key: 'Escape' });
    }
    for (const t of ['T p', 'T k']) {
      const items = menuOf(t);
      expect(items).not.toContain('Publier');
      expect(items).not.toContain('Envoyer en relecture');
      fireEvent.keyDown(document, { key: 'Escape' });
    }
  });

  it('relecteur : « Envoyer en relecture » sur un brouillon, « Publier » nulle part', async () => {
    as('reviewer');
    rows = [row('d', 'draft'), row('r', 'in_review')];
    open();
    await screen.findByText('T d');
    expect(menuOf('T d')).toEqual(['Ouvrir', 'Envoyer en relecture']);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(menuOf('T r')).toEqual(['Ouvrir']);
    expect(screen.queryByText('Publier')).toBeNull();
  });

  it('publier depuis le menu : les nombres se mettent à jour, « Annuler » est proposé ; un refus est dit', async () => {
    rows = [row('r', 'in_review'), row('e', 'in_review', { missing: ['content'] })];
    vi.mocked(apiClient.put).mockImplementationOnce(async () => {
      rows = rows.map(r => (r.id === 'r' ? { ...r, status: 'published' } : r));
      return { ...PUBLISHED, id: 'r', title: 'T r' } as never;
    });
    open();
    await screen.findByText('T r');
    menuOf('T r');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Publier' }));
    expect(await screen.findByText('Article publié : « T r »')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeTruthy();
    await waitFor(() => expect(tabs()).toEqual(['Tous2', 'Brouillons0', 'En relecture1', 'Validés0', 'Publiés1']));

    vi.mocked(apiClient.put).mockRejectedValueOnce(new ApiError('ARTICLE_EMPTY', 'Cet article ne peut pas être publié. Il manque le contenu.', 422));
    menuOf('T e');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Publier' }));
    await waitFor(() => expect(toasts).toContain('Cet article ne peut pas être publié. Il manque le contenu.'));
  });

  it('ouvrir un article garde l\'ordre et les filtres de la liste pour « le suivant »', async () => {
    rows = [
      row('a', 'in_review', { updated_at: '2026-12-01T00:00:00Z' }), row('b', 'in_review', { updated_at: '2026-12-03T00:00:00Z' }),
      row('c', 'validated', { updated_at: '2026-12-02T00:00:00Z' }), row('d', 'draft', { updated_at: '2026-12-04T00:00:00Z' }),
    ];
    const onOpen = open();
    await screen.findByText('T a');
    fireEvent.click(screen.getByText('T c'));
    expect(onOpen).toHaveBeenCalledWith('c');
    expect(positionOf('c')).toEqual({ label: 'Article 2 sur 3', previous: 'b', next: 'a' });
    fireEvent.click(screen.getByRole('button', { name: /^En relecture/ }));
    fireEvent.click(screen.getByText('T a'));
    expect(positionOf('a')).toEqual({ label: 'Article 2 sur 2', previous: 'b', next: null });
  });

  it('au retour du dernier article : « Plus aucun article à publier. », une seule fois', async () => {
    rows = [row('p', 'published')];
    usePublicationNotice.getState().setNothingLeft('article', 'publish');
    open();
    expect(await screen.findByText('Plus aucun article à publier.')).toBeTruthy();
    expect(usePublicationNotice.getState().nothingLeft.article).toBeUndefined();
  });
});
