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
import { ReportsPage } from './components/ReportsPage';
import type { Report, ReportsMeta } from './types';
// Réponse réelle du back local sur le jeu « Maison Alba » (`GET /reports`, 2026-12-12).
import ALBA from './fixtures/reports-maison-alba.response.json';

const { data: REPORTS, meta: META } = ALBA as unknown as { data: Report[]; meta: ReportsMeta };
const A01 = 'Comment modifier l\'adresse de livraison d\'une commande ?';
const ARTICLE = { id: 'a1', title: 'Modifier une adresse', status: 'published', version: 4, visibility: 'internal', updated_at: new Date().toISOString(), tags: [], content: { html: '<p>Texte</p>' } };

const signIn = (role: UserRole, enabledModules = ['knowledge', 'dashboard']) => useAuthStore.setState({
  session: { user: { id: 'u1', email: 'c@test.local', role, onboardingDone: true, emailVerified: true, firstName: 'Alex' }, organization: { id: 'o1', name: 'A', slug: 'a', plan: 'free', enabledModules } } as AuthSession,
  isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null,
});
const card = (title: string | RegExp, type?: string) => screen.getAllByRole('listitem').find(li => within(li).queryByRole('heading', { name: title }) && (!type || within(li).queryByText(type)))!;
const post = vi.mocked(apiClient.post);

