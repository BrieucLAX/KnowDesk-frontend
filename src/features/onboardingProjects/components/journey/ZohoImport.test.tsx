import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../api/onboardingApi', () => ({
  onboardingApi: {
    getBaseImport: vi.fn(), getNotice: vi.fn(), uploadBase: vi.fn(), previewZendesk: vi.fn(), startZendesk: vi.fn(),
    connectZoho: vi.fn(), zohoCallback: vi.fn(), previewZoho: vi.fn(), startZoho: vi.fn(), cancelZoho: vi.fn(),
  },
}));

import { onboardingApi } from '../../api/onboardingApi';
import { ApiError } from '../../../../shared/lib/apiClient';
import { BaseImportStep } from './BaseImportStep';
import { ZohoReturnPage } from '../zoho/ZohoReturnPage';
import type { BaseImportState } from '../../lib/baseImport';
import { rememberZohoProject, zohoWarning, type ZohoPreview } from '../../lib/zoho';
import UNAVAILABLE from '../../fixtures/zoho/zoho-indisponible.json';
import CONNECTED from '../../fixtures/zoho/zoho-connecte.json';
import PREVIEW from '../../fixtures/zoho/zoho-apercu.json';
import PREVIEW_ORGS from '../../fixtures/zoho/zoho-apercu-organisations.json';
import PREVIEW_LOCALES from '../../fixtures/zoho/zoho-apercu-langues.json';
import PREVIEW_QUOTA from '../../fixtures/zoho/zoho-apercu-quota.json';
import STARTED from '../../fixtures/zoho/zoho-demarre.json';
import QUOTA_FAILED from '../../fixtures/zoho/zoho-echec-quota.json';
import IMPORTED from '../../fixtures/zoho/zoho-importee.json';
import PREPARATION_FAILED from '../../fixtures/zoho/zoho-preparation-echec.json';
import RETURN_CONNECTED from '../../fixtures/zoho/zoho-retour-connecte.json';
import RETURN_DENIED from '../../fixtures/zoho/zoho-retour-refus.json';
import RETURN_EXPIRED from '../../fixtures/zoho/zoho-retour-expire.json';
import RETURN_INVALID from '../../fixtures/zoho/zoho-retour-invalide.json';

/**
 * KD-82 (lot 3) : « Importer depuis Zoho Desk » à l'étape « Base existante » et la page de retour de
 * Zoho, sur les réponses réelles du back local (fixtures/zoho/*.json, faux Zoho Desk rempli d'Ondine,
 * `KD_ZOHO_FRONT_DIR`).
 */
const api = vi.mocked(onboardingApi);
const clone = <T,>(v: unknown): T => JSON.parse(JSON.stringify(v)) as T;
const NOTICE = { version: 'v', text: 'Texte', sha256: 'h', acceptedAt: '2026-12-10T08:00:00Z' };
const state = (v: unknown) => clone<BaseImportState>(v);

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.getNotice.mockResolvedValue(NOTICE);
  api.getBaseImport.mockResolvedValue(state({ ...UNAVAILABLE, zohoAvailable: true }));
  window.localStorage.clear();
});

const step = (journey: 'base' | 'base_documents' = 'base') =>
  render(<MemoryRouter><BaseImportStep projectId="p1" onContinue={() => {}} journey={journey} /></MemoryRouter>);

