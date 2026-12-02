import { apiClient } from '../../../shared/lib/apiClient';

/**
 * Routes du serveur MCP pour le front (contrat : `docs/mcp.md` §5 du back). Toutes avec la session
 * de l'app, pour tout rôle.
 */

export interface ConsentRequest {
  id:     string;
  client: {
    name:         string;
    uri:          string | null;
    logoUri:      string | null;
    /** Hôte vers lequel le navigateur repartira : à montrer tel quel. */
    redirectHost: string;
    /** Vrai pour un client décrit par un document publié sur un hôte autorisé. */
    verified:     boolean;
  };
  scopes:       Array<{ name: string; description: string }>;
  user:         { email: string; firstName: string | null; lastName: string | null };
  organization: { id: string; name: string };
  /** Faux : la fonction n'est pas activée pour l'organisation, seul le refus est possible. */
  mcpEnabled:   boolean;
  expiresAt:    string;
}

export interface ConsentAnswer { redirectTo: string }

export interface ConnectedApp {
  id:           string;
  clientName:   string;
  redirectHost: string;
  scope:        string;
  createdAt:    string;
  lastUsedAt:   string | null;
}

const enc = encodeURIComponent;

export const mcpApi = {
  getRequest: (id: string) => apiClient.get<ConsentRequest>(`/oauth/requests/${enc(id)}`),
  approve:    (id: string) => apiClient.post<ConsentAnswer>(`/oauth/requests/${enc(id)}/approve`, {}),
  deny:       (id: string) => apiClient.post<ConsentAnswer>(`/oauth/requests/${enc(id)}/deny`, {}),
  listApps:   ()           => apiClient.get<ConnectedApp[]>('/oauth/grants'),
  disconnect: (id: string) => apiClient.delete<void>(`/oauth/grants/${enc(id)}`),
};
