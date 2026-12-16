import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../../../shared/lib/apiClient', () => {
  class ApiError extends Error { constructor(readonly code: string, message: string, readonly status: number) { super(message); } }
  return { ApiError, apiClient: { get: vi.fn(), getWithMeta: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } };
});
// L'éditeur de texte lui-même n'est pas l'objet de ces tests : un champ simple rend le HTML saisi.
vi.mock('./RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea aria-label="Contenu" value={value} onChange={e => onChange(e.target.value)} />
  ),
}));

import { apiClient, ApiError } from '../../../shared/lib/apiClient';
import { useAuthStore } from '../../../store/authStore';
import { usePublicationNotice } from '../../articles/lib/publicationNotice';
import { ArticleEditor } from './ArticleEditor';
import TO_COMPLETE from '../../articles/components/fixtures/etats/article-info-a-completer.response.json';
import PUBLISHED from '../../articles/components/fixtures/etats/publication.response.json';

const CATS = [{ id: 'c1', name: 'Factures', children: [] }];
let article: Record<string, unknown>;
const button = (name: string) => screen.queryByRole('button', { name });
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('ArticleEditor : publier et envoyer en relecture (KD-74, KD-80)', () => {
  beforeEach(() => {
    usePublicationNotice.setState({ notice: null, undone: null, nothingLeft: {} });
    useAuthStore.setState({
      session: {
        user: { id: 'u1', email: 'a@fixtures.local', role: 'admin', onboardingDone: true, emailVerified: true },
        organization: { id: 'o1', name: 'Org', slug: 'org', plan: 'free', enabledModules: ['knowledge'] },
      }, isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null,
    });
    for (const fn of [apiClient.put, apiClient.post, apiClient.patch]) vi.mocked(fn).mockReset();
    article = { ...TO_COMPLETE, id: 'a', title: 'Titre', category_id: 'c1', content: { html: '<p>Texte.</p>' }, toComplete: [] };
    vi.mocked(apiClient.get).mockImplementation(async (path: string) => (path === '/categories' ? CATS : path.startsWith('/articles/') && !path.includes('versions') ? article : []) as never);
    vi.mocked(apiClient.post).mockResolvedValue({ id: 'neuf', status: 'draft' } as never);
    vi.mocked(apiClient.patch).mockResolvedValue({} as never);
    vi.mocked(apiClient.put).mockResolvedValue({ ...PUBLISHED, id: 'neuf' } as never);
  });

  const fill = async () => {
    await screen.findByRole('option', { name: 'Factures' });
    type('Titre de l\'article', 'Nouveau');
    type('Contenu', '<p>Texte.</p>');
    fireEvent.change(screen.getByRole('combobox', { name: /Catégorie/ }), { target: { value: 'c1' } });
  };

  it('nouvel article : créé en brouillon, puis publié ; « Annuler » est proposé', async () => {
    const onSaved = vi.fn();
    render(<ArticleEditor onSaved={onSaved} onCancel={() => {}} />);
    await fill();
    fireEvent.click(button('Publier l\'article')!);
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('neuf'));
    const created = vi.mocked(apiClient.post).mock.calls[0][1] as Record<string, unknown>;
    expect(created).toMatchObject({ title: 'Nouveau', categoryId: 'c1' });
    expect(created).not.toHaveProperty('status');
    expect(created).not.toHaveProperty('expectedStatus');
    expect(apiClient.put).toHaveBeenCalledWith('/articles/neuf/publish', { expectedStatus: 'draft', acceptIncomplete: false, summary: 'Publication' });
    expect(usePublicationNotice.getState().notice).toMatchObject({ articleId: 'neuf' });
  });

  it('nouvel article à compléter : « Revenir à l\'article » garde le brouillon ; publier ensuite ne le crée pas deux fois', async () => {
    const onSaved = vi.fn();
    vi.mocked(apiClient.put).mockRejectedValueOnce(new ApiError('INFO_TO_COMPLETE', '…', 409));
    article = { ...TO_COMPLETE, id: 'neuf' };
    render(<ArticleEditor onSaved={onSaved} onCancel={() => {}} />);
    await fill();
    fireEvent.click(button('Publier l\'article')!);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revenir à l\'article' }));
    expect(onSaved).not.toHaveBeenCalled();
    fireEvent.click(button('Publier l\'article')!);
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('neuf'));
    expect(apiClient.post).toHaveBeenCalledTimes(1);
    expect(apiClient.patch).toHaveBeenCalledWith('/articles/neuf', expect.objectContaining({ expectedStatus: 'draft' }));
  });

  it('« Envoyer en relecture » : enregistre puis envoie ; refusé sans titre ni contenu, sans appel ; la catégorie n\'est pas exigée', async () => {
    const onSaved = vi.fn();
    render(<ArticleEditor onSaved={onSaved} onCancel={() => {}} />);
    await screen.findByRole('option', { name: 'Factures' });
    fireEvent.click(button('Envoyer en relecture')!);
    expect(await screen.findByText('Le titre est requis pour envoyer en relecture.')).toBeTruthy();
    expect(screen.getByText('Le contenu ne peut pas être vide.')).toBeTruthy();
    expect(apiClient.post).not.toHaveBeenCalled();
    type('Titre de l\'article', 'Nouveau');
    type('Contenu', '<p>Texte.</p>');
    fireEvent.click(button('Envoyer en relecture')!);
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('neuf'));
    expect(apiClient.put).toHaveBeenCalledWith('/articles/neuf/send-to-review');
  });

  it('en relecture : « Publier l\'article » mais plus « Envoyer en relecture » ; publié : « Publier les modifications »', async () => {
    const { unmount } = render(<ArticleEditor articleId="a" onSaved={() => {}} onCancel={() => {}} />);
    await waitFor(() => expect(screen.getByLabelText('Titre de l\'article')).toHaveProperty('value', 'Titre'));
    expect(button('Publier l\'article')).toBeTruthy();
    expect(button('Envoyer en relecture')).toBeNull();
    unmount();
    article = { ...article, status: 'published' };
    render(<ArticleEditor articleId="a" onSaved={() => {}} onCancel={() => {}} />);
    expect(await screen.findByRole('button', { name: 'Publier les modifications' })).toBeTruthy();
    // Un article en ligne n'est pas un brouillon (KD-73, lot 4).
    expect([!!button('Enregistrer'), button('Enregistrer le brouillon')]).toEqual([true, null]);
    expect(button('Envoyer en relecture')).toBeNull();
  });

  it('brouillon « [Correction] » : ni l\'un ni l\'autre', async () => {
    article = { ...article, status: 'draft', mcpDraft: { clientName: 'Claude', createdAt: '2026-12-13T10:00:00Z', createdBy: null, sourceArticle: null, isCorrection: true } };
    render(<ArticleEditor articleId="a" onSaved={() => {}} onCancel={() => {}} />);
    await waitFor(() => expect(screen.getByLabelText('Titre de l\'article')).toHaveProperty('value', 'Titre'));
    expect(button('Publier l\'article')).toBeNull();
    expect(button('Envoyer en relecture')).toBeNull();
    expect(button('Enregistrer le brouillon')).toBeTruthy();
  });
});
