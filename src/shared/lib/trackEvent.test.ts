import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./apiClient', () => ({ apiClient: { post: vi.fn(async () => undefined) } }));

import { apiClient } from './apiClient';
import { trackEvent } from './trackEvent';
import { useAuthStore } from '../../store/authStore';
import type { AuthSession } from '../../features/auth/types';

const sessionWith = (enabledModules: string[]) => useAuthStore.setState({
  session: { user: { id: 'u', email: 'c@test.local', role: 'advisor', onboardingDone: true, emailVerified: true }, organization: { id: 'o', name: 'A', slug: 'a', plan: 'free', enabledModules } } as AuthSession,
});
const sent = () => vi.mocked(apiClient.post).mock.calls.map(([, body]) => (body as { type: string }).type);

describe('trackEvent : même règle que le back (KD-36)', () => {
  beforeEach(() => { vi.mocked(apiClient.post).mockClear(); });

  it.each([
    [['knowledge'],              ['article.view']],
    [['knowledge', 'analytics_collect'], ['article.view', 'search.query']],
    [['onboarding'],             []],
  ])('modules %j : envoie %j', (modules, expected) => {
    sessionWith(modules);
    trackEvent('article.view', { targetType: 'article', targetId: 'x' });
    trackEvent('search.query', { payload: { query: 'adresse' } });
    expect(sent()).toEqual(expected);
  });
});
