import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('../../../shared/lib/apiClient', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../shared/lib/apiClient')>()),
  apiClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { apiClient, ApiError } from '../../../shared/lib/apiClient';
import { useAuthStore } from '../../../store/authStore';
import type { AuthSession } from '../../auth/types';
import { ConnectChatSection } from './ConnectChatSection';
import { AccountPage } from '../../account/components/AccountPage';
// Réponses réelles du back local (KnowDesk main b560180, 2026-12-02) : GET /oauth/grants avant et après la déconnexion.
import APPS from '../fixtures/connected-apps.response.json';
import APPS_AFTER from '../fixtures/connected-apps-after-disconnect.response.json';
// KD-45 : une connexion d'avant (lecture seule) et une nouvelle (lecture et brouillons), réponse réelle du back local.
import APPS_MIXED from '../fixtures/connected-apps-mixed.response.json';

const APP = APPS[0];

describe('ConnectChatSection : « Connecter à votre chat »', () => {
  beforeEach(() => {
    vi.mocked(apiClient.get).mockReset();
    vi.mocked(apiClient.delete).mockReset();
    vi.mocked(apiClient.get).mockResolvedValue(APPS as never);
  });

  it('adresse du connecteur et bouton Copier', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<ConnectChatSection />);
    expect(screen.getByLabelText('Adresse du connecteur')).toHaveValue('https://api.knowdesk.fr/mcp');
    fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('https://api.knowdesk.fr/mcp'));
    expect(await screen.findByRole('button', { name: 'Copiée' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Adresse copiée.');
  });

  it('mode d\'emploi : les libellés de l\'aide officielle de Claude et de Le Chat', () => {
    render(<ConnectChatSection />);
    const steps = document.querySelector('.connect-chat__steps') as HTMLElement;
    expect(steps).toHaveTextContent('« Personnaliser > Connecteurs », cliquez sur « + Ajouter », puis « Ajouter un connecteur personnalisé »');
    expect(steps).toHaveTextContent('« + Add Connector », ouvrez l\'onglet « Custom MCP Connector » et collez cette adresse dans « Server URL »');
  });

  it('applications connectées : nom, date de connexion et dernière utilisation', async () => {
    render(<ConnectChatSection />);
    expect(await screen.findByText('Claude', { selector: '.connect-chat__app-name' })).toBeInTheDocument();
    expect(apiClient.get).toHaveBeenCalledWith('/oauth/grants');
    expect(screen.getByText(/Connectée le 2 déc\. 2026 · dernière utilisation le 2 déc\. 2026/)).toBeInTheDocument();
  });

  it('KD-45 : chaque application dit ses droits ; une connexion en lecture seule invite à reconnecter', async () => {
    vi.mocked(apiClient.get).mockResolvedValue(APPS_MIXED as never);
    render(<ConnectChatSection />);
    expect(await screen.findByText('Lecture et brouillons')).toBeInTheDocument();
    expect(screen.getByText(/^Lecture seule.: déconnectez puis reconnectez votre chat pour qu'il puisse créer des brouillons$/)).toBeInTheDocument();
    expect(screen.getByText(/crée des brouillons que vous relisez et publiez vous-même dans KnowDesk\. Il ne publie jamais\./)).toBeInTheDocument();
  });

  it('Déconnecter : confirmation, puis l\'application disparaît de la liste', async () => {
    vi.mocked(apiClient.delete).mockResolvedValue(undefined as never);
    render(<ConnectChatSection />);
    fireEvent.click(await screen.findByRole('button', { name: 'Déconnecter Claude' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Déconnecter Claude ?')).toBeInTheDocument();
    expect(within(dialog).getByText(/Claude n'aura plus accès à votre base de connaissance/)).toBeInTheDocument();
    expect(apiClient.delete).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Déconnecter' }));
    await waitFor(() => expect(apiClient.delete).toHaveBeenCalledWith(`/oauth/grants/${APP.id}`));
    expect(await screen.findByText('Aucune application connectée.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Déconnecter puis Annuler : rien n\'est envoyé', async () => {
    render(<ConnectChatSection />);
    fireEvent.click(await screen.findByRole('button', { name: 'Déconnecter Claude' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(apiClient.delete).not.toHaveBeenCalled();
    expect(screen.getByText('Claude', { selector: '.connect-chat__app-name' })).toBeInTheDocument();
  });

  it('application déjà déconnectée ailleurs (404) : la liste est relue', async () => {
    vi.mocked(apiClient.delete).mockRejectedValue(new ApiError('NOT_FOUND', 'Ressource introuvable.', 404));
    render(<ConnectChatSection />);
    fireEvent.click(await screen.findByRole('button', { name: 'Déconnecter Claude' }));
    vi.mocked(apiClient.get).mockResolvedValue(APPS_AFTER as never);
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Déconnecter' }));
    expect(await screen.findByText('Aucune application connectée.')).toBeInTheDocument();
  });

  it('état vide : « Aucune application connectée. »', async () => {
    vi.mocked(apiClient.get).mockResolvedValue(APPS_AFTER as never);
    render(<ConnectChatSection />);
    expect(await screen.findByText('Aucune application connectée.')).toBeInTheDocument();
  });

  it('liste illisible (réseau) : message et « Réessayer »', async () => {
    vi.mocked(apiClient.get).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render(<ConnectChatSection />);
    expect(await screen.findByRole('alert')).toHaveTextContent('La liste n\'a pas pu être chargée.');
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Claude', { selector: '.connect-chat__app-name' })).toBeInTheDocument();
  });
});

describe('Mon compte : la section n\'apparaît qu\'avec la fonction mcp', () => {
  const sessionWith = (enabledModules: string[]): AuthSession => ({
    user:         { id: 'u1', email: 'camille.martin@fixtures.local', role: 'advisor', onboardingDone: true, emailVerified: true },
    organization: { id: 'o1', name: 'Lumen Énergie', slug: 'lumen', plan: 'free', enabledModules },
  });

  beforeEach(() => {
    vi.mocked(apiClient.get).mockReset();
    vi.mocked(apiClient.get).mockImplementation(async (path: string) => {
      if (path === '/account') return { id: 'u1', email: 'camille.martin@fixtures.local', firstName: 'Camille', lastName: 'Martin' } as never;
      if (path === '/oauth/grants') return APPS as never;
      throw new Error(`inattendu : ${path}`);
    });
  });

  it('avec mcp : la section et ses applications', async () => {
    useAuthStore.setState({ session: sessionWith(['knowledge', 'mcp']), isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null });
    render(<AccountPage />);
    expect(await screen.findByRole('heading', { level: 2, name: 'Connecter à votre chat' })).toBeInTheDocument();
    expect(await screen.findByText('Claude', { selector: '.connect-chat__app-name' })).toBeInTheDocument();
  });

  it('sans mcp : ni la section, ni l\'appel à /oauth/grants', async () => {
    useAuthStore.setState({ session: sessionWith(['knowledge']), isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null });
    render(<AccountPage />);
    expect(await screen.findByRole('heading', { level: 2, name: 'Profil' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Connecter à votre chat' })).toBeNull();
    expect(apiClient.get).not.toHaveBeenCalledWith('/oauth/grants');
  });
});
