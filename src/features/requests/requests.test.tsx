import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { AuthSession } from '../auth/types';
import type { UserRole } from '../../shared/types';

vi.mock('../../shared/lib/apiClient', async importOriginal => ({
  ...(await importOriginal<typeof import('../../shared/lib/apiClient')>()),
  apiClient: { get: vi.fn(), getWithMeta: vi.fn(), post: vi.fn(), postForm: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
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
import ASSIGNEES from './fixtures/assignees-anne.response.json';
import ASSIGN_D07 from './fixtures/assign-d07-camille.response.json';
import REATTRIBUEE from './fixtures/detail-d07-reattribuee-anne.response.json';
import RECUE from './fixtures/queue-non-attribuees-camille-recue.response.json';
import CLOSE_D06 from './fixtures/close-d06-anne.response.json';
import CLOSE_409 from './fixtures/close-d06-409.response.json';
import D05 from './fixtures/detail-d05-anne.response.json';
import QUEUE_REPRISE from './fixtures/queue-non-attribuees-anne-reprise.response.json';
import D08_REPRISE from './fixtures/detail-d08-reprise-sophie.response.json';
import DROITS from './fixtures/detail-droits-sophie.response.json';
import { eventText, requeueText } from './lib/texts';
import type { RequestEvent } from './types';

const ANNE_ID = ASSIGNEES.data.find(a => a.name === 'Anne Leroy')!.id;
const ANNE = 'anne-id', SOPHIE = D01.data.assignee!.id, CAMILLE = TAKE_D06.data.assignee!.id;
const D06_ID = D06.data.id, D01_ID = D01.data.id;
const A01 = 'Comment modifier l\'adresse de livraison d\'une commande ?';
/** KD-62 : d04, sans article, a pour titre le début de sa description (corrige « titre = badge »). */
const D04_TITLE = 'Changement des conditions de retour au 1er décembre : 30 jours deviennent 21…';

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
/** Lot 2 (A4) : la file est un tableau ; ses lignes sans l'en-tête. */
const rows = () => within(screen.getByRole('table', { name: 'Demandes' })).getAllByRole('row').slice(1);
const titleOf = (tr: HTMLElement) => tr.querySelector('.request-row__link')!.textContent;
const row = (title: string) => rows().find(tr => titleOf(tr) === title)!;
const cell = (tr: HTMLElement, column: 'Demande' | 'Origine' | 'Reçue' | 'Prise en charge') => tr.querySelector(`td[data-label="${column}"]`) as HTMLElement;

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
    await screen.findByRole('table', { name: 'Demandes' });
    expect(queueCalls()).toEqual(['/reports?tab=non_attribuees&page=1']);
    const tabs = screen.getByRole('group', { name: 'Onglets des demandes' });
    expect(within(tabs).getAllByRole('button').map(b => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['Non attribuées4', 'true'], ['Mes demandes0', 'false'], ['Toutes13', 'false'],
    ]);
    expect(within(screen.getByRole('table', { name: 'Demandes' })).getAllByRole('columnheader').map(th => th.textContent)).toEqual(['Demande', 'Origine', 'Reçue', 'Prise en charge']);
    expect(rows().map(titleOf)).toEqual([
      'Réponse manquante : carte cadeau expirée remboursement', 'Comment suivre un colis ?', 'Comment appliquer un geste commercial ?', D04_TITLE,
    ]);
  });

  it('une ligne : Demande (lien, badge de type du back-office, commentaire sur 2 lignes), Origine et « Prénom N. », Reçue, Prise en charge', async () => {
    at('/demandes');
    await screen.findByRole('table', { name: 'Demandes' });
    const colis = row('Comment suivre un colis ?');
    expect(within(cell(colis, 'Demande')).getByRole('link', { name: 'Comment suivre un colis ?' })).toHaveAttribute('href', `/demandes/${D06_ID}?onglet=non-attribuees`);
    expect(within(cell(colis, 'Demande')).getByText('Difficile à comprendre')).toBeInTheDocument();
    expect(within(colis).getByText('Introduction trop longue, on ne voit pas tout de suite où est le lien.')).toHaveClass('request-row__comment');
    expect([...cell(colis, 'Origine').children].map(c => c.textContent)).toEqual(['Conseiller', 'Inès T.']);
    expect(cell(colis, 'Reçue')).toHaveTextContent('9 déc.');
    expect(within(cell(colis, 'Prise en charge')).getByRole('button', { name: 'Je m\'en occupe : Comment suivre un colis ?' })).toBeInTheDocument();
    expect(within(cell(colis, 'Prise en charge')).getByRole('button', { name: 'Attribuer à… : Comment suivre un colis ?' })).toBeInTheDocument();
    expect(cell(row(D04_TITLE), 'Origine')).toHaveTextContent('FormationCamille R.');
    // Le titre est déjà le début de la description : pas répétée dessous ; trombone de la pièce jointe.
    expect(row(D04_TITLE).querySelector('.request-row__comment')).toBeNull();
    expect(within(row(D04_TITLE)).getByTitle('Pièce jointe')).toBeInTheDocument();
    expect(within(row('Comment suivre un colis ?')).queryByTitle('Pièce jointe')).toBeNull();
    expect(cell(row('Comment appliquer un geste commercial ?'), 'Origine')).toHaveTextContent('QualitéJulien P.');
    // A3 : les libellés du back-office.
    expect(rows().map(tr => tr.querySelector('.badge')!.textContent)).toEqual(['Réponse manquante', 'Difficile à comprendre', 'Info fausse', 'Nouvelle procédure']);
  });

  it('« Toutes » : le statut de chaque demande et la personne ; l\'onglet est dans l\'adresse', async () => {
    at('/demandes');
    await screen.findByRole('table', { name: 'Demandes' });
    fireEvent.click(screen.getByRole('button', { name: /^Toutes/ }));
    await waitFor(() => expect(where()).toBe('/demandes?onglet=toutes'));
    await waitFor(() => expect(rows()).toHaveLength(13));
    expect(queueCalls().slice(-1)[0]).toBe('/reports?tab=toutes&page=1');
    const [d01] = rows();
    expect(within(cell(d01, 'Demande')).getByText('Prise en charge')).toBeInTheDocument();
    expect(cell(d01, 'Prise en charge')).toHaveTextContent('Prise en charge par Sophie Martin');
    expect(rows().filter(tr => within(tr).queryByText('Traitée'))).toHaveLength(4);
    expect(cell(rows()[8], 'Prise en charge')).toHaveTextContent('Julien Petit');
  });

  it('relecteur : « Mes demandes » par défaut ; sa demande dit « Prise en charge par vous »', async () => {
    signIn('reviewer', CAMILLE);
    badge = BADGE_CAMILLE.data;
    at('/demandes');
    await screen.findByRole('table', { name: 'Demandes' });
    expect(queueCalls()).toEqual(['/reports?tab=mes_demandes&page=1']);
    expect(within(rows()[0]).getByText('Prise en charge par vous')).toBeInTheDocument();
    // Le relecteur n'attribue pas.
    expect(screen.queryByRole('button', { name: /^Attribuer à/ })).toBeNull();
  });

  it('« Je m\'en occupe » : « Prise en charge par vous » tout de suite, sans relire la file ; nombres et pastille tout de suite ; la ligne sort au bout de 3 s', async () => {
    signIn('reviewer', CAMILLE);
    at('/demandes?onglet=non-attribuees');
    await screen.findByRole('table', { name: 'Demandes' });
    post.mockResolvedValueOnce(TAKE_D06.data as never);
    fireEvent.click(within(row('Comment suivre un colis ?')).getByRole('button', { name: /^Je m'en occupe/ }));
    expect(await within(row('Comment suivre un colis ?')).findByText('Prise en charge par vous')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(`/reports/${D06_ID}/take`, {});
    expect(queueCalls()).toHaveLength(1);
    const tabs = screen.getByRole('group', { name: 'Onglets des demandes' });
    expect(within(tabs).getByRole('button', { name: /^Non attribuées/ })).toHaveTextContent('Non attribuées3');
    expect(within(tabs).getByRole('button', { name: /^Mes demandes/ })).toHaveTextContent('Mes demandes1');
    expect(get.mock.calls.filter(c => c[0] === '/reports/badge').length).toBeGreaterThanOrEqual(2);
    expect(rows()).toHaveLength(4);
    // Elle reste lisible un moment (≈ 3 s), puis sort de l'onglet.
    await new Promise(r => setTimeout(r, 1500));
    expect(rows().map(titleOf)).toContain('Comment suivre un colis ?');
    await waitFor(() => expect(rows().map(titleOf)).not.toContain('Comment suivre un colis ?'), { timeout: 3000 });
    expect(rows()).toHaveLength(3);
  });

  it('prise par quelqu\'un d\'autre entre-temps : le nom, et la ligne à jour', async () => {
    signIn('manager', 'julien-id');
    at('/demandes');
    await screen.findByRole('table', { name: 'Demandes' });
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
    await screen.findByRole('table', { name: 'Demandes' });
    fireEvent.click(screen.getByRole('button', { name: /Suivant/ }));
    await waitFor(() => expect(where()).toBe('/demandes?onglet=toutes&page=2'));
    await waitFor(() => expect(queueCalls().slice(-1)[0]).toBe('/reports?tab=toutes&page=2'));
  });
});

describe('KD-58 : le détail', () => {
  it('en-tête, commentaire, article et « L\'essentiel », autres demandes, historique ; ouvert depuis la file', async () => {
    signIn('manager', SOPHIE);
    at('/demandes?onglet=toutes');
    await screen.findByRole('table', { name: 'Demandes' });
    fireEvent.click(within(rows()[0]).getByRole('link', { name: A01 }));
    expect(await screen.findByRole('heading', { level: 1, name: A01 })).toBeInTheDocument();
    expect(where()).toBe(`/demandes/${D01_ID}?onglet=toutes`);
    const head = screen.getByRole('heading', { level: 1, name: A01 }).closest('header')!;
    expect(within(head).getByText('Info fausse')).toBeInTheDocument();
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
    expect(within(others).getByRole('link', { name: 'Info fausse' })).toHaveAttribute('href', `/demandes/${D01.data.othersOpen[0].id}?onglet=toutes`);
    expect(within(others).getByText(/Mehdi S\./)).toBeInTheDocument();
    expect(within(others).getByText('Elles seront traitées ensemble à la publication de l\'article.')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Historique' })).getAllByRole('listitem').map(li => li.textContent)).toEqual([
      '14 déc., 11 h 40 · Prise en charge par Sophie Martin (« Je m\'en occupe »)', '14 déc., 11 h 37 · Créée par Léa Bernard',
    ]);
  });

  it('« Que faire de cette demande ? » : demande prise, « Modifier l\'article » en premier ; puis réattribuer, clôturer, remettre ; l\'éditeur s\'ouvre', async () => {
    signIn('manager', SOPHIE);
    at(`/demandes/${D01_ID}?onglet=mes-demandes`);
    const box = await screen.findByRole('complementary', { name: 'Que faire de cette demande ?' });
    const buttons = within(box).getAllByRole('button');
    expect(buttons.map(b => b.textContent)).toEqual(['Modifier l\'article', 'Réattribuer à…', 'Clôturer sans modification', 'Remettre dans la file']);
    // A6 : le bouton principal ; « Clôturer sans modification » reste secondaire.
    expect(buttons[0].className).toMatch(/primary/);
    expect(buttons[2].className).not.toMatch(/primary/);
    fireEvent.click(within(box).getByRole('button', { name: 'Modifier l\'article' }));
    await waitFor(() => expect(where()).toBe(`/articles/${D01.data.article!.id}/edit`));
  });

  it('article modifié depuis : version signalée et version en ligne ; clôturée : motif, message, qui et quand, aucune action', async () => {
    signIn('manager', SOPHIE);
    at(`/demandes/${D10.data.id}`);
    expect(await screen.findByText('L\'article a été modifié depuis ce signalement (version 2 signalée, version 3 en ligne).')).toBeInTheDocument();
    expect(screen.getByText('Traitée')).toBeInTheDocument();
    const box = screen.getByRole('complementary', { name: 'Que faire de cette demande ?' });
    expect(within(box).queryByRole('button')).toBeNull();
    expect(box).toHaveTextContent('Cette demande est clôturée : elle se lit seulement.');
    const closing = screen.getByRole('region', { name: 'Clôture' });
    expect(closing).toHaveTextContent('Clôturée par Julien Petit le 11 déc. 2026 à 09 h 30');
    expect(closing).toHaveTextContent('Motif : Déjà corrigé');
    expect(closing).toHaveTextContent('Merci, c\'est ajouté.');
    expect(within(screen.getByRole('region', { name: 'Historique' })).getAllByRole('listitem')[0]).toHaveTextContent('11 déc., 09 h 30 · Clôturée par Julien Petit : Déjà corrigéMerci, c\'est ajouté.');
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
    // KD-61 : le relecteur ne clôture pas ; il remet dans la file.
    await waitFor(() => expect(within(box).getAllByRole('button').map(b => b.textContent)).toEqual(['Remettre dans la file']));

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

  it('demande libre : « Je m\'en occupe » est le bouton principal, puis « Modifier l\'article »', async () => {
    signIn('manager', SOPHIE);
    at(`/demandes/${D07.data.id}`);
    const box = await screen.findByRole('complementary', { name: 'Que faire de cette demande ?' });
    const buttons = within(box).getAllByRole('button');
    expect(buttons.map(b => b.textContent)).toEqual(['Je m\'en occupe', 'Attribuer à…', 'Clôturer sans modification']);
    expect(buttons[0].className).toMatch(/primary/);
  });
});

describe('KD-60 : attribuer ou réattribuer', () => {
  beforeEach(() => {
    get.mockImplementation(async path => {
      if (path === '/auth/me') { const s = useAuthStore.getState().session!; return { user: s.user, organization: s.organization } as never; }
      if (path === '/reports/badge') return badge as never;
      if (path === '/reports/assignees') return ASSIGNEES.data as never;
      const id = path.match(/^\/reports\/([0-9a-f-]{36})$/)?.[1];
      if (id && detail[id]) return detail[id] as never;
      return [] as never;
    });
  });

  it('file : « Attribuer à… » liste les membres « Nom · Équipe · N en cours », filtrés par les premières lettres ; la ligne dit à qui, puis sort', async () => {
    signIn('manager', ANNE_ID);
    at('/demandes');
    await screen.findByRole('table', { name: 'Demandes' });
    const target = row('Réponse manquante : carte cadeau expirée remboursement');
    fireEvent.click(within(target).getByRole('button', { name: /^Attribuer à…/ }));
    const list = await within(target).findByRole('listbox');
    expect(within(list).getAllByRole('button').map(b => b.textContent)).toEqual(ASSIGNEES.data.map(a => [a.name, { qualite: 'Qualité', formation: 'Formation', service_client: 'Service client' }[a.team!], `${a.open} en cours`].filter(Boolean).join(' · ')));
    expect(within(list).getByRole('button', { name: 'Camille Roux · Formation · 1 en cours' })).toBeInTheDocument();
    fireEvent.change(within(target).getByLabelText('Filtrer les membres'), { target: { value: 'ca' } });
    expect(within(list).getAllByRole('button').map(b => b.textContent)).toEqual(['Camille Roux · Formation · 1 en cours']);
    fireEvent.change(within(target).getByLabelText('Filtrer les membres'), { target: { value: 'rou' } });
    expect(within(target).getAllByRole('option')).toHaveLength(1);
    post.mockResolvedValueOnce(ASSIGN_D07.data as never);
    fireEvent.click(within(target).getByRole('button', { name: 'Camille Roux · Formation · 1 en cours' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(`/reports/${D07.data.id}/assign`, { assigneeId: CAMILLE }));
    expect(await within(target).findByText('Prise en charge par Camille Roux')).toBeInTheDocument();
    expect(await screen.findByText('Demande attribuée à Camille Roux.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Non attribuées/ })).toHaveTextContent('Non attribuées3');
    expect(screen.getByRole('button', { name: /^Mes demandes/ })).toHaveTextContent('Mes demandes0');
    await waitFor(() => expect(rows()).toHaveLength(3), { timeout: 4500 });
  });

  it('détail : « Attribuer à… » sur une demande libre, « Réattribuer à… » sur une demande prise (sans la personne actuelle) ; historique', async () => {
    signIn('manager', ANNE_ID);
    at(`/demandes/${D07.data.id}`);
    const box = await screen.findByRole('complementary', { name: 'Que faire de cette demande ?' });
    post.mockResolvedValueOnce(ASSIGN_D07.data as never);
    detail[D07.data.id] = REATTRIBUEE.data;
    fireEvent.click(within(box).getByRole('button', { name: 'Attribuer à…' }));
    fireEvent.click(await within(box).findByRole('button', { name: 'Camille Roux · Formation · 1 en cours' }));
    expect(await screen.findByText('Demande attribuée à Camille Roux.')).toBeInTheDocument();
    await waitFor(() => expect(within(box).getByRole('button', { name: 'Réattribuer à…' })).toBeInTheDocument());
    fireEvent.click(within(box).getByRole('button', { name: 'Réattribuer à…' }));
    const names = (await within(box).findAllByRole('option')).map(o => o.textContent);
    expect(names.some(n => n!.startsWith('Julien Petit'))).toBe(false);
    expect(within(screen.getByRole('region', { name: 'Historique' })).getAllByRole('listitem').map(li => li.textContent!.split(' · ').slice(1).join(' · '))).toEqual([
      'Réattribuée de Camille Roux à Julien Petit par Anne Leroy', 'Attribuée à Camille Roux par Anne Leroy', 'Créée par Tom Lefèvre',
    ]);
  });

  it('relecteur : ni « Attribuer à… » dans la file, ni dans le détail', async () => {
    signIn('reviewer', CAMILLE);
    at('/demandes?onglet=non-attribuees');
    await screen.findByRole('table', { name: 'Demandes' });
    expect(screen.queryByRole('button', { name: /^Attribuer à/ })).toBeNull();
    expect(get.mock.calls.map(c => c[0])).not.toContain('/reports/assignees');
  });

  it('pastille de « Mes demandes » : les demandes reçues ; ouvrir l\'onglet la remet à zéro', async () => {
    signIn('reviewer', CAMILLE);
    getWithMeta.mockImplementation(async path => (path.includes('tab=mes_demandes') ? { ...MES_DEMANDES, meta: { ...MES_DEMANDES.meta, received: 1 } } : RECUE) as never);
    at('/demandes?onglet=non-attribuees');
    await screen.findByRole('table', { name: 'Demandes' });
    const mine = screen.getByRole('button', { name: /^Mes demandes/ });
    expect(within(mine).getByLabelText('1 demande reçue')).toHaveTextContent('1');
    fireEvent.click(mine);
    await waitFor(() => expect(post).toHaveBeenCalledWith('/reports/received/seen', {}));
    await waitFor(() => expect(within(screen.getByRole('button', { name: /^Mes demandes/ })).queryByLabelText(/reçue/)).toBeNull());
  });
});

describe('KD-61 : clôturer sans modification', () => {
  it('fenêtre : titre, sous-titre, trois motifs, message obligatoire pour le conseiller, alerte ; rien n\'est envoyé sans motif ni message', async () => {
    signIn('manager', SOPHIE);
    at(`/demandes/${D01_ID}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Clôturer sans modification' }));
    const form = await screen.findByRole('dialog', { name: 'Clôturer sans modifier l\'article' });
    expect(within(form).getByText(`${A01} · signalée par Léa Bernard`)).toBeInTheDocument();
    expect(within(form).getAllByRole('radio').map(r => r.closest('label')!.textContent)).toEqual([
      'Déjà corrigéL\'article a été mis à jour entre-temps. Compte comme signalement traité.',
      'L\'article est justeL\'information en ligne est correcte. Classée sans suite.',
      'Hors du périmètre de la baseLe sujet ne relève pas de la base. Classée sans suite.',
    ]);
    const message = within(form).getByLabelText('Message pour Léa Bernard · obligatoire');
    expect(message).toHaveAttribute('maxlength', '500');
    expect(within(form).getByText('Le conseiller le recevra dans son extension.')).toBeInTheDocument();
    expect(within(form).getByText('Une demande clôturée ne peut plus être rouverte.')).toBeInTheDocument();
    expect(within(form).getAllByRole('button').map(b => b.textContent)).toEqual(expect.arrayContaining(['Annuler', 'Clôturer la demande']));
    fireEvent.click(within(form).getByLabelText(/^Déjà corrigé/));
    fireEvent.change(message, { target: { value: '   ' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Clôturer la demande' }));
    expect(await within(form).findByText('Écrivez un message pour le conseiller.')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
    fireEvent.change(message, { target: { value: ' Le délai de 2 h est ajouté. ' } });
    post.mockResolvedValueOnce(CLOSE_D06.data as never);
    fireEvent.click(within(form).getByRole('button', { name: 'Clôturer la demande' }));
    expect(await screen.findByText('Demande clôturée.')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(`/reports/${D01_ID}/close`, { reason: 'deja_corrige', message: 'Le délai de 2 h est ajouté.' });
  });

  it('sans motif : « Choisissez un motif. » ; refus du back : le message reste dans la fenêtre', async () => {
    signIn('manager', SOPHIE);
    at(`/demandes/${D01_ID}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Clôturer sans modification' }));
    const form = await screen.findByRole('dialog');
    fireEvent.change(within(form).getByRole('textbox'), { target: { value: 'Rien à changer.' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Clôturer la demande' }));
    expect(await within(form).findByText('Choisissez un motif.')).toBeInTheDocument();
    fireEvent.click(within(form).getByLabelText(/^L'article est juste/));
    post.mockRejectedValueOnce(new ApiError(CLOSE_409.error.code, CLOSE_409.error.message, 409));
    fireEvent.click(within(form).getByRole('button', { name: 'Clôturer la demande' }));
    expect(await within(form).findByText('Cette demande est déjà traitée ou classée sans suite.')).toBeInTheDocument();
    expect(within(form).getByRole('textbox')).toHaveValue('Rien à changer.');
  });

  it('demande sans conseiller auteur (qualité) : « Message (gardé dans la demande) », sans l\'aide de l\'extension', async () => {
    signIn('manager', ANNE_ID);
    detail[D05.data.id] = D05.data;
    at(`/demandes/${D05.data.id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Clôturer sans modification' }));
    const form = await screen.findByRole('dialog');
    expect(within(form).getByLabelText('Message (gardé dans la demande)')).toBeInTheDocument();
    expect(within(form).queryByText('Le conseiller le recevra dans son extension.')).toBeNull();
  });

  it('relecteur : pas de « Clôturer sans modification »', async () => {
    signIn('reviewer', CAMILLE);
    detail[D06_ID] = D06_PRISE.data;
    at(`/demandes/${D06_ID}`);
    const box = await screen.findByRole('complementary', { name: 'Que faire de cette demande ?' });
    expect(within(box).queryByRole('button', { name: 'Clôturer sans modification' })).toBeNull();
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

describe('KD-63 : demandes revenues seules dans la file', () => {
  it('jeu Maison Alba après la reprise : d09 et d08 (Thomas Girard, désactivé) en tête de « Non attribuées », 6 en tout', async () => {
    getWithMeta.mockImplementation(async () => QUEUE_REPRISE as never);
    at('/demandes');
    await screen.findByRole('table', { name: 'Demandes' });
    expect(within(screen.getByRole('group', { name: 'Onglets des demandes' })).getAllByRole('button').map(b => b.textContent))
      .toEqual(['Non attribuées6', 'Mes demandes0', 'Toutes13']);
    expect(rows().map(titleOf)).toEqual([
      'Comment prendre rendez-vous pour la livraison d\'un meuble ?', 'Le client peut-il retourner un produit en magasin ?',
      'Réponse manquante : carte cadeau expirée remboursement', 'Comment suivre un colis ?', 'Comment appliquer un geste commercial ?', D04_TITLE,
    ]);
    const d09 = rows()[0];
    expect(cell(d09, 'Origine')).toHaveTextContent('FormationThomas G.');
    expect(within(cell(d09, 'Prise en charge')).getByRole('button', { name: /^Je m'en occupe/ })).toBeInTheDocument();
  });

  it('détail : « Remise dans la file : compte de Thomas Girard désactivé », sans auteur, et « Je m\'en occupe »', async () => {
    signIn('manager', SOPHIE);
    detail[D08_REPRISE.data.id] = D08_REPRISE.data;
    at(`/demandes/${D08_REPRISE.data.id}`);
    const history = await screen.findByRole('region', { name: 'Historique' });
    const lines = within(history).getAllByRole('listitem').map(li => li.textContent);
    expect(lines[0]).toMatch(/· Remise dans la file : compte de Thomas Girard désactivé$/);
    expect(lines[1]).toMatch(/· Prise en charge par Thomas Girard/);
    expect(screen.getByText('Non attribuée')).toBeInTheDocument();
    const box = screen.getByRole('complementary', { name: 'Que faire de cette demande ?' });
    expect(within(box).getAllByRole('button')[0]).toHaveTextContent('Je m\'en occupe');
  });

  it('détail : passée Conseiller, « … n\'a plus le droit de modifier les articles »', async () => {
    signIn('manager', SOPHIE);
    detail[DROITS.data.id] = DROITS.data;
    at(`/demandes/${DROITS.data.id}`);
    const history = await screen.findByRole('region', { name: 'Historique' });
    expect(within(history).getAllByRole('listitem')[0]).toHaveTextContent(/Remise dans la file : Camille Test n'a plus le droit de modifier les articles$/);
  });

  it('les quatre motifs ; sans nom, l\'adresse e-mail que le back envoie ; compte supprimé', () => {
    expect(requeueText('desactive', 'Thomas Girard')).toBe('Remise dans la file : compte de Thomas Girard désactivé');
    expect(requeueText('retire', 'Thomas Girard')).toBe('Remise dans la file : Thomas Girard retiré de l\'organisation');
    expect(requeueText('droits', 'Thomas Girard')).toBe('Remise dans la file : Thomas Girard n\'a plus le droit de modifier les articles');
    const base: RequestEvent = { id: 'e', type: 'remise_dans_la_file', comment: null, createdAt: '2026-12-14T12:00:00Z', actor: null, target: null, source: { id: 'u', name: 'thomas.girard@maison-alba.test' }, reason: null, requeueReason: 'desactive' };
    expect(eventText(base)).toBe('Remise dans la file : compte de thomas.girard@maison-alba.test désactivé');
    expect(eventText({ ...base, source: null, requeueReason: 'supprime' })).toBe('Remise dans la file : compte supprimé');
    // Remise faite par la personne elle-même : inchangé.
    expect(eventText({ ...base, actor: { id: 'c', name: 'Camille Roux' }, requeueReason: null, comment: 'Pas mon périmètre.' })).toBe('Remise dans la file par Camille Roux : Pas mon périmètre.');
    // Back d'avant le lot 4 : le champ manque.
    const { requeueReason: _omitted, ...old } = base;
    expect(eventText({ ...old, actor: { id: 'n', name: 'Nadia Robert' }, comment: 'Compte désactivé.' })).toBe('Remise dans la file par Nadia Robert : Compte désactivé.');
  });
});
