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
import { App } from '../../App';
import { useRequestsBadge } from './lib/badge';
import { erasedText, excerpt, shortCategory } from './lib/texts';
// Réponses réelles du back local sur le jeu « Maison Alba » (KD-56, lot 3, chargé au 14/12/2026).
import NON_ATTRIBUEES from './fixtures/queue-non-attribuees-anne.response.json';
import TOUTES from './fixtures/queue-toutes-anne.response.json';
import QUALITE from './fixtures/queue-toutes-anne-qualite.response.json';
import SANS_CATEGORIE from './fixtures/queue-toutes-anne-sans-categorie.response.json';
import INFO_FAUSSE_COMMANDES from './fixtures/queue-toutes-anne-info-fausse-commandes.response.json';
import VIDE from './fixtures/queue-toutes-anne-vide.response.json';
import CATEGORIES from './fixtures/categories-anne.response.json';
import BADGE_ANNE from './fixtures/badge-anne.response.json';
import D04 from './fixtures/detail-d04-anne.response.json';
import FORM_ANNE from './fixtures/create-form-anne.response.json';
import FORM_CAMILLE from './fixtures/create-form-camille.response.json';
import ASSIGNEES from './fixtures/assignees-julien.response.json';
import GESTE from './fixtures/article-options-geste-camille.response.json';
import CREATED from './fixtures/create-camille.response.json';
import CREATED_FOR_SOPHIE from './fixtures/create-julien-sophie.response.json';
import DETAIL_FOR_SOPHIE from './fixtures/detail-created-julien-sophie.response.json';
import REFUSED_FILE from './fixtures/create-refused-file-camille.response.json';
import LINK from './fixtures/attachment-d04-anne.response.json';

const ANNE = ASSIGNEES.data.find(a => a.name === 'Anne Leroy')!.id;
const SOPHIE = ASSIGNEES.data.find(a => a.name === 'Sophie Martin')!.id;
const CAMILLE = ASSIGNEES.data.find(a => a.name === 'Camille Roux')!.id;
const D04_TITLE = 'Changement des conditions de retour au 1er décembre : 30 jours deviennent 21…';
const COMMANDES = CATEGORIES.data.find(c => c.name === 'Commandes')!.id;

const signIn = (role: UserRole, id: string) => useAuthStore.setState({
  session: { user: { id, email: 'x@test.local', role, onboardingDone: true, emailVerified: true, firstName: 'Alex' }, organization: { id: 'o1', name: 'Maison Alba', slug: 'maison-alba', plan: 'pro', enabledModules: ['knowledge'] } } as AuthSession,
  isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null,
});

let form: unknown = FORM_ANNE.data;
let detail: Record<string, unknown> = {};
const getWithMeta = vi.mocked(apiClient.getWithMeta), get = vi.mocked(apiClient.get), postForm = vi.mocked(apiClient.postForm);
const queueCalls = () => getWithMeta.mock.calls.map(c => c[0]).filter(p => p.startsWith('/reports'));
const lastQueue = () => queueCalls().slice(-1)[0];

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname}{location.search}</output>;
}
const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /><Where /></MemoryRouter>);
const where = () => screen.getByTestId('where').textContent;
const rows = () => within(screen.getByRole('table', { name: 'Demandes' })).getAllByRole('row').slice(1);
const titles = () => rows().map(tr => tr.querySelector('.request-row__link')!.textContent);
const filters = () => screen.getByRole('group', { name: 'Filtrer les demandes' });
const dialog = () => screen.getByRole('dialog', { name: 'Nouvelle demande' });
const file = (name: string, size: number, type = 'application/pdf') => {
  const f = new File(['%PDF-'], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};
const sent = () => Object.fromEntries([...(postForm.mock.calls[0][1] as FormData).entries()].map(([k, v]) => [k, typeof v === 'string' ? v : (v as File).name]));

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-14T17:00:00Z'));
  useRequestsBadge.setState({ count: null });
  form = FORM_ANNE.data;
  detail = { [D04.data.id]: D04.data, [DETAIL_FOR_SOPHIE.data.id]: DETAIL_FOR_SOPHIE.data };
  signIn('manager', ANNE);
  getWithMeta.mockImplementation(async path => {
    if (path.includes('origin=formation')) return VIDE as never;
    if (path.includes('origin=qualite')) return QUALITE as never;
    if (path.includes('category=none')) return SANS_CATEGORIE as never;
    if (path.includes('type=info_fausse')) return INFO_FAUSSE_COMMANDES as never;
    if (path.includes('tab=toutes')) return TOUTES as never;
    return NON_ATTRIBUEES as never;
  });
  get.mockImplementation(async path => {
    if (path === '/auth/me') { const s = useAuthStore.getState().session!; return { user: s.user, organization: s.organization } as never; }
    if (path === '/reports/badge') return BADGE_ANNE.data as never;
    if (path === '/categories') return CATEGORIES.data as never;
    if (path === '/reports/create-form') return form as never;
    if (path === '/reports/assignees') return ASSIGNEES.data as never;
    if (path.startsWith('/reports/article-options')) return GESTE.data as never;
    if (path.endsWith('/attachment')) return LINK.data as never;
    const id = path.match(/^\/reports\/([0-9a-f-]{36})$/)?.[1];
    if (id && detail[id]) return detail[id] as never;
    return [] as never;
  });
});
afterEach(() => { vi.useRealTimers(); });

