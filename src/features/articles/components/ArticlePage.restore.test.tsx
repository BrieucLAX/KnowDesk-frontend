import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import type { UserRole } from '../../../shared/types';

vi.mock('../../../shared/lib/apiClient', () => ({
  ApiError: class extends Error {},
  apiClient: { get: vi.fn(), getWithMeta: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { apiClient } from '../../../shared/lib/apiClient';
import { useAuthStore } from '../../../store/authStore';
import { ToastContainer } from '../../../shared/components/ui/ToastContainer';
import { ArticlePage } from './ArticlePage';

const ID = '0a4c5a52-0000-4000-8000-000000000001';
const LIST = `/articles/${ID}/versions`;
const restores = () => vi.mocked(apiClient.post).mock.calls.map(c => c[0]).filter(p => p.includes('/restore'));

describe('ArticlePage : restaurer une version', () => {
  let article: Record<string, unknown>;
  let versions: unknown[];

  const show = async (role: UserRole) => {
    useAuthStore.setState({
      session: { user: { id: 'u1', email: 'c@test.local', role, onboardingDone: true, emailVerified: true }, organization: { id: 'o1', name: 'A', slug: 'a', plan: 'free', enabledModules: ['knowledge'] } },
      isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null,
    });
    render(<><ArticlePage articleId={ID} /><ToastContainer /></>);
    await screen.findByText('Texte actuel');
  };
  const openHistory = async () => fireEvent.click(await screen.findByRole('button', { name: /Historique des versions/ }));

  beforeEach(() => {
    vi.clearAllMocks();
    // Formes de `GET /articles/:id` (sans les versions) et de `GET /articles/:id/versions`.
    article = { id: ID, title: 'Livraison', status: 'published', version: 3, visibility: 'internal', updated_at: new Date().toISOString(), tags: [], content: { html: '<p>Texte actuel</p>' } };
    versions = [2, 1].map(version => ({ id: `v${version}`, version, title: 'Livraison', summary: null, created_at: '2026-11-12T10:00:00Z', author_email: 'sophie@test.local' }));
    vi.mocked(apiClient.get).mockImplementation(async path => {
      if (path === `/articles/${ID}`) return article as never;
      if (path === LIST) return versions as never;
      throw new Error(`inattendu : ${path}`);
    });
    vi.mocked(apiClient.post).mockImplementation(async path => {
      if (path.endsWith('/restore')) {
        article = { ...article, version: 4, status: 'draft', content: { html: '<p>Texte d\'avant</p>' } };
        versions = [{ ...(versions[0] as object), id: 'v3', version: 3, summary: 'Restauration depuis v1' }, ...versions];
      }
      return undefined as never;
    });
  });

  it.each<UserRole>(['admin', 'manager'])('%s : après confirmation, la bonne version du bon article ; texte et historique relus', async role => {
    await show(role);
    await openHistory();
    fireEvent.click(screen.getByRole('button', { name: 'Restaurer la version 1' }));
    const dialog = await screen.findByRole('dialog', { name: 'Restaurer la version 1 ?' });
    expect(dialog).toHaveTextContent('repasse en brouillon : vos conseillers ne le voient plus');
    expect(restores()).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Restaurer' }));
    expect(await screen.findByText('Texte d\'avant')).toBeInTheDocument();
    expect(restores()).toEqual([`/articles/${ID}/versions/1/restore`]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Brouillon', { selector: '.badge' })).toBeInTheDocument();
    await openHistory();
    expect(await screen.findByText('Restauration depuis v1')).toBeInTheDocument();
  });

  it('« Annuler » : rien n\'est envoyé', async () => {
    await show('admin');
    await openHistory();
    fireEvent.click(screen.getByRole('button', { name: 'Restaurer la version 2' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(restores()).toEqual([]);
  });

  it('échec : le message du back, et l\'article reste en l\'état', async () => {
    await show('admin');
    await openHistory();
    vi.mocked(apiClient.post).mockRejectedValue(new Error('Version 2 introuvable.'));
    fireEvent.click(screen.getByRole('button', { name: 'Restaurer la version 2' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restaurer' }));
    expect(await screen.findByText('Version 2 introuvable.')).toBeInTheDocument();
    expect(screen.getByText('Texte actuel')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each<UserRole>(['advisor', 'reviewer'])('%s : ni historique, ni appel', async role => {
    await show(role);
    expect(screen.queryByRole('button', { name: /Historique des versions/ })).toBeNull();
    expect(vi.mocked(apiClient.get).mock.calls.map(c => c[0])).not.toContain(LIST);
  });

  it('historique illisible : l\'article se lit quand même', async () => {
    const get = vi.mocked(apiClient.get).getMockImplementation()!;
    vi.mocked(apiClient.get).mockImplementation(async path => { if (path === LIST) throw new TypeError('x'); return get(path); });
    await show('admin');
    await waitFor(() => expect(vi.mocked(apiClient.get).mock.calls.map(c => c[0])).toContain(LIST));
    expect(screen.queryByRole('button', { name: /Historique des versions/ })).toBeNull();
  });
});
