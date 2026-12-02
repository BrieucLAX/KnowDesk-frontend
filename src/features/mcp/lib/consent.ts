import { ApiError } from '../../../shared/lib/apiClient';

/** Adresse du serveur MCP de KnowDesk, à coller dans le chat. */
export const MCP_URL = 'https://api.knowdesk.fr/mcp';

/** Ce que l'application pourra faire, en clair. */
export const capabilityText = (organizationName: string) =>
  `Chercher et lire les articles publiés de ${organizationName}. Lecture seule.`;

export const CONSENT_TEXT = {
  notFound:      'Cette demande de connexion a expiré ou n\'existe plus. Relancez la connexion depuis votre chat.',
  mcpDisabled:   'Cette fonction n\'est pas activée pour votre organisation. Demandez à votre contact KnowDesk de l\'activer, puis relancez la connexion depuis votre chat.',
  impersonating: 'Connectez-vous avec votre propre compte pour relier votre chat.',
  network:       'Le serveur ne répond pas. Vérifiez votre connexion, puis réessayez.',
  unexpected:    'La demande n\'a pas pu aboutir. Réessayez dans quelques instants.',
  redirecting:   'Retour vers votre chat…',
} as const;

export type ConsentProblem = keyof Omit<typeof CONSENT_TEXT, 'redirecting'>;

/**
 * Le cas à montrer pour une erreur de lecture ou de réponse à la demande. Une erreur qui n'est pas
 * une réponse du serveur (fetch rejeté, JSON illisible) est un problème de réseau.
 */
export function consentProblem(err: unknown): ConsentProblem {
  if (!(err instanceof ApiError)) return 'network';
  if (err.status === 404 || err.code === 'OAUTH_REQUEST_NOT_FOUND') return 'notFound';
  if (err.code === 'MCP_DISABLED') return 'mcpDisabled';
  // 403 `FORBIDDEN` à l'acceptation : un superadmin qui agit au nom d'un utilisateur.
  if (err.status === 403 && err.code === 'FORBIDDEN') return 'impersonating';
  if (err.code === 'NETWORK_ERROR' || err.status === 0 || err.status >= 500) return 'network';
  return 'unexpected';
}

/** Le paramètre `request` de l'adresse, ou null s'il manque ou n'a pas la forme attendue. */
export function requestIdFrom(search: string): string | null {
  const id = new URLSearchParams(search).get('request');
  return id && /^[A-Za-z0-9_-]{16,200}$/.test(id) ? id : null;
}

/** N'envoie le navigateur que vers une adresse http(s) : jamais `javascript:` ni autre schéma. */
export function safeRedirect(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Nom affiché du compte : prénom et nom, sinon l'adresse e-mail. */
export function accountLabel(user: { email: string; firstName: string | null; lastName: string | null }): string {
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return name ? `${name} (${user.email})` : user.email;
}

const DATE = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
export const formatDay = (iso: string) => DATE.format(new Date(iso));