describe('KD-82 : l\'option Zoho Desk', () => {
  it('sans les variables sur le serveur : l\'option n\'apparaît pas', async () => {
    api.getBaseImport.mockResolvedValue(state(UNAVAILABLE));
    step();
    expect(await screen.findByRole('radio', { name: 'Importer depuis Zendesk' })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Importer depuis Zoho Desk' })).not.toBeInTheDocument();
  });

  it.each(['base', 'base_documents'] as const)('parcours %s : à côté du fichier et de Zendesk ; « Se connecter avec Zoho » part chez Zoho, projet retenu', async journey => {
    const navigate = vi.fn();
    const assign = vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign: navigate } as Location);
    api.connectZoho.mockResolvedValue({ authorizeUrl: 'https://accounts.zoho.com/oauth/v2/auth?state=etat-1', state: 'etat-1', expiresInSeconds: 600 });
    step(journey);
    const radios = await screen.findAllByRole('radio');
    expect(radios.map(r => r.textContent)).toEqual(['Déposer un fichier', 'Importer depuis Zendesk', 'Importer depuis Zoho Desk']);
    fireEvent.click(screen.getByRole('radio', { name: 'Importer depuis Zoho Desk' }));
    expect(screen.getByText(/sans rien y modifier, et reprend tous ses articles/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Se connecter avec Zoho' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('https://accounts.zoho.com/oauth/v2/auth?state=etat-1'));
    expect(JSON.parse(window.localStorage.getItem('knowdesk.zoho.etat-1')!).projectId).toBe('p1');
    // Aucun mot technique à l'écran.
    expect(document.body.textContent).not.toMatch(/OAuth|jeton|API/);
    assign.mockRestore();
  });
});

describe('KD-82 : après la connexion, l\'aperçu', () => {
  it('une organisation, deux catégories (toutes par défaut), nombres, détail et avertissement ; import', async () => {
    api.getBaseImport.mockResolvedValue(state(CONNECTED));
    api.previewZoho.mockResolvedValue(clone<ZohoPreview>(PREVIEW));
    api.startZoho.mockResolvedValue(state(STARTED));
    step();
    // De retour de Zoho, le choix « Zoho Desk » est ouvert.
    expect(await screen.findByText('41 articles · 12 rubriques')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Importer depuis Zoho Desk' })).toHaveAttribute('aria-checked', 'true');
    expect(api.previewZoho).toHaveBeenCalledWith('p1', { zohoId: CONNECTED.zoho!.id });
    expect(screen.queryByLabelText('Organisation Zoho Desk')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Langue à importer')).not.toBeInTheDocument();
    expect(screen.getByText('dont 4 internes, 1 brouillon, 2 en relecture, 1 dépublié et 1 expiré')).toBeInTheDocument();
    expect(screen.getByText('Votre base contient 4 articles internes, 1 expiré, 1 dépublié, 2 en relecture et 1 brouillon. '
      + 'Ils seront importés comme les autres, visibles de tous les publics après publication. Vérifiez-les avant de publier.')).toBeInTheDocument();
    expect(screen.queryByText(/limite le nombre de lectures/)).not.toBeInTheDocument();
    // Une seule catégorie : les nombres suivent.
    fireEvent.click(screen.getByRole('checkbox', { name: /Base de connaissances/ }));
    expect(screen.getByText('1 article · 1 rubrique')).toBeInTheDocument();
    expect(screen.getByText('Votre base contient 1 article interne. Il sera importé comme les autres, visible de tous les publics après publication. Vérifiez-le avant de publier.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Importer l\'article' }));
    await waitFor(() => expect(api.startZoho).toHaveBeenCalledWith('p1',
      { zohoId: CONNECTED.zoho!.id, orgId: '20001234', rootCategoryIds: ['5000000000002'], locale: null }));
    expect(await screen.findByText(/Import depuis Zoho Desk \(« demo »\) en cours/)).toBeInTheDocument();
  });

  it('toutes les catégories : la liste vide est envoyée (tout importer)', async () => {
    api.getBaseImport.mockResolvedValue(state(CONNECTED));
    api.previewZoho.mockResolvedValue(clone<ZohoPreview>(PREVIEW));
    api.startZoho.mockResolvedValue(state(STARTED));
    step();
    fireEvent.click(await screen.findByRole('button', { name: 'Importer les 41 articles' }));
    await waitFor(() => expect(api.startZoho).toHaveBeenCalledWith('p1', expect.objectContaining({ rootCategoryIds: [], locale: null })));
  });

  it('plusieurs organisations : à choisir d\'abord', async () => {
    api.getBaseImport.mockResolvedValue(state(CONNECTED));
    api.previewZoho.mockResolvedValueOnce(clone<ZohoPreview>(PREVIEW_ORGS)).mockResolvedValueOnce(clone<ZohoPreview>(PREVIEW));
    step();
    const select = await screen.findByLabelText('Organisation Zoho Desk');
    expect(within(select).getAllByRole('option').map(o => o.textContent)).toEqual(['Choisissez une organisation', 'demo', 'autre']);
    expect(screen.queryByRole('button', { name: /Importer/ })).not.toBeInTheDocument();
    fireEvent.change(select, { target: { value: '20001234' } });
    expect(await screen.findByText('41 articles · 12 rubriques')).toBeInTheDocument();
    expect(api.previewZoho).toHaveBeenLastCalledWith('p1', { zohoId: CONNECTED.zoho!.id, orgId: '20001234' });
  });

  it('plusieurs langues : le choix s\'affiche, la langue d\'origine par défaut', async () => {
    api.getBaseImport.mockResolvedValue(state(CONNECTED));
    api.previewZoho.mockResolvedValue(clone<ZohoPreview>(PREVIEW_LOCALES));
    api.startZoho.mockResolvedValue(state(STARTED));
    step();
    const select = await screen.findByLabelText('Langue à importer');
    expect(select).toHaveValue('');
    expect(within(select).getAllByRole('option').map(o => o.textContent)).toEqual(['Langue d\'origine de chaque article', 'anglais (en)', 'français (fr)']);
    fireEvent.change(select, { target: { value: 'en' } });
    fireEvent.click(screen.getByRole('button', { name: /Importer les/ }));
    await waitFor(() => expect(api.startZoho).toHaveBeenCalledWith('p1', expect.objectContaining({ locale: 'en' })));
  });

  it('quota du jour insuffisant : l\'avertissement ; en échec, le message du back', async () => {
    api.getBaseImport.mockResolvedValue(state(CONNECTED));
    api.previewZoho.mockResolvedValue(clone<ZohoPreview>(PREVIEW_QUOTA));
    const { unmount } = step();
    expect(await screen.findByText(/limite le nombre de lectures par jour/)).toBeInTheDocument();
    unmount();
    api.getBaseImport.mockResolvedValue(state(QUOTA_FAILED));
    step();
    expect(await screen.findByRole('alert')).toHaveTextContent('L\'import depuis Zoho Desk n\'a pas abouti. Le quota d\'appels de votre Zoho Desk pour aujourd\'hui est presque épuisé');
    // On peut recommencer : le bouton de connexion revient.
    fireEvent.click(screen.getByRole('radio', { name: 'Importer depuis Zoho Desk' }));
    expect(screen.getByRole('button', { name: 'Se connecter avec Zoho' })).toBeInTheDocument();
  });

  it('« Annuler la connexion à Zoho » : la connexion est fermée', async () => {
    api.getBaseImport.mockResolvedValue(state(CONNECTED));
    api.previewZoho.mockResolvedValue(clone<ZohoPreview>(PREVIEW));
    api.cancelZoho.mockResolvedValue(state({ ...CONNECTED, zoho: null }));
    step();
    fireEvent.click(await screen.findByRole('button', { name: 'Annuler la connexion à Zoho' }));
    await waitFor(() => expect(api.cancelZoho).toHaveBeenCalledWith('p1', CONNECTED.zoho!.id));
    expect(await screen.findByRole('button', { name: 'Se connecter avec Zoho' })).toBeInTheDocument();
  });

  it('accès retiré chez Zoho pendant le choix : le message, et l\'état relu', async () => {
    api.getBaseImport.mockResolvedValueOnce(state(CONNECTED)).mockResolvedValue(state({ ...CONNECTED, zoho: null }));
    api.previewZoho.mockRejectedValue(new ApiError('ZOHO_AUTH', 'Zoho a refusé la connexion, ou l\'accès a été retiré. Reconnectez-vous avec Zoho.', 422));
    step();
    expect(await screen.findByRole('alert')).toHaveTextContent('Reconnectez-vous avec Zoho.');
    await waitFor(() => expect(api.getBaseImport).toHaveBeenCalledTimes(2));
  });
});

describe('KD-82 : le bilan', () => {
  it('articles importés, images non reprises, pièces jointes non importées, articles absents dans la langue ; préparation en échec : se reconnecter', async () => {
    const imported = state(IMPORTED);
    imported.zoho!.imagesNotFound = [{ article: 'Plan d\'accès' }];
    imported.zoho!.filesNotKept = [{ name: 'grille.pdf', article: 'Tarifs 2026' }];
    imported.zoho!.counts!.notTranslated = 2;
    api.getBaseImport.mockResolvedValue(imported);
    const { unmount } = step();
    expect(await screen.findByText(/42 articles importés · \d+ images? · 0 fichier ignoré/)).toBeInTheDocument();
    // Images non reprises (celles que Zoho n'a pas fournies comprises) : la ligne de la synthèse, une seule fois.
    expect(screen.getByText(/2 images non reprises/)).toBeInTheDocument();
    expect(screen.queryByText(/images? manquantes?/)).not.toBeInTheDocument();
    expect(screen.getByText('2 articles n\'existent pas dans la langue choisie : ils n\'ont pas été importés.')).toBeInTheDocument();
    const files = screen.getByText(/1 pièce jointe non importée/);
    fireEvent.click(within(files).getByRole('button', { name: 'Voir la liste' }));
    expect(screen.getByRole('list', { name: 'Pièces jointes non importées' })).toHaveTextContent('Tarifs 2026 · grille.pdf');
    unmount();
    api.getBaseImport.mockResolvedValue(state(PREPARATION_FAILED));
    step();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('L\'import depuis Zoho Desk n\'a pas abouti.');
    expect(alert).toHaveTextContent('Reconnectez-vous à Zoho');
    expect(alert.textContent).not.toMatch(/fichier/i);
  });
});

describe('KD-82 : l\'avertissement, accords', () => {
  const by = (o: Partial<Record<'draft' | 'review' | 'expired' | 'unpublished', number>>) => ({ published: 0, draft: 0, review: 0, expired: 0, unpublished: 0, ...o });
  it.each([
    [{ agents: 0, byStatus: by({}) }, null],
    [{ agents: 3, byStatus: by({ expired: 2, unpublished: 1, draft: 4 }) }, 'Votre base contient 3 articles internes, 2 expirés, 1 dépublié et 4 brouillons. Ils seront'],
    [{ agents: 0, byStatus: by({ expired: 1, draft: 2 }) }, 'Votre base contient 1 article expiré et 2 brouillons. Ils seront'],
    [{ agents: 0, byStatus: by({ draft: 1 }) }, 'Votre base contient 1 brouillon. Il sera importé comme les autres, visible'],
    [{ agents: 0, byStatus: by({ unpublished: 2 }) }, 'Votre base contient 2 articles dépubliés. Ils seront'],
    [{ agents: 1, byStatus: by({ review: 1 }) }, 'Votre base contient 1 article interne et 1 en relecture. Ils seront'],
  ])('%o', (counts, start) => {
    const text = zohoWarning(counts);
    if (start === null) expect(text).toBeNull();
    else expect(text!.startsWith(start)).toBe(true);
  });
});

describe('KD-82 : la page de retour de Zoho', () => {
  const page = (search: string, navigate = vi.fn()) => {
    render(<MemoryRouter><ZohoReturnPage search={search} navigate={navigate} /></MemoryRouter>);
    return navigate;
  };

  it('connecté : le message, puis le retour au bon projet', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    rememberZohoProject('etat-1', 'projet-42');
    api.zohoCallback.mockResolvedValue(clone(RETURN_CONNECTED.data));
    const navigate = page('?state=etat-1&code=1000.abc&location=eu&accounts-server=https%3A%2F%2Faccounts.zoho.eu');
    expect(await screen.findByRole('heading', { name: 'Vous êtes connecté à Zoho Desk' })).toBeInTheDocument();
    expect(api.zohoCallback).toHaveBeenCalledTimes(1);
    expect(api.zohoCallback).toHaveBeenCalledWith('projet-42', { state: 'etat-1', code: '1000.abc', location: 'eu', accountsServer: 'https://accounts.zoho.eu' });
    await act(async () => { vi.advanceTimersByTime(1600); });
    expect(navigate).toHaveBeenCalledWith('/onboarding/projects/projet-42/base-existante');
    // Le projet retenu est oublié : le lien ne resert pas.
    expect(window.localStorage.getItem('knowdesk.zoho.etat-1')).toBeNull();
    vi.useRealTimers();
  });

  it('refus de l\'utilisateur : message simple et « Recommencer » vers le projet', async () => {
    rememberZohoProject('etat-2', 'projet-42');
    api.zohoCallback.mockResolvedValue(clone(RETURN_DENIED.data));
    const navigate = page('?state=etat-2&error=access_denied');
    expect(await screen.findByRole('heading', { name: 'Accès refusé' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Vous avez refusé l\'accès à Zoho Desk : rien n\'a été importé.');
    expect(api.zohoCallback).toHaveBeenCalledWith('projet-42', { state: 'etat-2', error: 'access_denied' });
    fireEvent.click(screen.getByRole('button', { name: 'Recommencer' }));
    expect(navigate).toHaveBeenCalledWith('/onboarding/projects/projet-42/base-existante');
  });

  it('lien expiré : message simple et « Recommencer »', async () => {
    rememberZohoProject('etat-3', 'projet-42');
    api.zohoCallback.mockRejectedValue(new ApiError(RETURN_EXPIRED.error.code, RETURN_EXPIRED.error.message, 410));
    page('?state=etat-3&code=c');
    expect(await screen.findByRole('heading', { name: 'Le lien a expiré' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recommencer' })).toBeInTheDocument();
  });

  it('lien d\'une autre personne ou déjà servi : non valable', async () => {
    rememberZohoProject('etat-4', 'projet-42');
    api.zohoCallback.mockRejectedValue(new ApiError(RETURN_INVALID.error.code, RETURN_INVALID.error.message, 400));
    page('?state=etat-4&code=c');
    expect(await screen.findByRole('heading', { name: 'Ce lien n\'est pas valable' })).toBeInTheDocument();
  });

  it('ouvert dans un autre navigateur (projet inconnu ici) : rien n\'est envoyé, retour aux projets', async () => {
    const navigate = page('?state=inconnu&code=c');
    expect(await screen.findByRole('heading', { name: 'Ce lien n\'est pas valable' })).toBeInTheDocument();
    expect(api.zohoCallback).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Revenir à mes projets' }));
    expect(navigate).toHaveBeenCalledWith('/onboarding');
  });

  it('autre erreur (région non prise en charge) : le message du back', async () => {
    rememberZohoProject('etat-5', 'projet-42');
    api.zohoCallback.mockRejectedValue(new ApiError('ZOHO_REGION_INVALID', 'La région de votre compte Zoho n\'est pas prise en charge.', 422));
    page('?state=etat-5&code=c&location=cn');
    expect(await screen.findByRole('heading', { name: 'La connexion n\'a pas abouti' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('La région de votre compte Zoho n\'est pas prise en charge.');
  });
});
