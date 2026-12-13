import { describe, it, expect } from 'vitest';
import { ApiError } from '../../../shared/lib/apiClient';
import { accountLabel, capabilityText, connectedAppRights, consentProblem, draftsCapabilityText, hasDraftsScope, requestIdFrom, safeRedirect } from './consent';
import NOT_FOUND from '../fixtures/consent-not-found.response.json';
import MCP_DISABLED from '../fixtures/consent-approve-mcp-disabled.response.json';
import IMPERSONATING from '../fixtures/consent-approve-impersonating.response.json';

const fromBack = (body: { error: { code: string; message: string } }, status: number) =>
  new ApiError(body.error.code, body.error.message, status);

describe('consentProblem : un cas par réponse réelle du back', () => {
  it('demande expirée ou déjà traitée (404 OAUTH_REQUEST_NOT_FOUND)', () => {
    expect(consentProblem(fromBack(NOT_FOUND, 404))).toBe('notFound');
  });
  it('fonction non activée (403 MCP_DISABLED)', () => {
    expect(consentProblem(fromBack(MCP_DISABLED, 403))).toBe('mcpDisabled');
  });
  it('superadmin qui agit au nom d\'un utilisateur (403 FORBIDDEN)', () => {
    expect(consentProblem(fromBack(IMPERSONATING, 403))).toBe('impersonating');
  });
  it('réseau : fetch rejeté, ou serveur en erreur', () => {
    expect(consentProblem(new TypeError('Failed to fetch'))).toBe('network');
    expect(consentProblem(new ApiError('SERVER_ERROR', 'x', 502))).toBe('network');
  });
  it('un autre 403 n\'est pas pris pour une impersonation', () => {
    expect(consentProblem(new ApiError('CORS_ORIGIN_DENIED', 'x', 403))).toBe('unexpected');
  });
});

describe('requestIdFrom', () => {
  it('lit le paramètre request', () => {
    expect(requestIdFrom('?request=4KGLponNRFqbTfoZTtY3OQTQY_q658s3')).toBe('4KGLponNRFqbTfoZTtY3OQTQY_q658s3');
  });
  it('absent ou de forme inattendue : null', () => {
    expect(requestIdFrom('')).toBeNull();
    expect(requestIdFrom('?request=../../x')).toBeNull();
    expect(requestIdFrom('?request=court')).toBeNull();
  });
});

describe('safeRedirect', () => {
  it('garde une adresse https', () => {
    expect(safeRedirect('https://claude.ai/api/mcp/auth_callback?code=x')).toBe('https://claude.ai/api/mcp/auth_callback?code=x');
  });
  it('refuse un autre schéma ou une adresse illisible', () => {
    expect(safeRedirect('javascript:alert(1)')).toBeNull();
    expect(safeRedirect('pas une adresse')).toBeNull();
  });
});

describe('textes', () => {
  it('ce que l\'application pourra faire', () => {
    // Depuis KD-44, la lecture suit les droits du compte (brouillons compris) : plus « articles publiés ».
    expect(capabilityText('Lumen Énergie')).toBe('Chercher et lire les articles de Lumen Énergie auxquels vous avez accès. Lecture seule.');
    expect(capabilityText('Lumen Énergie', true)).toBe('Chercher et lire les articles de Lumen Énergie auxquels vous avez accès.');
    expect(draftsCapabilityText('Lumen Énergie', 'Claude')).toBe('Créer des brouillons d\'articles dans Lumen Énergie, que vous relirez et publierez vous-même. Claude ne publie jamais et ne modifie aucun article existant.');
  });
  it('droit de créer des brouillons (KD-45) : demande et application connectée', () => {
    expect(hasDraftsScope(['knowledge:read', 'drafts:write'])).toBe(true);
    expect(hasDraftsScope(['knowledge:read'])).toBe(false);
    expect(connectedAppRights('knowledge:read drafts:write')).toBe('Lecture et brouillons');
    expect(connectedAppRights('knowledge:read')).toMatch(/^Lecture seule.: déconnectez puis reconnectez votre chat pour qu'il puisse créer des brouillons$/);
  });
  it('compte : nom et adresse, sinon l\'adresse seule', () => {
    expect(accountLabel({ email: 'c@x.fr', firstName: 'Camille', lastName: 'Martin' })).toBe('Camille Martin (c@x.fr)');
    expect(accountLabel({ email: 'c@x.fr', firstName: null, lastName: null })).toBe('c@x.fr');
  });
});
