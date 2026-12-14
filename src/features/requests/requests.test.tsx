import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { AuthSession } from '../auth/types';
import type { UserRole } from '../../shared/types';

vi.mock('../../shared/lib/apiClient', async importOriginal => ({
  ...(await importOriginal<typeof import('../../shared/lib/apiClient')>()),
  apiClient: { get: vi.fn(), getWithMeta: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { apiClient, ApiError } from '../../shared/lib/apiClient';
import { useAuthStore } from '../../store/authStore';
import { ToastContainer } from '../../shared/components/ui/ToastContainer';
import { App } from '../../App';
import { MembersPage } from '../members/components/MembersPage';
import { useRequestsBadge } from './lib/badge';
// Réponses réelles du back local sur le jeu « Maison Alba » (KD-56, chargé le 14/12/2026).
import NON_ATTRIBUEES from './fixtures/queue-non-attribuees-anne.response.json';
import TOUTES from './fixtures/queue-toutes-anne.response.json';
import MES_DEMANDES from './fixtures/queue-mes-demandes-camille.response.json';
import BADGE_ANNE from './fixtures/badge-anne.response.json';
import BADGE_CAMILLE from './fixtures/badge-camille.response.json';
import D01 from './fixtures/detail-d01-sophie.response.json';
import D07 from './fixtures/detail-d07-sophie.response.json';
import D10 from './fixtures/detail-d10-sophie.response.json';
import D06 from './fixtures/detail-d06-camille.response.json';
import D06_PRISE from './fixtures/detail-d06-prise-camille.response.json';
import D06_REMISE from './fixtures/detail-d06-remise-camille.response.json';
import TAKE_D06 from './fixtures/take-d06-camille.response.json';
import TAKE_409 from './fixtures/take-d06-julien-409.response.json';
import PUT_BACK from './fixtures/put-back-d06-camille.response.json';
import MEMBERS from './fixtures/members-nadia.response.json';

const ANNE = 'anne-id', SOPHIE = D01.data.assignee!.id, CAMILLE = TAKE_D06.data.assignee!.id;
const D06_ID = D06.data.id, D01_ID = D01.data.id;
const A01 = 'Comment modifier l\'adresse de livraison d\'une commande ?';

const signIn = (role: UserRole, id = ANNE, enabledModules = ['knowledge', 'dashboard']) => useAuthStore.setState({
  session: { user: { id, email: 'x@test.local', role, onboardingDone: true, emailVerified: true, firstName: 'Alex' }, organization: { id: 'o1', name: 'Maison Alba', slug: 'maison-alba', plan: 'pro', enabledModules } } as AuthSession,
  isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null,
});

/** Les réponses du back, par adresse ; `detail` : la réponse courante de chaque demande. */
let detail: Record<string, unknown> = {};
let badge: unknown = BADGE_ANNE.data;
const getWithMeta = vi.mocked(apiClient.getWithMeta), get = vi.mocked(apiClient.get), post = vi.mocked(apiClient.post);
const queueCalls = () => getWithMeta.mock.calls.map(c => c[0]).filter(p => p.startsWith('/reports'));

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname}{location.search}</output>;
}
const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /><Where /></MemoryRouter>);
const where = () => screen.getByTestId('where').textContent;
const rows = () => within(screen.getByRole('list', { name: 'Demandes' })).getAllByRole('listitem');
const row = (title: string) => rows().find(li => within(li).queryByRole('heading', { name: title }))!;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-14T12:00:00Z'));
  useRequestsBadge.setState({ count: null });
  detail = { [D01_ID]: D01.data, [D07.data.id]: D07.data, [D10.data.id]: D10.data, [D06_ID]: D06.data };
  badge = BADGE_ANNE.data;
  signIn('manager');
  getWithMeta.mockImplementation(async path => {
    if (path.includes('tab=toutes')) return TOUTES as never;
    if (path.includes('tab=mes_demandes')) return MES_DEMANDES as never;
    return NON_ATTRIBUEES as never;
  });
  get.mockImplementation(async path => {
    if (path === '/auth/me') { const s = useAuthStore.getState().session!; return { user: s.user, organization: s.organization } as never; }
    if (path === '/reports/badge') return badge as never;
    const id = path.match(/^\/reports\/([0-9a-f-]{36})$/)?.[1];
    if (id && detail[id]) return detail[id] as never;
    if (path.endsWith('/unread-count')) return { count: 0 } as never;
    if (path.startsWith('/dashboard')) return { stats: {}, recentItems: [], activity: [], checklist: [] } as never;
    return [] as never;
  });
});
afterEach(() => { vi.useRealTimers(); });

