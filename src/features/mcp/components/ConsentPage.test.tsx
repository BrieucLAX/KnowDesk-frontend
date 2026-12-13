import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('../../../shared/lib/apiClient', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../shared/lib/apiClient')>()),
  apiClient: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));

import { apiClient, ApiError } from '../../../shared/lib/apiClient';
import { useAuthStore } from '../../../store/authStore';
import { ConsentPage } from './ConsentPage';
// Réponses réelles du back local (KnowDesk main b560180, migration 73, 2026-12-02), données fictives.
import REQUEST from '../fixtures/consent-request.response.json';
import REQUEST_MCP_DISABLED from '../fixtures/consent-request-mcp-disabled.response.json';
// KD-45 : réponses réelles du back local (KnowDesk feat/kd-45-create-draft, mcp-create-draft.test.ts, 2026-12-13).
import REQUEST_DRAFTS from '../fixtures/consent-request-drafts.response.json';
import REQUEST_READ_ONLY from '../fixtures/consent-request-read-only.response.json';
import APPROVE from '../fixtures/consent-approve.response.json';
import DENY from '../fixtures/consent-deny.response.json';
import NOT_FOUND from '../fixtures/consent-not-found.response.json';
import APPROVE_MCP_DISABLED from '../fixtures/consent-approve-mcp-disabled.response.json';
import APPROVE_IMPERSONATING from '../fixtures/consent-approve-impersonating.response.json';

const SEARCH = `?request=${REQUEST.id}`;
const fromBack = (body: { error: { code: string; message: string } }, status: number) =>
  new ApiError(body.error.code, body.error.message, status);

function renderPage(search = SEARCH) {
  const navigate = vi.fn();
  render(<ConsentPage search={search} navigate={navigate} />);
  return navigate;
}

const authorize = () => screen.queryByRole('button', { name: 'Autoriser' });
const refuse = () => screen.getByRole('button', { name: 'Refuser' });