beforeEach(() => {
  vi.clearAllMocks();
  post.mockResolvedValue({ closed: 1 } as never);
  vi.mocked(apiClient.patch).mockResolvedValue({} as never);
  vi.mocked(apiClient.getWithMeta).mockResolvedValue({ data: REPORTS, meta: META } as never);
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

describe('KD-48 : écran « Signalements »', () => {
  const show = async () => {
    const onOpenArticle = vi.fn();
    render(<><ReportsPage onOpenArticle={onOpenArticle} /><ToastContainer /></>);
    await screen.findByRole('list', { name: 'Signalements' });
    return onOpenArticle;
  };

  it('ce que dit chaque ligne : type, article ou question, commentaire, auteur, date, statut, personne en charge', async () => {
    const onOpenArticle = await show();
    const d01 = card(A01);
    for (const text of ['Une info est fausse', 'Pris en charge', 'Le client dit qu\'il a pu modifier son adresse après l\'expédition, depuis l\'appli.', 'Pris en charge par Sophie Martin']) expect(within(d01).getByText(text)).toBeInTheDocument();
    expect(d01).toHaveTextContent(/Léa Bernard, le 27 novembre 2026.*version 4 de l'article/);
    fireEvent.click(within(d01).getByRole('link', { name: A01 }));
    expect(onOpenArticle).toHaveBeenCalledWith(REPORTS[0].article!.id);

    const d07 = card('carte cadeau expirée remboursement');
    expect(within(d07).getByText('Réponse manquante')).toBeInTheDocument();
    expect(d07).toHaveTextContent('Recherche : « carte cadeau expirée remboursement »');
    expect(within(d07).queryByRole('link')).toBeNull();

    const d10 = card('Comment fonctionne le programme de fidélité ?');
    expect(d10).toHaveTextContent('Message au conseiller : Merci, c\'est ajouté.');
    expect(d10).toHaveTextContent('Article corrigé : Comment fonctionne le programme de fidélité ?');
    expect(within(d10).queryByRole('button')).toBeNull();
  });

  it('ordre du back, filtre par statut avec les nombres', async () => {
    await show();
    expect(screen.getAllByRole('heading', { level: 2 }).slice(0, 2).map(h => h.textContent)).toEqual([A01, A01]);
    const filters = within(screen.getByRole('group', { name: 'Filtrer par statut' }));
    expect(filters.getAllByRole('button').map(b => b.textContent)).toEqual(['Tous12', 'Envoyé5', 'Pris en charge3', 'Traité4', 'Clôturé0']);
    vi.mocked(apiClient.getWithMeta).mockResolvedValue({ data: [], meta: { ...META, total: 0 } } as never);
    fireEvent.click(filters.getByRole('button', { name: /^Clôturé/ }));
    expect(await screen.findByText('Aucun signalement avec ce statut')).toBeInTheDocument();
    expect(apiClient.getWithMeta).toHaveBeenLastCalledWith('/reports?status=cloture&page=1&perPage=20');
  });

  it('« Prendre en charge » : envoyé, puis la liste est relue ; déjà pris : le dit', async () => {
    await show();
    fireEvent.click(within(card('Comment appliquer un geste commercial ?')).getByRole('button', { name: 'Prendre en charge' }));
    await waitFor(() => expect(apiClient.getWithMeta).toHaveBeenCalledTimes(2));
    expect(post).toHaveBeenCalledWith(`/reports/${REPORTS.find(r => r.article?.title === 'Comment appliquer un geste commercial ?')!.id}/take`, {});
    post.mockRejectedValueOnce(new ApiError('REPORT_ALREADY_TAKEN', 'Ce signalement est déjà pris en charge ou fermé.', 409));
    fireEvent.click(within(card('Comment suivre un colis ?')).getByRole('button', { name: 'Prendre en charge' }));
    expect(await screen.findByText('Ce signalement est déjà pris en charge ou fermé.')).toBeInTheDocument();
  });

  it('« Traiter » : l\'article signalé par défaut, sans message ; les autres signalements seulement si coché', async () => {
    await show();
    fireEvent.click(within(card(A01)).getByRole('button', { name: 'Traiter' }));
    const form = await screen.findByRole('dialog', { name: 'Traiter le signalement' });
    expect(form.querySelector('.article-picker__title')).toHaveTextContent(A01);
    const others = within(form).getByLabelText('Appliquer aussi à l\'autre signalement ouvert sur cet article');
    expect(others).not.toBeChecked();
    fireEvent.click(others);
    post.mockResolvedValueOnce({ closed: 2 } as never);
    fireEvent.click(within(form).getByRole('button', { name: 'Traiter' }));
    expect(await screen.findByText('2 signalements traités.')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(`/reports/${REPORTS[0].id}/resolve`, { correctedArticleId: REPORTS[0].article!.id, applyToOthers: true });
  });

  it('article corrigé : retiré, puis choisi parmi les articles publiés', async () => {
    await show();
    fireEvent.click(within(card(A01)).getByRole('button', { name: 'Traiter' }));
    const form = await screen.findByRole('dialog');
    fireEvent.click(within(form).getByRole('button', { name: 'Retirer' }));
    vi.mocked(apiClient.get).mockResolvedValue([{ id: 'a20', type: 'article', title: 'Changer l\'<mark>adresse</mark> de facturation' }] as never);
    fireEvent.change(within(form).getByLabelText('Article corrigé (facultatif)'), { target: { value: 'adresse' } });
    fireEvent.click(await within(form).findByRole('button', { name: 'Changer l\'adresse de facturation' }));
    expect(apiClient.get).toHaveBeenCalledWith('/search?q=adresse&types=article&perPage=5');
    fireEvent.change(within(form).getByLabelText('Message au conseiller (facultatif)'), { target: { value: ' Corrigé. ' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Traiter' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(`/reports/${REPORTS[0].id}/resolve`, { message: 'Corrigé.', correctedArticleId: 'a20', applyToOthers: false }));
  });

  it('réponse manquante : aucun article proposé, pas de case « autres signalements »', async () => {
    await show();
    fireEvent.click(within(card('carte cadeau expirée remboursement')).getByRole('button', { name: 'Traiter' }));
    const form = await screen.findByRole('dialog');
    expect(within(form).getByLabelText('Article corrigé (facultatif)')).toHaveValue('');
    expect(within(form).queryByRole('checkbox')).toBeNull();
  });

  it('« Clôturer sans suite » : message obligatoire ; un refus du back garde la saisie', async () => {
    await show();
    fireEvent.click(within(card('Comment suivre un colis ?')).getByRole('button', { name: 'Clôturer sans suite' }));
    const form = await screen.findByRole('dialog', { name: 'Clôturer sans suite' });
    expect(within(form).queryByText(/Article corrigé/)).toBeNull();
    fireEvent.change(within(form).getByLabelText('Message au conseiller'), { target: { value: '   ' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Clôturer sans suite' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Écrivez un message au conseiller.');
    expect(post).not.toHaveBeenCalled();
    fireEvent.change(within(form).getByLabelText('Message au conseiller'), { target: { value: 'L\'introduction est voulue.' } });
    post.mockRejectedValueOnce(new ApiError('REPORT_ALREADY_CLOSED', 'Ce signalement est déjà traité ou clôturé.', 409));
    fireEvent.click(within(form).getByRole('button', { name: 'Clôturer sans suite' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Ce signalement est déjà traité ou clôturé.');
    expect(within(form).getByLabelText('Message au conseiller')).toHaveValue('L\'introduction est voulue.');
    fireEvent.click(within(form).getByRole('button', { name: 'Clôturer sans suite' }));
    expect(await screen.findByText('Signalement clôturé.')).toBeInTheDocument();
  });

  it('liste illisible : message et « Réessayer » ; aucun signalement : le dit', async () => {
    vi.mocked(apiClient.getWithMeta).mockRejectedValueOnce(new ApiError('REPORTS_UNAVAILABLE', 'Les signalements ne sont pas encore disponibles. Réessayez dans quelques minutes.', 503))
      .mockResolvedValue({ data: [], meta: { ...META, total: 0, counts: { envoye: 0, pris_en_charge: 0, traite: 0, cloture: 0 } } } as never);
    render(<ReportsPage onOpenArticle={() => {}} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Les signalements ne sont pas encore disponibles.');
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Aucun signalement')).toBeInTheDocument();
  });
});

describe('Accès et cloche', () => {
  let unread = 2;
  const paths = () => [...vi.mocked(apiClient.get).mock.calls, ...vi.mocked(apiClient.getWithMeta).mock.calls].map(c => c[0]);
  const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);

  beforeEach(() => {
    unread = 2;
    vi.mocked(apiClient.patch).mockImplementation(async path => { if (path.endsWith('read-all')) unread = 0; return {} as never; });
    vi.mocked(apiClient.get).mockImplementation(async path => {
      if (path === '/auth/me') { const s = useAuthStore.getState().session!; return { user: s.user, organization: s.organization } as never; }
      if (path.endsWith('/unread-count')) return { count: unread } as never;
      if (path.includes('notifications?')) return [{ id: 'n1', type: 'report_created', payload: { reportId: 'r1', reportType: 'info_manquante' }, read_at: null, created_at: new Date().toISOString() }] as never;
      if (path.startsWith('/dashboard')) return { stats: {}, recentItems: [], activity: [], checklist: [] } as never;
      return [] as never;
    });
  });

  it.each<UserRole>(['admin', 'manager'])('%s : entrée du menu, adresse directe, cloche', async role => {
    signIn(role);
    at('/reports');
    expect(await screen.findByRole('heading', { level: 1, name: 'Signalements' })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Navigation principale' })).getByRole('button', { name: 'Signalements' })).toHaveAttribute('aria-current', 'page');
    // L'écran ouvert vaut lecture : la cloche se vide.
    await waitFor(() => expect(apiClient.patch).toHaveBeenCalledWith('/reports/notifications/read-all', {}));
    expect(paths()).not.toContain('/notifications/unread-count');
  });

  it.each<UserRole>(['advisor', 'reviewer'])('%s : adresse directe refusée, ni menu, ni cloche, ni appel', async role => {
    signIn(role);
    at('/reports');
    await screen.findByRole('navigation', { name: 'Navigation principale' });
    await waitFor(() => expect(paths()).toContain('/auth/me'));
    expect(screen.queryByRole('heading', { name: 'Signalements' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Signalements/ })).toBeNull();
    expect(paths().filter(p => p.startsWith('/reports'))).toEqual([]);
  });

  it('sans le module knowledge : rien non plus', async () => {
    signIn('admin', ['dashboard']);
    at('/reports');
    await screen.findByRole('navigation', { name: 'Navigation principale' });
    expect(screen.queryByRole('button', { name: /^Signalements/ })).toBeNull();
    expect(paths().filter(p => p.startsWith('/reports'))).toEqual([]);
  });

  it('cloche : nombre, panneau existant avec le seul type, et un clic ouvre « Signalements »', async () => {
    at('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Signalements : 2 nouveaux' }));
    const panel = await screen.findByRole('dialog', { name: 'Notifications' });
    expect(within(panel).getByText('Il manque une info')).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Nouveau signalement' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Signalements' })).toBeInTheDocument();
    expect(apiClient.patch).toHaveBeenCalledWith('/reports/notifications/n1/read', {});
  });

  it('module « notifications » actif : la cloche du menu suffit, pas de seconde cloche', async () => {
    signIn('admin', ['knowledge', 'dashboard', 'notifications']);
    at('/');
    fireEvent.click(await screen.findByRole('button', { name: /^Notifications/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Nouveau signalement' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Signalements' })).toBeInTheDocument();
    expect(paths().filter(p => p.startsWith('/reports/notifications'))).toEqual([]);
  });
});
