import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { AuthSession } from '../auth/types';
import type { UserRole } from '../../shared/types';

vi.mock('../../shared/lib/apiClient', async importOriginal => ({
  ...(await importOriginal<typeof import('../../shared/lib/apiClient')>()),
  apiClient: { get: vi.fn(), getWithMeta: vi.fn(), post: vi.fn(), postKeepalive: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { apiClient } from '../../shared/lib/apiClient';
import { useAuthStore } from '../../store/authStore';
import { App } from '../../App';
import { SearchBar } from '../search/components/SearchBar';
import { SearchInsightsPage } from './components/SearchInsightsPage';
// Réponses réelles du back local (`GET /search-insights`, KnowDesk `tests/integration/search-insights.test.ts`,
// `KD_SEARCH_FIXTURES_DIR`, 2026-12-13).
import ALL from './fixtures/search-insights-30.response.json';
import IA from './fixtures/search-insights-ia.response.json';
import EMPTY from './fixtures/search-insights-empty.response.json';

const MODULES = ['knowledge', 'dashboard', 'faqs', 'search_insights'];
const signIn = (role: UserRole, enabledModules = MODULES) => useAuthStore.setState({
  session: { user: { id: 'u1', email: 'c@test.local', role, onboardingDone: true, emailVerified: true, firstName: 'Alex' }, organization: { id: 'o1', name: 'A', slug: 'a', plan: 'free', enabledModules } } as AuthSession,
  isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null,
});
const get = vi.mocked(apiClient.get);
const post = vi.mocked(apiClient.post);

beforeEach(() => {
  vi.clearAllMocks();
  post.mockResolvedValue(undefined as never);
  vi.mocked(apiClient.postKeepalive).mockResolvedValue(undefined as never);
  signIn('admin');
});

describe('KD-47 : écran « Recherches »', () => {
  const answer = (path: string) => (path.includes('source=ia') ? IA.data : path.includes('days=7') ? EMPTY.data : ALL.data);
  beforeEach(() => { get.mockImplementation(path => Promise.resolve(answer(path)) as never); });

  it('les trois cartes et le bandeau « FAQ à créer », depuis les compteurs ; jamais sous le seuil de 2', async () => {
    const onCreateFaq = vi.fn();
    render(<SearchInsightsPage onCreateFaq={onCreateFaq} />);
    const noResult = await screen.findByRole('region', { name: 'Recherches sans résultat' });
    expect(get).toHaveBeenCalledWith('/search-insights?days=30&source=all');
    expect(within(noResult).getAllByRole('listitem').map(li => li.textContent)).toEqual(['résiliation box4', 'frais de port belgique2']);
    const noOpen = screen.getByRole('region', { name: 'Recherches sans article ouvert' });
    expect(within(noOpen).getAllByRole('listitem').map(li => li.textContent)).toEqual(['carte grise3']);
    expect(screen.getByRole('region', { name: 'Recherches les plus fréquentes' })).toBeInTheDocument();
    expect(screen.getByText(/16 recherches sur 30 jours · 7 sans résultat · 4 sans article ouvert/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('vue une fois');
    expect(document.body.textContent).toMatch(/sans être rattachées à une personne ni à un compte, gardées 90 jours/);

    const banner = screen.getByRole('region', { name: 'FAQ à créer' });
    expect(within(banner).getByText('« résiliation box »')).toBeInTheDocument();
    fireEvent.click(within(banner).getAllByRole('button', { name: 'Créer une FAQ' })[0]);
    expect(onCreateFaq).toHaveBeenCalledWith('résiliation box');
  });

  it('période 7, 30 ou 90 jours ; écran vide : message clair', async () => {
    render(<SearchInsightsPage />);
    await screen.findByRole('region', { name: 'Recherches sans résultat' });
    fireEvent.click(screen.getByRole('button', { name: '7 jours' }));
    expect(await screen.findByText('Pas encore assez de recherches sur la période')).toBeInTheDocument();
    expect(screen.getByText(/n'apparaît ici qu'à partir de 2 occurrences/)).toBeInTheDocument();
    expect(get).toHaveBeenLastCalledWith('/search-insights?days=7&source=all');
    fireEvent.click(screen.getByRole('button', { name: '90 jours' }));
    await waitFor(() => expect(get).toHaveBeenLastCalledWith('/search-insights?days=90&source=all'));
  });

  it('filtre « Réponse IA » : questions sans réponse, pas de carte « sans article ouvert »', async () => {
    render(<SearchInsightsPage onCreateFaq={vi.fn()} />);
    await screen.findByRole('region', { name: 'Recherches sans résultat' });
    fireEvent.click(screen.getByRole('button', { name: 'Réponse IA' }));
    const card = await screen.findByRole('region', { name: 'Questions sans réponse de l\'IA' });
    expect(get).toHaveBeenLastCalledWith('/search-insights?days=30&source=ia');
    expect(within(card).getAllByRole('listitem').map(li => li.textContent)).toEqual(['délai de rétractation2']);
    expect(screen.queryByRole('region', { name: 'Recherches sans article ouvert' })).toBeNull();
    for (const label of ['App web et extension', 'App web', 'Extension']) expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
  });

  it('sans le module FAQ : pas de bandeau « FAQ à créer »', async () => {
    render(<SearchInsightsPage />);
    await screen.findByRole('region', { name: 'Recherches sans résultat' });
    expect(screen.queryByRole('region', { name: 'FAQ à créer' })).toBeNull();
  });
});

describe('KD-47 : entrée « Recherches » de la navigation', () => {
  beforeEach(() => {
    get.mockImplementation((path: string) => Promise.resolve(path.startsWith('/search-insights') ? ALL.data : path === '/auth/me' ? useAuthStore.getState().session : []) as never);
  });
  const renderAt = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
  const nav = () => screen.getByRole('navigation', { name: 'Navigation principale' });
  const NAV_MODULES = ['knowledge', 'faqs', 'search_insights'];

  it.each(['admin', 'manager'] as const)('%s : entrée visible et écran ouvert ; l\'Analyse reste masquée', async role => {
    signIn(role, [...NAV_MODULES, 'analytics_collect']);
    renderAt('/searches');
    expect(await screen.findByRole('heading', { name: 'Recherches', level: 1 })).toBeInTheDocument();
    expect(within(nav()).getByRole('button', { name: 'Recherches' })).toBeInTheDocument();
    expect(within(nav()).queryByRole('button', { name: 'Analyse' })).toBeNull();
    expect(get.mock.calls.map(c => c[0]).some(p => p.startsWith('/analytics'))).toBe(false);
  });

  it.each(['advisor', 'reviewer'] as const)('%s : ni entrée ni écran, aucun appel', async role => {
    signIn(role, NAV_MODULES);
    renderAt('/searches');
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Recherches', level: 1 })).toBeNull());
    expect(within(nav()).queryByRole('button', { name: 'Recherches' })).toBeNull();
    expect(get.mock.calls.map(c => c[0]).some(p => p.startsWith('/search-insights'))).toBe(false);
  });

  it('module coupé : ni entrée ni écran', async () => {
    signIn('admin', ['knowledge', 'faqs']);
    renderAt('/searches');
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Recherches', level: 1 })).toBeNull());
    expect(within(nav()).queryByRole('button', { name: 'Recherches' })).toBeNull();
  });
});

describe('KD-47 : la barre de recherche envoie une recherche terminée, jamais une par frappe', () => {
  const RESULTS = [{ id: 'a1', type: 'article', title: 'Résilier un contrat', excerpt: '', category: '', score: 1, updatedAt: '2026-12-01T00:00:00Z' }];
  beforeEach(() => {
    vi.useFakeTimers();
    get.mockImplementation((path: string) => Promise.resolve(path.includes('q=r%C3%A9silier%20contrat') ? RESULTS : []) as never);
  });
  afterEach(() => { vi.useRealTimers(); });

  const type = async (input: HTMLElement, text: string) => {
    for (let i = 1; i <= text.length; i++) {
      fireEvent.change(input, { target: { value: text.slice(0, i) } });
      await act(async () => { await vi.advanceTimersByTimeAsync(250); });
    }
  };
  const sent = () => post.mock.calls.filter(([path]) => path === '/search-insights/searches').map(([, body]) => body);

  it('frappe lettre par lettre puis ouverture : un seul envoi, sans identifiant ; plus aucun événement de recherche', async () => {
    const onSelect = vi.fn();
    render(<SearchBar onSelect={onSelect} />);
    const input = screen.getByRole('searchbox');
    await type(input, 'résilier contrat');
    expect(sent()).toEqual([]);
    fireEvent.click(screen.getByText('Résilier un contrat'));
    expect(onSelect).toHaveBeenCalled();
    expect(sent()).toEqual([{ source: 'web', query: 'résilier contrat', resultsCount: 1, opened: true }]);
    expect(post.mock.calls.some(([path]) => path === '/events')).toBe(false);
  });

  it('recherche sans résultat effacée après 1,5 s : comptée sans résultat ; trop courte à l\'écran : rien', async () => {
    render(<SearchBar onSelect={vi.fn()} />);
    const input = screen.getByRole('searchbox');
    await type(input, 'chèque');
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    fireEvent.click(screen.getByRole('button', { name: 'Effacer la recherche' }));
    expect(sent()).toEqual([{ source: 'web', query: 'chèque', resultsCount: 0, opened: false }]);
  });

  it('onglet caché : la recherche à l\'écran part en envoi qui survit à la page', async () => {
    render(<SearchBar onSelect={vi.fn()} />);
    await type(screen.getByRole('searchbox'), 'adresse');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    expect(vi.mocked(apiClient.postKeepalive)).toHaveBeenCalledWith('/search-insights/searches', { source: 'web', query: 'adresse', resultsCount: 0, opened: false });
  });

  it('sans le module search_insights : rien n\'est envoyé', async () => {
    signIn('advisor', ['knowledge', 'dashboard']);
    render(<SearchBar onSelect={vi.fn()} />);
    await type(screen.getByRole('searchbox'), 'chèque');
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    fireEvent.click(screen.getByRole('button', { name: 'Effacer la recherche' }));
    expect(sent()).toEqual([]);
  });
});