describe('textes', () => {
  it('titre tiré de la description : coupé à la fin d\'un mot vers 80 caractères, avec « … »', () => {
    expect(excerpt(D04.data.comment!)).toBe(D04_TITLE);
    expect(D04_TITLE.length).toBeLessThanOrEqual(81);
    expect(excerpt('Court.')).toBe('Court.');
    expect(excerpt('x'.repeat(100))).toBe(`${'x'.repeat(80)}…`);
  });
  it('catégorie coupée à 25 caractères, « … » compris, comme l\'extension', () => {
    expect(shortCategory('Retours, échanges et remboursements')).toBe('Retours, échanges et rem…');
    expect(shortCategory('Retours, échanges et remboursements')).toHaveLength(25);
    expect(shortCategory('Commandes')).toBe('Commandes');
  });
  it('pièce jointe effacée : la date et la durée', () => {
    expect(erasedText('2027-03-14T03:00:00Z')).toBe('Pièce jointe effacée le 14 mars 2027 (conservation de 90 jours après la clôture).');
  });
});

describe('KD-62 : créer une demande', () => {
  it('« Nouvelle demande » en haut à droite ; la fenêtre s\'ouvre au-dessus de la file, onglet et filtres gardés', async () => {
    at('/demandes?onglet=toutes');
    await screen.findByRole('table', { name: 'Demandes' });
    fireEvent.change(within(filters()).getByLabelText('Origine'), { target: { value: 'qualite' } });
    await waitFor(() => expect(lastQueue()).toBe('/reports?tab=toutes&page=1&origin=qualite'));
    const header = screen.getByRole('heading', { level: 1, name: 'Demandes de mise à jour' }).closest('header')!;
    fireEvent.click(within(header).getByRole('button', { name: 'Nouvelle demande' }));
    expect(await screen.findByRole('dialog', { name: 'Nouvelle demande' })).toBeInTheDocument();
    // Les champs, dans l'ordre.
    await within(dialog()).findByLabelText('Attribuer à · facultatif');
    expect([...dialog().querySelectorAll('.field-label')].map(l => l.textContent)).toEqual([
      'Type · obligatoire', 'Article concerné · facultatif', 'Description · obligatoire', 'Pièce jointe · facultative', 'Attribuer à · facultatif',
    ]);
    expect(dialog().querySelector('.new-request__origin-fixed')).toHaveTextContent('Origine : Qualité (votre équipe)');
    expect([...(within(dialog()).getByLabelText('Type · obligatoire') as HTMLSelectElement).options].map(o => o.text))
      .toEqual(['Choisir un type', 'Nouvelle procédure', 'Info fausse', 'Il manque une info', 'Difficile à comprendre']);
    expect(within(dialog()).getByText('Laissez vide si la demande touche plusieurs articles ou un nouveau sujet.')).toBeInTheDocument();
    expect(within(dialog()).getByText('Un fichier PDF ou Word, 10 Mo au maximum.')).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(where()).toBe('/demandes?onglet=toutes');
    expect(within(filters()).getByLabelText('Origine')).toHaveValue('qualite');
  });

  it('sans type ni description : les deux messages sous leur champ, rien n\'est envoyé', async () => {
    at('/demandes');
    fireEvent.click(await screen.findByRole('button', { name: 'Nouvelle demande' }));
    await within(await screen.findByRole('dialog')).findByLabelText('Attribuer à · facultatif');
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Créer la demande' }));
    expect(await within(dialog()).findByText('Choisissez un type.')).toHaveAttribute('id', 'new-request-type-error');
    expect(within(dialog()).getByText('Décrivez la demande.')).toHaveAttribute('id', 'new-request-description-error');
    expect(within(dialog()).getByLabelText('Type · obligatoire')).toHaveAttribute('aria-describedby', 'new-request-type-error');
    expect(postForm).not.toHaveBeenCalled();
  });

  it('u07 (Formation, sans droit d\'attribuer) : pas de « Attribuer à » ; nouvelle procédure sans article, avec une note de service en PDF', async () => {
    signIn('reviewer', CAMILLE);
    form = FORM_CAMILLE.data;
    postForm.mockResolvedValue(CREATED.data as never);
    at('/demandes');
    fireEvent.click(await screen.findByRole('button', { name: 'Nouvelle demande' }));
    await within(await screen.findByRole('dialog')).findByText('Formation');
    expect(within(dialog()).queryByLabelText('Attribuer à · facultatif')).toBeNull();
    expect(get.mock.calls.map(c => c[0])).not.toContain('/reports/assignees');

    fireEvent.change(within(dialog()).getByLabelText('Type · obligatoire'), { target: { value: 'nouvelle_procedure' } });
    fireEvent.change(within(dialog()).getByLabelText('Description · obligatoire'), { target: { value: CREATED.data.comment } });
    const input = dialog().querySelector('input[type=file]') as HTMLInputElement;
    expect(input).toHaveAttribute('accept', expect.stringContaining('.pdf,.doc,.docx'));
    fireEvent.change(input, { target: { files: [file('Procédure reprise meubles.pdf', 250 * 1024)] } });
    expect(within(dialog()).getByText('Procédure reprise meubles.pdf · 250 Ko')).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Créer la demande' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(postForm).toHaveBeenCalledWith('/reports/requests', expect.any(FormData));
    expect(sent()).toEqual({ type: 'nouvelle_procedure', description: CREATED.data.comment, attachment: 'Procédure reprise meubles.pdf' });
    expect(await screen.findByText('Demande créée.')).toBeInTheDocument();
    // La file et la pastille sont relues.
    await waitFor(() => expect(queueCalls()).toHaveLength(2));
  });

  it('fichier de 15 Mo ou image : « Fichier refusé : PDF ou Word, 10 Mo au maximum. » ; on peut retirer le fichier choisi', async () => {
    at('/demandes');
    fireEvent.click(await screen.findByRole('button', { name: 'Nouvelle demande' }));
    await within(await screen.findByRole('dialog')).findByLabelText('Attribuer à · facultatif');
    const input = () => dialog().querySelector('input[type=file]') as HTMLInputElement;
    for (const bad of [file('note.pdf', 15 * 1024 * 1024), file('photo.png', 20 * 1024, 'image/png')]) {
      fireEvent.change(input(), { target: { files: [bad] } });
      expect(within(dialog()).getByText('Fichier refusé : PDF ou Word, 10 Mo au maximum.')).toHaveAttribute('role', 'alert');
    }
    fireEvent.change(input(), { target: { files: [file('note.docx', 2 * 1024 * 1024)] } });
    expect(within(dialog()).queryByText('Fichier refusé : PDF ou Word, 10 Mo au maximum.')).toBeNull();
    expect(within(dialog()).getByText('note.docx · 2 Mo')).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Retirer le fichier note.docx' }));
    expect(within(dialog()).queryByText(/note\.docx/)).toBeNull();
    expect(within(dialog()).getByRole('button', { name: 'Joindre un fichier' })).toBeInTheDocument();
  });

  it('type réel refusé par le serveur : le message sous « Pièce jointe », la fenêtre reste ouverte', async () => {
    postForm.mockRejectedValue(new ApiError(REFUSED_FILE.error.code, REFUSED_FILE.error.message, 422));
    at('/demandes');
    fireEvent.click(await screen.findByRole('button', { name: 'Nouvelle demande' }));
    await within(await screen.findByRole('dialog')).findByLabelText('Attribuer à · facultatif');
    fireEvent.change(within(dialog()).getByLabelText('Type · obligatoire'), { target: { value: 'nouvelle_procedure' } });
    fireEvent.change(within(dialog()).getByLabelText('Description · obligatoire'), { target: { value: 'x' } });
    fireEvent.change(dialog().querySelector('input[type=file]')!, { target: { files: [file('faux.pdf', 1024)] } });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Créer la demande' }));
    expect(await within(dialog()).findByText('Fichier refusé : PDF ou Word, 10 Mo au maximum.')).toHaveAttribute('id', 'new-request-file-error');
    expect(screen.getByRole('dialog', { name: 'Nouvelle demande' })).toBeInTheDocument();
  });

  it('u10 (Qualité) : « geste » propose a30 ; info fausse attribuée à Sophie Martin ; « Moi-même » puis la liste du lot 2', async () => {
    signIn('manager', ASSIGNEES.data.find(a => a.name === 'Julien Petit')!.id);
    postForm.mockResolvedValue(CREATED_FOR_SOPHIE.data as never);
    at('/demandes');
    fireEvent.click(await screen.findByRole('button', { name: 'Nouvelle demande' }));
    const assign = await within(await screen.findByRole('dialog')).findByLabelText('Attribuer à · facultatif') as HTMLSelectElement;
    await waitFor(() => expect(assign.options.length).toBeGreaterThan(2));
    expect([...assign.options].map(o => o.text)).toEqual([
      'Laisser non attribuée', 'Moi-même', 'Anne Leroy · Qualité · 0 en cours', 'Sophie Martin · Qualité · 2 en cours', 'Nadia Robert · Qualité · 0 en cours', 'Camille Roux · Formation · 1 en cours',
    ]);
    fireEvent.change(within(dialog()).getByLabelText('Type · obligatoire'), { target: { value: 'info_fausse' } });
    fireEvent.change(within(dialog()).getByLabelText('Article concerné · facultatif'), { target: { value: 'geste' } });
    const option = await within(dialog()).findByRole('button', { name: /Comment appliquer un geste commercial \?/ }, { timeout: 2000 });
    expect(get.mock.calls.map(c => c[0])).toContain('/reports/article-options?q=geste');
    fireEvent.click(option);
    expect(within(dialog()).getByRole('button', { name: 'Retirer l\'article Comment appliquer un geste commercial ?' })).toBeInTheDocument();
    fireEvent.change(within(dialog()).getByLabelText('Description · obligatoire'), { target: { value: 'Ancien plafond appliqué.' } });
    fireEvent.change(assign, { target: { value: SOPHIE } });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Créer la demande' }));
    await waitFor(() => expect(postForm).toHaveBeenCalled());
    expect(sent()).toEqual({ type: 'info_fausse', description: 'Ancien plafond appliqué.', articleId: GESTE.data[0].id, assigneeId: SOPHIE });
    expect(await screen.findByText('Demande créée et attribuée à Sophie Martin.')).toBeInTheDocument();
  });

  it('auteur sans équipe Qualité ni Formation : « Origine » obligatoire, « Choisissez une origine. »', async () => {
    form = { origin: null, canAssign: true };
    postForm.mockResolvedValue(CREATED.data as never);
    at('/demandes');
    fireEvent.click(await screen.findByRole('button', { name: 'Nouvelle demande' }));
    const origins = await within(await screen.findByRole('dialog')).findByRole('group', { name: 'Origine · obligatoire' });
    expect(within(origins).getAllByRole('radio').map(r => r.closest('label')!.textContent)).toEqual(['Qualité', 'Formation']);
    fireEvent.change(within(dialog()).getByLabelText('Type · obligatoire'), { target: { value: 'difficile' } });
    fireEvent.change(within(dialog()).getByLabelText('Description · obligatoire'), { target: { value: 'x' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Créer la demande' }));
    expect(await within(dialog()).findByText('Choisissez une origine.')).toBeInTheDocument();
    expect(postForm).not.toHaveBeenCalled();
    fireEvent.click(within(origins).getByLabelText('Formation'));
    fireEvent.change(within(dialog()).getByLabelText('Attribuer à · facultatif'), { target: { value: 'self' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Créer la demande' }));
    await waitFor(() => expect(postForm).toHaveBeenCalled());
    expect(sent()).toMatchObject({ origin: 'formation', assigneeId: ANNE });
  });
});

describe('KD-62 : le détail d\'une demande créée', () => {
  it('d04 : titre tiré de la description, « Créée par … · Origine : Formation », « Description », « Pièce jointe » téléchargeable par un lien signé', async () => {
    const assign = vi.fn();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, assign } });
    at(`/demandes/${D04.data.id}?onglet=toutes`);
    expect(await screen.findByRole('heading', { level: 1, name: D04_TITLE })).toBeInTheDocument();
    expect(screen.getByText(/^Créée par/)).toHaveTextContent('Créée par Camille Roux · 12 déc. 2026 à 14 h 00 · Origine : Formation');
    expect(screen.getByRole('region', { name: 'Description' })).toHaveTextContent(D04.data.comment!);
    expect(screen.queryByRole('region', { name: 'Commentaire du conseiller' })).toBeNull();
    const pj = screen.getByRole('region', { name: 'Pièce jointe' });
    expect(within(pj).getByText(D04.data.attachment!.name)).toBeInTheDocument();
    expect(within(pj).getByText('1 Ko')).toBeInTheDocument();
    fireEvent.click(within(pj).getByRole('button', { name: `Télécharger ${D04.data.attachment!.name}` }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith(LINK.data.url));
    expect(get).toHaveBeenCalledWith(`/reports/${D04.data.id}/attachment`);
    expect(screen.getByRole('region', { name: 'Historique' })).toHaveTextContent('Créée par Camille Roux (Formation)');
  });

  it('créée par Julien Petit (Qualité) pour Sophie Martin : historique « Créée par … (Qualité) » puis « Attribuée à Sophie Martin »', async () => {
    signIn('reviewer', SOPHIE);
    at(`/demandes/${DETAIL_FOR_SOPHIE.data.id}?onglet=mes-demandes`);
    const history = await screen.findByRole('region', { name: 'Historique' });
    expect([...history.querySelectorAll('li')].map(li => li.textContent!.split(' · ').slice(1).join(' · '))).toEqual([
      'Attribuée à Sophie Martin par Julien Petit', 'Créée par Julien Petit (Qualité)',
    ]);
  });

  it('pièce jointe effacée 90 jours après la clôture : la mention à la place du lien', async () => {
    detail[D04.data.id] = { ...D04.data, attachment: null, attachmentErasedAt: '2027-03-14T03:00:00.000Z', hasAttachment: false };
    at(`/demandes/${D04.data.id}`);
    const pj = await screen.findByRole('region', { name: 'Pièce jointe' });
    expect(pj).toHaveTextContent('Pièce jointe effacée le 14 mars 2027 (conservation de 90 jours après la clôture).');
    expect(within(pj).queryByRole('button')).toBeNull();
  });
});

describe('KD-64 : filtrer la file', () => {
  it('« Filtrer » : trois listes sur une ligne, sous les onglets ; catégories coupées à 25 caractères, nom complet au survol', async () => {
    at('/demandes');
    await screen.findByRole('table', { name: 'Demandes' });
    const group = filters();
    expect(group).toHaveTextContent(/^Filtrer/);
    expect(screen.getByRole('group', { name: 'Onglets des demandes' }).compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const options = (label: string) => [...(within(group).getByLabelText(label) as HTMLSelectElement).options];
    expect(options('Origine').map(o => o.text)).toEqual(['Toutes les origines', 'Conseiller', 'Qualité', 'Formation']);
    expect(options('Type').map(o => o.text)).toEqual(['Tous les types', 'Info fausse', 'Il manque une info', 'Difficile à comprendre', 'Réponse manquante', 'Nouvelle procédure']);
    await waitFor(() => expect(options('Catégorie').length).toBe(10));
    expect(options('Catégorie').map(o => o.text).slice(0, 5)).toEqual(['Toutes les catégories', 'Sans catégorie', 'Commandes', 'Livraison et suivi des c…', 'Retours, échanges et rem…']);
    expect(options('Catégorie')[3]).toHaveAttribute('title', 'Livraison et suivi des colis');
    expect(within(group).queryByRole('button', { name: 'Effacer les filtres' })).toBeNull();
  });

  it('« Toutes » + « Qualité » : seulement d05, compteurs des onglets filtrés ; « Effacer les filtres »', async () => {
    at('/demandes?onglet=toutes');
    await screen.findByRole('table', { name: 'Demandes' });
    fireEvent.change(within(filters()).getByLabelText('Origine'), { target: { value: 'qualite' } });
    await waitFor(() => expect(titles()).toEqual(['Comment appliquer un geste commercial ?']));
    expect(lastQueue()).toBe('/reports?tab=toutes&page=1&origin=qualite');
    expect(screen.getByRole('button', { name: /^Toutes/ })).toHaveTextContent(`Toutes${QUALITE.meta.counts.toutes}`);
    fireEvent.click(within(filters()).getByRole('button', { name: 'Effacer les filtres' }));
    await waitFor(() => expect(rows()).toHaveLength(13));
    expect(lastQueue()).toBe('/reports?tab=toutes&page=1');
    expect(sessionStorage.length).toBe(0);
  });

  it('« Info fausse » puis « Commandes » : d01 et d02 ; « Sans catégorie » : d04 et d07', async () => {
    at('/demandes?onglet=toutes');
    await screen.findByRole('table', { name: 'Demandes' });
    fireEvent.change(within(filters()).getByLabelText('Type'), { target: { value: 'info_fausse' } });
    await waitFor(() => expect(within(filters()).getByLabelText('Catégorie').querySelectorAll('option')).toHaveLength(10));
    fireEvent.change(within(filters()).getByLabelText('Catégorie'), { target: { value: COMMANDES } });
    await waitFor(() => expect(lastQueue()).toBe(`/reports?tab=toutes&page=1&type=info_fausse&category=${COMMANDES}`));
    await waitFor(() => expect(titles()).toEqual(INFO_FAUSSE_COMMANDES.data.map(r => r.article!.title)));
    expect(INFO_FAUSSE_COMMANDES.data.map(r => r.comment)).toEqual([
      'Le client dit qu\'il a pu modifier son adresse après l\'expédition, depuis l\'appli.', 'Un client a modifié l\'adresse dans l\'appli 1 h après l\'expédition.',
    ]);
    fireEvent.change(within(filters()).getByLabelText('Type'), { target: { value: '' } });
    fireEvent.change(within(filters()).getByLabelText('Catégorie'), { target: { value: 'none' } });
    await waitFor(() => expect(lastQueue()).toBe('/reports?tab=toutes&page=1&category=none'));
    await waitFor(() => expect(titles()).toEqual(['Réponse manquante : carte cadeau expirée remboursement', D04_TITLE].sort((a, b) => titles().indexOf(a) - titles().indexOf(b))));
    expect(titles()).toHaveLength(2);
  });

  it('les filtres restent en changeant d\'onglet, en ouvrant une demande puis en revenant (lien retour)', async () => {
    signIn('manager', ANNE);
    at('/demandes?onglet=toutes');
    await screen.findByRole('table', { name: 'Demandes' });
    fireEvent.change(within(filters()).getByLabelText('Catégorie'), { target: { value: 'none' } });
    await waitFor(() => expect(titles()).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: /^Non attribuées/ }));
    await waitFor(() => expect(lastQueue()).toBe('/reports?tab=non_attribuees&page=1&category=none'));
    fireEvent.click(screen.getByRole('button', { name: /^Toutes/ }));
    await waitFor(() => expect(titles()).toContain(D04_TITLE));
    fireEvent.click(screen.getByRole('link', { name: D04_TITLE }));
    expect(await screen.findByRole('heading', { level: 1, name: D04_TITLE })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: /Demandes · Toutes/ }));
    await waitFor(() => expect(where()).toBe('/demandes?onglet=toutes'));
    await waitFor(() => expect(lastQueue()).toBe('/reports?tab=toutes&page=1&category=none'));
    expect(within(filters()).getByLabelText('Catégorie')).toHaveValue('none');
  });

  it('pendant la session du navigateur : relus en revenant sur la file', async () => {
    sessionStorage.setItem('knowdesk.requests.filters', JSON.stringify({ origin: 'qualite' }));
    at('/demandes?onglet=toutes');
    await waitFor(() => expect(queueCalls()[0]).toBe('/reports?tab=toutes&page=1&origin=qualite'));
    expect(within(filters()).getByLabelText('Origine')).toHaveValue('qualite');
  });

  it('aucun résultat : « Aucune demande ne correspond à ces filtres. » et « Effacer les filtres »', async () => {
    at('/demandes?onglet=toutes');
    await screen.findByRole('table', { name: 'Demandes' });
    fireEvent.change(within(filters()).getByLabelText('Origine'), { target: { value: 'formation' } });
    fireEvent.change(within(filters()).getByLabelText('Type'), { target: { value: 'difficile' } });
    const empty = (await screen.findByText('Aucune demande ne correspond à ces filtres.')).closest('[role=status]') as HTMLElement;
    expect(screen.queryByRole('table', { name: 'Demandes' })).toBeNull();
    fireEvent.click(within(empty).getByRole('button', { name: 'Effacer les filtres' }));
    await waitFor(() => expect(rows()).toHaveLength(13));
  });
});