describe('KD-57 : la file', () => {
  it('administrateur et responsable : « Non attribuées » par défaut, de la plus ancienne à la plus récente, avec leur nombre', async () => {
    at('/demandes');
    expect(await screen.findByRole('heading', { level: 1, name: 'Demandes de mise à jour' })).toBeInTheDocument();
    await screen.findByRole('list', { name: 'Demandes' });
    expect(queueCalls()).toEqual(['/reports?tab=non_attribuees&page=1']);
    const tabs = screen.getByRole('group', { name: 'Onglets des demandes' });
    expect(within(tabs).getAllByRole('button').map(b => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['Non attribuées4', 'true'], ['Mes demandes0', 'false'], ['Toutes13', 'false'],
    ]);
    expect(rows().map(li => within(li).getByRole('heading').textContent)).toEqual([
      'Réponse manquante : carte cadeau expirée remboursement', 'Comment suivre un colis ?', 'Comment appliquer un geste commercial ?', 'Nouvelle procédure',
    ]);
  });

  it('une ligne : titre, badge de type, extrait du commentaire, origine et auteur, date, « Je m\'en occupe »', async () => {
    at('/demandes');
    await screen.findByRole('list', { name: 'Demandes' });
    const colis = row('Comment suivre un colis ?');
    expect(within(colis).getByText('C\'est difficile à comprendre')).toBeInTheDocument();
    expect(within(colis).getByText('Introduction trop longue, on ne voit pas tout de suite où est le lien.')).toHaveClass('request-row__comment');
    expect(within(colis).getByText(/^Conseiller · Inès T\. ·/)).toHaveTextContent('Conseiller · Inès T. · 9 déc.');
    expect(within(colis).getByRole('button', { name: 'Je m\'en occupe : Comment suivre un colis ?' })).toBeInTheDocument();
    expect(within(row('Nouvelle procédure')).getByText(/^Formation · Camille R\./)).toBeInTheDocument();
    expect(within(row('Comment appliquer un geste commercial ?')).getByText(/^Qualité · Julien P\./)).toBeInTheDocument();
    expect(within(colis).getByRole('link')).toHaveAttribute('href', `/demandes/${D06_ID}?onglet=non-attribuees`);
  });

  it('« Toutes » : le statut de chaque demande et la personne ; l\'onglet est dans l\'adresse', async () => {
    at('/demandes');
    await screen.findByRole('list', { name: 'Demandes' });
    fireEvent.click(screen.getByRole('button', { name: /^Toutes/ }));
    await waitFor(() => expect(where()).toBe('/demandes?onglet=toutes'));
    await waitFor(() => expect(rows()).toHaveLength(13));
    expect(queueCalls().slice(-1)[0]).toBe('/reports?tab=toutes&page=1');
    const [d01] = rows();
    expect(within(d01).getByText('Prise en charge par Sophie Martin', { selector: '.badge, .badge *' })).toBeInTheDocument();
    expect(rows().filter(li => within(li).queryByText('Traitée'))).toHaveLength(4);
    expect(within(rows()[8]).getByText('Julien Petit')).toBeInTheDocument();
  });

  it('relecteur : « Mes demandes » par défaut ; sa demande dit « Prise en charge par vous »', async () => {
    signIn('reviewer', CAMILLE);
    badge = BADGE_CAMILLE.data;
    at('/demandes');
    await screen.findByRole('list', { name: 'Demandes' });
    expect(queueCalls()).toEqual(['/reports?tab=mes_demandes&page=1']);
    expect(within(rows()[0]).getByText('Prise en charge par vous')).toBeInTheDocument();
  });

  it('« Je m\'en occupe » : la ligne change tout de suite, sans relire la file ; les nombres suivent', async () => {
    signIn('reviewer', CAMILLE);
    at('/demandes?onglet=non-attribuees');
    await screen.findByRole('list', { name: 'Demandes' });
    post.mockResolvedValueOnce(TAKE_D06.data as never);
    fireEvent.click(within(row('Comment suivre un colis ?')).getByRole('button', { name: /^Je m'en occupe/ }));
    expect(await within(row('Comment suivre un colis ?')).findByText('Prise en charge par vous')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(`/reports/${D06_ID}/take`, {});
    expect(queueCalls()).toHaveLength(1);
    const tabs = screen.getByRole('group', { name: 'Onglets des demandes' });
    expect(within(tabs).getByRole('button', { name: /^Non attribuées/ })).toHaveTextContent('Non attribuées3');
    expect(within(tabs).getByRole('button', { name: /^Mes demandes/ })).toHaveTextContent('Mes demandes1');
  });

  it('prise par quelqu\'un d\'autre entre-temps : le nom, et la ligne à jour', async () => {
    signIn('manager', 'julien-id');
    at('/demandes');
    await screen.findByRole('list', { name: 'Demandes' });
    post.mockRejectedValueOnce(new ApiError(TAKE_409.error.code, TAKE_409.error.message, 409));
    detail[D06_ID] = D06_PRISE.data;
    fireEvent.click(within(row('Comment suivre un colis ?')).getByRole('button', { name: /^Je m'en occupe/ }));
    expect(await screen.findByText('Cette demande vient d\'être prise par Camille Roux.')).toBeInTheDocument();
    expect(await within(row('Comment suivre un colis ?')).findByText('Prise en charge par Camille Roux')).toBeInTheDocument();
    expect(within(row('Comment suivre un colis ?')).queryByRole('button')).toBeNull();
    expect(screen.getByRole('button', { name: /^Non attribuées/ })).toHaveTextContent('Non attribuées3');
    expect(screen.getByRole('button', { name: /^Mes demandes/ })).toHaveTextContent('Mes demandes0');
  });

  it('pastille sur « Demandes », sur toutes les pages : nombre du back, relue à chaque page, absente à zéro', async () => {
    at('/');
    const nav = await screen.findByRole('navigation', { name: 'Navigation principale' });
    expect(await within(nav).findByRole('button', { name: 'Demandes : 4' })).toBeInTheDocument();
    badge = { tab: 'non_attribuees', count: 0 };
    fireEvent.click(within(nav).getByRole('button', { name: 'Demandes : 4' }));
    await waitFor(() => expect(within(nav).getByRole('button', { name: 'Demandes' })).toBeInTheDocument());
    expect(nav.querySelector('.sidenav__badge')).toBeNull();
    expect(get.mock.calls.filter(c => c[0] === '/reports/badge').length).toBeGreaterThanOrEqual(2);
  });

  it('25 par page : la page est dans l\'adresse', async () => {
    getWithMeta.mockResolvedValue({ ...TOUTES, meta: { ...TOUTES.meta, total: 30 } } as never);
    at('/demandes?onglet=toutes');
    await screen.findByRole('list', { name: 'Demandes' });
    fireEvent.click(screen.getByRole('button', { name: /Suivant/ }));
    await waitFor(() => expect(where()).toBe('/demandes?onglet=toutes&page=2'));
    await waitFor(() => expect(queueCalls().slice(-1)[0]).toBe('/reports?tab=toutes&page=2'));
  });
});

describe('KD-58 : le détail', () => {
  it('en-tête, commentaire, article et « L\'essentiel », autres demandes, historique ; ouvert depuis la file', async () => {
    signIn('manager', SOPHIE);
    at('/demandes?onglet=toutes');
    await screen.findByRole('list', { name: 'Demandes' });
    fireEvent.click(within(rows()[0]).getByRole('link', { name: A01 }));
    expect(await screen.findByRole('heading', { level: 1, name: A01 })).toBeInTheDocument();
    expect(where()).toBe(`/demandes/${D01_ID}?onglet=toutes`);
    const head = screen.getByRole('heading', { level: 1, name: A01 }).closest('header')!;
    expect(within(head).getByText('Une info est fausse')).toBeInTheDocument();
    expect(within(head).getByText('Prise en charge par vous')).toBeInTheDocument();
    expect(screen.getByText(/^Signalée par/)).toHaveTextContent('Signalée par Léa Bernard · 14 déc. 2026 à 11 h 37 · Origine : Conseiller');
    const comment = screen.getByRole('region', { name: 'Commentaire du conseiller' });
    expect(comment).toHaveTextContent('Le client dit qu\'il a pu modifier son adresse après l\'expédition, depuis l\'appli.');
    const article = screen.getByRole('region', { name: 'Article concerné' });
    expect(within(article).getByText('Commandes')).toBeInTheDocument();
    expect(within(article).getByText(/^L'adresse peut être modifiée tant que/)).toBeInTheDocument();
    // Version 4 signalée, version 4 en ligne : rien à dire.
    expect(within(article).queryByText(/a été modifié depuis/)).toBeNull();
    const others = screen.getByRole('region', { name: 'Autres demandes sur cet article · 1' });
    expect(within(others).getByRole('link', { name: 'Une info est fausse' })).toHaveAttribute('href', `/demandes/${D01.data.othersOpen[0].id}?onglet=toutes`);
    expect(within(others).getByText(/Mehdi S\./)).toBeInTheDocument();
    expect(within(others).getByText('Elles seront traitées ensemble à la publication de l\'article.')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Historique' })).getAllByRole('listitem').map(li => li.textContent)).toEqual([
      '14 déc., 11 h 40 · Prise en charge par Sophie Martin (« Je m\'en occupe »)', '14 déc., 11 h 37 · Créée par Léa Bernard',
    ]);
  });

  it('« Que faire de cette demande ? » : actions de la personne attribuée ; « Modifier l\'article » ouvre l\'éditeur', async () => {
    signIn('manager', SOPHIE);
    at(`/demandes/${D01_ID}?onglet=mes-demandes`);
    const box = await screen.findByRole('complementary', { name: 'Que faire de cette demande ?' });
    expect(within(box).getAllByRole('button').map(b => b.textContent)).toEqual(['Modifier l\'article', 'Traiter', 'Clôturer sans suite', 'Remettre dans la file']);
    fireEvent.click(within(box).getByRole('button', { name: 'Modifier l\'article' }));
    await waitFor(() => expect(where()).toBe(`/articles/${D01.data.article!.id}/edit`));
  });

  it('article modifié depuis : version signalée et version en ligne ; traitée : lecture seule, avec la réponse', async () => {
    signIn('manager', SOPHIE);
    at(`/demandes/${D10.data.id}`);
    expect(await screen.findByText('L\'article a été modifié depuis ce signalement (version 2 signalée, version 3 en ligne).')).toBeInTheDocument();
    expect(screen.getByText('Traitée')).toBeInTheDocument();
    const box = screen.getByRole('complementary', { name: 'Que faire de cette demande ?' });
    expect(within(box).queryByRole('button')).toBeNull();
    expect(box).toHaveTextContent('Cette demande est traitée : elle se lit seulement.');
    expect(within(screen.getByRole('region', { name: 'Historique' })).getAllByRole('listitem')[0]).toHaveTextContent('11 déc., 09 h 30 · Traitée par Julien Petit : Merci, c\'est ajouté.');
    expect(screen.getByRole('region', { name: 'Réponse au conseiller' })).toHaveTextContent('Article corrigé : Comment fonctionne le programme de fidélité ?');
  });

  it('réponse manquante : la recherche et la question du client à la place de l\'article', async () => {
    at(`/demandes/${D07.data.id}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Réponse manquante : carte cadeau expirée remboursement' })).toBeInTheDocument();
    const block = screen.getByRole('region', { name: 'Ce que cherchait le conseiller' });
    expect(within(block).getByText('Recherche du conseiller')).toBeInTheDocument();
    expect(within(block).getByText('Question du client')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Article concerné' })).toBeNull();
  });

  it('retour « ← Demandes · <onglet> » : même onglet, même page', async () => {
    signIn('reviewer', CAMILLE);
    at(`/demandes/${D06_ID}?onglet=toutes&page=2`);
    const back = await screen.findByRole('link', { name: 'Demandes · Toutes' });
    expect(back).toHaveAttribute('href', '/demandes?onglet=toutes&page=2');
    fireEvent.click(back);
    await waitFor(() => expect(where()).toBe('/demandes?onglet=toutes&page=2'));
    await waitFor(() => expect(queueCalls().slice(-1)[0]).toBe('/reports?tab=toutes&page=2'));
  });
});

describe('KD-59 : « Je m\'en occupe » et « Remettre dans la file » dans le détail', () => {
  it('relecteur, demande libre : seulement « Je m\'en occupe » ; puis les actions de la personne attribuée ; puis la remise avec un commentaire', async () => {
    signIn('reviewer', CAMILLE);
    badge = BADGE_CAMILLE.data;
    at(`/demandes/${D06_ID}?onglet=non-attribuees`);
    const box = await screen.findByRole('complementary', { name: 'Que faire de cette demande ?' });
    expect(within(box).getAllByRole('button').map(b => b.textContent)).toEqual(['Je m\'en occupe']);

    post.mockResolvedValueOnce(TAKE_D06.data as never);
    detail[D06_ID] = D06_PRISE.data;
    fireEvent.click(within(box).getByRole('button', { name: 'Je m\'en occupe' }));
    expect(await screen.findByText('Prise en charge par vous')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(`/reports/${D06_ID}/take`, {});
    await waitFor(() => expect(within(box).getAllByRole('button').map(b => b.textContent)).toEqual(['Traiter', 'Clôturer sans suite', 'Remettre dans la file']));

    fireEvent.click(within(box).getByRole('button', { name: 'Remettre dans la file' }));
    const field = within(box).getByLabelText('Commentaire (facultatif)');
    expect(field).toHaveAttribute('maxlength', '500');
    fireEvent.change(field, { target: { value: ' Pas mon périmètre. ' } });
    post.mockResolvedValueOnce(PUT_BACK.data as never);
    detail[D06_ID] = D06_REMISE.data;
    fireEvent.click(within(box).getByRole('button', { name: 'Remettre dans la file' }));
    expect(await screen.findByText('Demande remise dans la file.')).toBeInTheDocument();
    expect(post).toHaveBeenLastCalledWith(`/reports/${D06_ID}/put-back`, { comment: 'Pas mon périmètre.' });
    expect(await screen.findByText('Non attribuée')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Historique' })).getAllByRole('listitem')[0]).toHaveTextContent('Remise dans la file par Camille Roux : Pas mon périmètre.');
  });

  it('« Traiter » depuis le détail : l\'article signalé par défaut, la case des autres demandes', async () => {
    signIn('manager', SOPHIE);
    at(`/demandes/${D01_ID}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Traiter' }));
    const form = await screen.findByRole('dialog', { name: 'Traiter le signalement' });
    expect(form.querySelector('.article-picker__title')).toHaveTextContent(A01);
    fireEvent.click(within(form).getByLabelText('Appliquer aussi à l\'autre signalement ouvert sur cet article'));
    post.mockResolvedValueOnce({ closed: 2 } as never);
    fireEvent.click(within(form).getByRole('button', { name: 'Traiter' }));
    expect(await screen.findByText('2 demandes traitées.')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(`/reports/${D01_ID}/resolve`, { correctedArticleId: D01.data.article!.id, applyToOthers: true });
  });
});

describe('Équipe d\'un membre (KD-56, décision 2)', () => {
  beforeEach(() => { get.mockResolvedValue(MEMBERS.data as never); vi.mocked(apiClient.patch).mockResolvedValue({ team: 'qualite' } as never); });

  it('administrateur : une liste déroulante par membre (Qualité, Formation, Service client ou aucune)', async () => {
    signIn('admin', 'nadia-id');
    render(<><MembersPage /><ToastContainer /></>);
    const camille = await screen.findByRole('combobox', { name: 'Équipe de Camille' });
    expect(camille).toHaveValue('formation');
    expect(within(camille).getAllByRole('option').map(o => o.textContent)).toEqual(['Aucune équipe', 'Qualité', 'Formation', 'Service client']);
    fireEvent.change(camille, { target: { value: 'qualite' } });
    await waitFor(() => expect(apiClient.patch).toHaveBeenCalledWith(`/members/${CAMILLE}/team`, { team: 'qualite' }));
    expect(await screen.findByText('Équipe mise à jour.')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Équipe de Léa' }), { target: { value: '' } });
    await waitFor(() => expect(apiClient.patch).toHaveBeenLastCalledWith(expect.stringMatching(/\/team$/), { team: null }));
  });

  it('responsable : l\'équipe se lit, sans liste ; back d\'avant la migration : pas de colonne', async () => {
    signIn('manager');
    const view = render(<MembersPage />);
    expect(await screen.findByRole('columnheader', { name: 'Équipe' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /^Équipe de/ })).toBeNull();
    expect(screen.getAllByText('Formation')).toHaveLength(2);
    view.unmount();
    get.mockResolvedValue(MEMBERS.data.map(({ team: _team, ...m }) => m) as never);
    render(<MembersPage />);
    await screen.findAllByRole('row');
    expect(screen.queryByRole('columnheader', { name: 'Équipe' })).toBeNull();
  });
});
