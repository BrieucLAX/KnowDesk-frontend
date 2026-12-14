import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { AuthSession } from '../auth/types';
import type { UserRole } from '../../shared/types';

vi.mock('../../shared/lib/apiClient', async importOriginal => ({
  ...(await importOriginal<typeof import('../../shared/lib/apiClient')>()),
  apiClient: { get: vi.fn(), getWithMeta: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { apiClient, ApiError } from '../../shared/lib/apiClient';
import { useAuthStore } from '../../store/authStore';
import { ToastContainer } from '../../shared/components/ui/ToastContainer';
import { ArticlePage } from '../articles/components/ArticlePage';
import { App } from '../../App';
// Réponse réelle du back local sur le jeu « Maison Alba » (`GET /reports?tab=non_attribuees`, KD-56).
import QUEUE from '../requests/fixtures/queue-non-attribuees-anne.response.json';
const ARTICLE = { id: 'a1', title: 'Modifier une adresse', status: 'published', version: 4, visibility: 'internal', updated_at: new Date().toISOString(), tags: [], content: { html: '<p>Texte</p>' } };

const signIn = (role: UserRole, enabledModules = ['knowledge', 'dashboard']) => useAuthStore.setState({
  session: { user: { id: 'u1', email: 'c@test.local', role, onboardingDone: true, emailVerified: true, firstName: 'Alex' }, organization: { id: 'o1', name: 'A', slug: 'a', plan: 'free', enabledModules } } as AuthSession,
  isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null,
});
const post = vi.mocked(apiClient.post);

beforeEach(() => {
  vi.clearAllMocks();
  post.mockResolvedValue({ closed: 1 } as never);
  vi.mocked(apiClient.patch).mockResolvedValue({} as never);
  vi.mocked(apiClient.getWithMeta).mockResolvedValue(QUEUE as never);
  signIn('admin');
});

describe('KD-37 : signaler depuis la page d\'un article', () => {
  const open = async (over: object = {}) => {
    vi.mocked(apiClient.get).mockResolvedValue({ ...ARTICLE, ...over } as never);
    render(<><ArticlePage articleId="a1" /><ToastContainer /></>);
    await screen.findByRole('heading', { name: ARTICLE.title });
  };
  const openForm = async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Signaler une information incorrecte' }));
    return screen.findByRole('dialog', { name: 'Signaler un problème' });
  };
  const sent = () => post.mock.calls.filter(c => c[0] === '/reports');

  it.each<UserRole>(['advisor', 'reviewer', 'manager', 'admin'])('%s : le bouton est là sur un article publié', async role => {
    signIn(role);
    await open();
    expect(screen.getByRole('button', { name: 'Signaler une information incorrecte' })).toBeInTheDocument();
  });

  it('brouillon : pas de bouton', async () => {
    await open({ status: 'draft' });
    expect(screen.queryByRole('button', { name: 'Signaler une information incorrecte' })).toBeNull();
  });

  it('titre de l\'article, trois types sans présélection, commentaire facultatif, nom joint', async () => {
    const form = await openForm();
    expect(within(form).getByText(ARTICLE.title)).toBeInTheDocument();
    const types = within(form).getAllByRole('radio');
    expect(types.map(t => t.closest('label')!.textContent)).toEqual(['Une info est fausse', 'Il manque une info', 'C\'est difficile à comprendre']);
    expect(types.every(t => !(t as HTMLInputElement).checked)).toBe(true);
    expect(within(form).getByLabelText('Commentaire (facultatif)')).toHaveAttribute('maxlength', '1000');
    expect(within(form).getByText('Votre nom est joint au signalement')).toBeInTheDocument();
  });

  it('sans type : message, rien n\'est envoyé ; puis envoi avec la version lue et confirmation', async () => {
    const form = await openForm();
    fireEvent.change(within(form).getByLabelText('Commentaire (facultatif)'), { target: { value: ' Délai périmé ' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Envoyer le signalement' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Choisissez le type de problème.');
    expect(sent()).toHaveLength(0);
    fireEvent.click(within(form).getByLabelText('Une info est fausse'));
    expect(within(form).queryByRole('alert')).toBeNull();
    fireEvent.click(within(form).getByRole('button', { name: 'Envoyer le signalement' }));
    expect(await screen.findByText('Signalement envoyé')).toBeInTheDocument();
    expect(sent()).toEqual([['/reports', { type: 'info_fausse', articleId: 'a1', articleVersion: 4, comment: 'Délai périmé' }]]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('échec réseau : message, saisie gardée, nouvel essai possible', async () => {
    const form = await openForm();
    fireEvent.click(within(form).getByLabelText('Il manque une info'));
    fireEvent.change(within(form).getByLabelText('Commentaire (facultatif)'), { target: { value: 'Et les cartes cadeaux ?' } });
    post.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    fireEvent.click(within(form).getByRole('button', { name: 'Envoyer le signalement' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Le signalement n\'est pas parti. Réessayez.');
    expect(within(form).getByLabelText('Il manque une info')).toBeChecked();
    expect(within(form).getByLabelText('Commentaire (facultatif)')).toHaveValue('Et les cartes cadeaux ?');
    fireEvent.click(within(form).getByRole('button', { name: 'Envoyer le signalement' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent()).toHaveLength(2);
  });

  it('article retiré entre-temps : le dit ; « Annuler » : rien n\'est envoyé', async () => {
    const form = await openForm();
    fireEvent.click(within(form).getByLabelText('Une info est fausse'));
    post.mockRejectedValueOnce(new ApiError('NOT_FOUND', 'Article introuvable.', 404));
    fireEvent.click(within(form).getByRole('button', { name: 'Envoyer le signalement' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Cet article n\'est plus disponible.');
    post.mockClear();
    fireEvent.click(within(form).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent()).toHaveLength(0);
  });
});

describe('Accès et cloche (KD-48, écran « Demandes » depuis KD-56)', () => {
  let unread = 2;
  const paths = () => [...vi.mocked(apiClient.get).mock.calls, ...vi.mocked(apiClient.getWithMeta).mock.calls].map(c => c[0]);
  const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
  const TITLE = 'Demandes de mise à jour';

  beforeEach(() => {
    unread = 2;
    vi.mocked(apiClient.patch).mockImplementation(async path => { if (path.endsWith('read-all')) unread = 0; return {} as never; });
    vi.mocked(apiClient.get).mockImplementation(async path => {
      if (path === '/auth/me') { const s = useAuthStore.getState().session!; return { user: s.user, organization: s.organization } as never; }
      if (path.endsWith('/unread-count')) return { count: unread } as never;
      if (path === '/reports/badge') return { tab: 'non_attribuees', count: 4 } as never;
      if (path.includes('notifications?')) return [{ id: 'n1', type: 'report_created', payload: { reportId: 'r1', reportType: 'info_manquante' }, read_at: null, created_at: new Date().toISOString() }] as never;
      if (path.startsWith('/dashboard')) return { stats: {}, recentItems: [], activity: [], checklist: [] } as never;
      return [] as never;
    });
  });

  it.each<UserRole>(['admin', 'manager'])('%s : entrée du menu, ancienne adresse, cloche', async role => {
    signIn(role);
    at('/reports');
    expect(await screen.findByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Navigation principale' })).getByRole('button', { name: /^Demandes/ })).toHaveAttribute('aria-current', 'page');
    // L'écran ouvert vaut lecture : la cloche se vide.
    await waitFor(() => expect(apiClient.patch).toHaveBeenCalledWith('/reports/notifications/read-all', {}));
    expect(paths()).not.toContain('/notifications/unread-count');
  });

  it('relecteur : la file, mais ni cloche ni notifications des signalements', async () => {
    signIn('reviewer');
    at('/demandes');
    expect(await screen.findByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument();
    expect(paths().filter(p => p.startsWith('/reports/notifications'))).toEqual([]);
    expect(screen.queryByRole('button', { name: /^Signalements/ })).toBeNull();
  });

  it('conseiller : « Vous n\'avez pas accès à cette page. », ni menu, ni cloche, ni appel', async () => {
    signIn('advisor');
    for (const path of ['/reports', '/demandes', '/demandes/r1?onglet=toutes']) {
      const view = at(path);
      expect(await screen.findByRole('heading', { level: 1, name: 'Vous n\'avez pas accès à cette page.' })).toBeInTheDocument();
      view.unmount();
    }
    await waitFor(() => expect(paths()).toContain('/auth/me'));
    expect(screen.queryByRole('button', { name: /^Demandes/ })).toBeNull();
    expect(paths().filter(p => p.startsWith('/reports'))).toEqual([]);
  });

  it('sans le module knowledge : rien non plus', async () => {
    signIn('admin', ['dashboard']);
    at('/reports');
    await screen.findByRole('navigation', { name: 'Navigation principale' });
    expect(screen.queryByRole('button', { name: /^Demandes/ })).toBeNull();
    expect(paths().filter(p => p.startsWith('/reports'))).toEqual([]);
  });

  it('cloche : nombre, panneau existant avec le seul type, et un clic ouvre « Demandes »', async () => {
    at('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Signalements : 2 nouveaux' }));
    const panel = await screen.findByRole('dialog', { name: 'Notifications' });
    expect(within(panel).getByText('Il manque une info')).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Nouveau signalement' }));
    expect(await screen.findByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument();
    expect(apiClient.patch).toHaveBeenCalledWith('/reports/notifications/n1/read', {});
  });

  it('module « notifications » actif : la cloche du menu suffit, pas de seconde cloche', async () => {
    signIn('admin', ['knowledge', 'dashboard', 'notifications']);
    at('/');
    fireEvent.click(await screen.findByRole('button', { name: /^Notifications/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Nouveau signalement' }));
    expect(await screen.findByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument();
    expect(paths().filter(p => p.startsWith('/reports/notifications'))).toEqual([]);
  });
});