describe('ConsentPage : écran de consentement du serveur MCP', () => {
  beforeEach(() => {
    vi.mocked(apiClient.get).mockReset();
    vi.mocked(apiClient.post).mockReset();
    useAuthStore.setState({ session: null, isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null });
    vi.mocked(apiClient.get).mockResolvedValue(REQUEST as never);
  });

  it('montre l\'application, l\'hôte de retour, l\'organisation, le compte et ce que l\'application pourra faire', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Claude demande l\'accès à votre base de connaissance' })).toHaveFocus();
    expect(apiClient.get).toHaveBeenCalledWith(`/oauth/requests/${REQUEST.id}`);
    const facts = screen.getByText('Retour vers').closest('dl')!;
    expect(within(facts).getByText('claude.ai')).toBeInTheDocument();
    expect(within(facts).getByText('Lumen Énergie')).toBeInTheDocument();
    expect(within(facts).getByText('Camille Martin (camille.martin@fixtures.local)')).toBeInTheDocument();
    expect(screen.getByText('Chercher et lire les articles de Lumen Énergie auxquels vous avez accès. Lecture seule.')).toBeInTheDocument();
    expect(screen.getByText('Vérifiez que c\'est bien l\'adresse de votre chat.')).toBeInTheDocument();
    expect(authorize()).toBeEnabled();
    expect(refuse()).toBeEnabled();
  });

  it('KD-45 : un chat qui demande aussi les brouillons : « créer des brouillons, jamais publier »', async () => {
    vi.mocked(apiClient.get).mockResolvedValue(REQUEST_DRAFTS as never);
    renderPage(`?request=${REQUEST_DRAFTS.id}`);
    const scope = (await screen.findByRole('heading', { level: 2, name: 'Ce que Claude pourra faire' })).closest('section')!;
    expect(within(scope).getByText('Chercher et lire les articles de Org consent auxquels vous avez accès.')).toBeInTheDocument();
    expect(within(scope).getByText('Créer des brouillons d\'articles dans Org consent, que vous relirez et publierez vous-même. Claude ne publie jamais et ne modifie aucun article existant.')).toBeInTheDocument();
    expect(within(scope).queryByText(/Lecture seule/)).toBeNull();
    expect(within(scope).getByText(/Claude ne voit et ne crée que ce que votre compte permet dans KnowDesk/)).toBeInTheDocument();
    expect(authorize()).toBeEnabled();
  });

  it('KD-45 : un chat qui ne demande que la lecture : « Lecture seule », aucune ligne de brouillons', async () => {
    vi.mocked(apiClient.get).mockResolvedValue(REQUEST_READ_ONLY as never);
    renderPage(`?request=${REQUEST_READ_ONLY.id}`);
    const scope = (await screen.findByRole('heading', { level: 2, name: 'Ce que Claude pourra faire' })).closest('section')!;
    expect(within(scope).getByText('Chercher et lire les articles de Org consent auxquels vous avez accès. Lecture seule.')).toBeInTheDocument();
    expect(within(scope).queryByText(/brouillons/)).toBeNull();
  });

  it('Autoriser : envoie l\'accord puis renvoie le navigateur vers le chat, avec le code', async () => {
    vi.mocked(apiClient.post).mockResolvedValue(APPROVE as never);
    const navigate = renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Autoriser' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(APPROVE.redirectTo));
    expect(apiClient.post).toHaveBeenCalledWith(`/oauth/requests/${REQUEST.id}/approve`, {});
    expect(new URL(navigate.mock.calls[0][0]).searchParams.get('code')).toBeTruthy();
    expect(screen.getByRole('status')).toHaveTextContent('Retour vers votre chat…');
  });

  it('Refuser : envoie le refus puis renvoie le navigateur vers le chat (access_denied)', async () => {
    vi.mocked(apiClient.post).mockResolvedValue(DENY as never);
    const navigate = renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Refuser' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(DENY.redirectTo));
    expect(apiClient.post).toHaveBeenCalledWith(`/oauth/requests/${REQUEST.id}/deny`, {});
    expect(new URL(navigate.mock.calls[0][0]).searchParams.get('error')).toBe('access_denied');
  });

  it('demande expirée ou introuvable : message clair, aucun bouton', async () => {
    vi.mocked(apiClient.get).mockRejectedValue(fromBack(NOT_FOUND, 404));
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Demande introuvable' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Cette demande de connexion a expiré ou n\'existe plus. Relancez la connexion depuis votre chat.');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('adresse sans paramètre request : même message, sans appel au serveur', async () => {
    renderPage('');
    expect(await screen.findByRole('heading', { level: 1, name: 'Demande introuvable' })).toBeInTheDocument();
    expect(apiClient.get).not.toHaveBeenCalled();
  });

  it('fonction non activée (mcpEnabled false) : message, seul « Refuser » reste', async () => {
    vi.mocked(apiClient.get).mockResolvedValue(REQUEST_MCP_DISABLED as never);
    vi.mocked(apiClient.post).mockResolvedValue(DENY as never);
    const navigate = renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Cette fonction n\'est pas activée pour votre organisation.');
    expect(authorize()).toBeNull();
    fireEvent.click(refuse());
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(DENY.redirectTo));
  });

  it('fonction désactivée entre l\'affichage et l\'accord (403 MCP_DISABLED) : message, « Autoriser » retiré', async () => {
    vi.mocked(apiClient.post).mockRejectedValue(fromBack(APPROVE_MCP_DISABLED, 403));
    const navigate = renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Autoriser' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cette fonction n\'est pas activée pour votre organisation.');
    expect(authorize()).toBeNull();
    expect(refuse()).toBeEnabled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('superadmin qui agit au nom d\'un utilisateur (403) : « Connectez-vous avec votre propre compte… »', async () => {
    vi.mocked(apiClient.post).mockRejectedValue(fromBack(APPROVE_IMPERSONATING, 403));
    const navigate = renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Autoriser' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Connectez-vous avec votre propre compte pour relier votre chat.');
    expect(authorize()).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('impersonation déjà connue de l\'app : le message s\'affiche d\'emblée, sans « Autoriser » ni « Utiliser un autre compte »', async () => {
    useAuthStore.setState({ impersonating: { orgName: 'Lumen Énergie', saToken: 't' } });
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Connectez-vous avec votre propre compte pour relier votre chat.');
    expect(authorize()).toBeNull();
    expect(screen.queryByRole('button', { name: /Utiliser un autre compte/ })).toBeNull();
  });

  it('erreur réseau au chargement : message, puis « Réessayer » recharge la demande', async () => {
    vi.mocked(apiClient.get).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Connexion impossible' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Le serveur ne répond pas. Vérifiez votre connexion, puis réessayez.');
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('heading', { level: 1, name: /Claude demande l'accès/ })).toBeInTheDocument();
  });

  it('erreur réseau à la réponse : message, les deux boutons restent pour réessayer', async () => {
    vi.mocked(apiClient.post).mockRejectedValue(new TypeError('Failed to fetch'));
    const navigate = renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Autoriser' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Le serveur ne répond pas.');
    expect(authorize()).toBeEnabled();
    expect(refuse()).toBeEnabled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('demande expirée au moment de répondre (404) : message, plus aucun bouton', async () => {
    vi.mocked(apiClient.post).mockRejectedValue(fromBack(NOT_FOUND, 404));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Autoriser' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cette demande de connexion a expiré ou n\'existe plus.');
    expect(authorize()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Refuser' })).toBeNull();
  });

  it('une adresse de retour qui n\'est pas http(s) n\'est jamais suivie', async () => {
    vi.mocked(apiClient.post).mockResolvedValue({ redirectTo: 'javascript:alert(1)' } as never);
    const navigate = renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Autoriser' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('La demande n\'a pas pu aboutir.');
    expect(navigate).not.toHaveBeenCalled();
  });
});
