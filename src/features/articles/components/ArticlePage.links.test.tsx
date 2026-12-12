import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../../shared/lib/apiClient', () => ({
  ApiError: class extends Error {},
  apiClient: { get: vi.fn(), getWithMeta: vi.fn(), post: vi.fn(async () => undefined), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { apiClient } from '../../../shared/lib/apiClient';
import { useAuthStore } from '../../../store/authStore';
import { ArticlePage } from './ArticlePage';

const ID = (n: number) => `0a4c5a52-0000-4000-8000-00000000000${n}`;

describe('ArticlePage : liens du texte (KD-33)', () => {
  beforeEach(() => {
    useAuthStore.setState({
      session: { user: { id: 'u1', email: 'c@test.local', role: 'advisor', onboardingDone: true, emailVerified: true }, organization: { id: 'o1', name: 'A', slug: 'a', plan: 'free', enabledModules: ['knowledge'] } },
      isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null,
    });
    vi.mocked(apiClient.get).mockResolvedValue({
      id: ID(1), title: 'Premier', status: 'published', version: 1, visibility: 'internal', updated_at: new Date().toISOString(), tags: [],
      content: { html: `<p><a href="/articles/${ID(2)}">publié</a> <a href="knowdesk://article/${ID(3)}">éditeur</a> <a href="https://exemple.fr">externe</a></p>` },
    } as never);
  });

  it('un lien vers un article l\'ouvre en lecture, jamais dans l\'éditeur ; un lien externe suit son cours', async () => {
    const onOpenArticle = vi.fn(); const onEdit = vi.fn();
    render(<ArticlePage articleId={ID(1)} onOpenArticle={onOpenArticle} onEdit={onEdit} />);
    // `fireEvent.click` rend false quand le clic a été repris par l'app.
    expect(fireEvent.click(await screen.findByRole('link', { name: 'publié' }))).toBe(false);
    expect(fireEvent.click(screen.getByRole('link', { name: 'éditeur' }))).toBe(false);
    expect(onOpenArticle.mock.calls).toEqual([[ID(2)], [ID(3)]]);
    expect(onEdit).not.toHaveBeenCalled();

    expect(fireEvent.click(screen.getByRole('link', { name: 'publié' }), { ctrlKey: true })).toBe(true);
    expect(fireEvent.click(screen.getByRole('link', { name: 'externe' }))).toBe(true);
    expect(onOpenArticle).toHaveBeenCalledTimes(2);
  });
});
