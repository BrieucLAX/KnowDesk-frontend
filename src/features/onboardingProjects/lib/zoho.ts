/**
 * KD-82 (lot 3) : l'import d'une base depuis Zoho Desk, tel que le back le rend (`GET …/base` :
 * `zoho`, `zohoAvailable` ; `POST …/base/zoho/preview`). Rien n'est décidé ici que les phrases et
 * leurs accords. Aucun mot technique à l'écran : ni « OAuth », ni « jeton », ni « API ».
 */

export type ZohoStatus = 'connected' | 'queued' | 'running' | 'done' | 'failed';

export interface ZohoStatusCounts { published: number; draft: number; review: number; expired: number; unpublished: number }

/** La connexion à Zoho du projet (null : aucune, ou fermée). */
export interface ZohoImport {
  id:           string;
  status:       ZohoStatus;
  errorCode:    string | null;
  /** Le message du back pour un échec (générique, jamais de contenu). */
  message:      string | null;
  createdAt:    string;
  /** Le nom de l'organisation Zoho choisie (une fois l'import demandé). */
  organization: string | null;
  /** La langue choisie ; null : la langue d'origine de chaque article. */
  locale:       string | null;
  counts: {
    categories: number; sections: number; articles: number; agents: number;
    byStatus: Partial<ZohoStatusCounts>; notTranslated: number;
  } | null;
  imagesNotFound: Array<{ article: string }>;
  filesNotKept:   Array<{ name: string; article: string }>;
}

export interface ZohoRootCategory {
  id: string; name: string; sections: number; articles: number; byStatus: ZohoStatusCounts; agents: number;
}

export interface ZohoPreview {
  zohoId:         string;
  organizations:  Array<{ id: string; name: string }>;
  /** null : plusieurs organisations, à choisir. */
  orgId:          string | null;
  rootCategories: ZohoRootCategory[];
  locales:        string[];
  quota:          { needed: number; remaining: number | null; reserve: number };
}

export interface ZohoCallbackResult { outcome: 'connected' | 'denied'; projectId: string; message: string | null }

export const ZOHO_POLL_MS = 3000;
export const ZOHO_UNAVAILABLE = 'ZOHO_UNAVAILABLE';

/** L'adresse de la page de retour (déclarée telle quelle chez Zoho). */
export const ZOHO_RETURN_PATH = '/onboarding/zoho/retour';

// ── Retour de Zoho ───────────────────────────────────────────

const STORAGE_PREFIX = 'knowdesk.zoho.';

/**
 * Avant de partir chez Zoho, le projet est retenu dans ce navigateur, sous le `state` de la demande :
 * la page de retour sait ainsi où revenir. Le back vérifie de son côté que le `state` est celui de
 * cette personne et de ce projet.
 */
export function rememberZohoProject(state: string, projectId: string, storage: Storage = window.localStorage): void {
  try { storage.setItem(`${STORAGE_PREFIX}${state}`, JSON.stringify({ projectId, at: Date.now() })); } catch { /* stockage refusé : la page de retour le dira */ }
}

/** Le projet retenu pour ce `state` (et l'oublie). null : lien ouvert ailleurs, ou trop ancien. */
export function takeZohoProject(state: string, storage: Storage = window.localStorage): string | null {
  try {
    const raw = storage.getItem(`${STORAGE_PREFIX}${state}`);
    storage.removeItem(`${STORAGE_PREFIX}${state}`);
    if (!raw) return null;
    const { projectId, at } = JSON.parse(raw) as { projectId?: unknown; at?: unknown };
    if (typeof projectId !== 'string' || typeof at !== 'number' || Date.now() - at > 60 * 60_000) return null;
    return projectId;
  } catch {
    return null;
  }
}

export interface ZohoReturnParams { state: string | null; code: string | null; error: string | null; location: string | null; accountsServer: string | null }

/** Les paramètres que Zoho ajoute à l'adresse de retour. */
export function readZohoReturn(search: string): ZohoReturnParams {
  const p = new URLSearchParams(search);
  return { state: p.get('state'), code: p.get('code'), error: p.get('error'), location: p.get('location'), accountsServer: p.get('accounts-server') };
}

export type ZohoReturnProblem = 'denied' | 'expired' | 'invalid' | 'error';

export const ZOHO_RETURN_TEXT: Record<ZohoReturnProblem | 'connected', { title: string; text: string }> = {
  connected: { title: 'Vous êtes connecté à Zoho Desk', text: 'Retour à votre projet pour choisir ce que vous importez…' },
  denied:    { title: 'Accès refusé', text: 'Vous avez refusé l\'accès à Zoho Desk : rien n\'a été importé. Vous pouvez recommencer quand vous voulez.' },
  expired:   { title: 'Le lien a expiré', text: 'La connexion doit se faire en moins de 10 minutes. Recommencez depuis votre projet.' },
  invalid:   { title: 'Ce lien n\'est pas valable', text: 'Il a déjà servi, ou il a été ouvert dans un autre navigateur ou par une autre personne. Recommencez la connexion depuis votre projet.' },
  error:     { title: 'La connexion n\'a pas abouti', text: 'Zoho n\'a pas pu confirmer la connexion. Recommencez dans quelques minutes.' },
};

// ── Aperçu ───────────────────────────────────────────────────

const n = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/** Les nombres des catégories choisies, additionnés. */
export function chosenCounts(roots: ZohoRootCategory[], chosen: ReadonlySet<string>) {
  const out = { articles: 0, sections: 0, agents: 0, byStatus: { published: 0, draft: 0, review: 0, expired: 0, unpublished: 0 } as ZohoStatusCounts };
  for (const r of roots) {
    if (!chosen.has(r.id)) continue;
    out.articles += r.articles;
    out.sections += r.sections;
    out.agents += r.agents;
    for (const k of Object.keys(out.byStatus) as Array<keyof ZohoStatusCounts>) out.byStatus[k] += r.byStatus[k] ?? 0;
  }
  return out;
}

/** « 40 articles · 12 rubriques ». */
export const zohoCountsLine = (c: { articles: number; sections: number }) =>
  [n(c.articles, 'article', 'articles'), n(c.sections, 'rubrique', 'rubriques')].join(' · ');

/** Le détail : « dont 3 internes, 1 brouillon, 2 en relecture, 1 dépublié, 1 expiré » (zéros omis). */
export function zohoDetailLine(c: { agents: number; byStatus: ZohoStatusCounts }): string | null {
  const parts = [
    c.agents > 0 ? n(c.agents, 'interne', 'internes') : null,
    c.byStatus.draft > 0 ? n(c.byStatus.draft, 'brouillon', 'brouillons') : null,
    c.byStatus.review > 0 ? `${c.byStatus.review} en relecture` : null,
    c.byStatus.unpublished > 0 ? n(c.byStatus.unpublished, 'dépublié', 'dépubliés') : null,
    c.byStatus.expired > 0 ? n(c.byStatus.expired, 'expiré', 'expirés') : null,
  ].filter((p): p is string => p !== null);
  return parts.length > 0 ? `dont ${joinFr(parts)}` : null;
}

const joinFr = (parts: string[]) => (parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} et ${parts[parts.length - 1]}`);

/**
 * L'avertissement du ticket : « Votre base contient X articles internes, Y expirés, Z dépubliés et
 * N brouillons. Ils seront importés comme les autres, visibles de tous les publics après publication.
 * Vérifiez-les avant de publier. » Seulement les nombres différents de zéro, accordés ; le mot
 * « article » va avec le premier nombre qui n'est pas « brouillons ». Les articles en relecture sont
 * nommés aussi (choix prudent : ils deviennent visibles de même). null : rien à signaler.
 */
export function zohoWarning(c: { agents: number; byStatus: ZohoStatusCounts }): string | null {
  const items: Array<{ count: number; one: string; many: string; noun: boolean }> = [
    { count: c.agents, one: 'interne', many: 'internes', noun: false },
    { count: c.byStatus.expired, one: 'expiré', many: 'expirés', noun: false },
    { count: c.byStatus.unpublished, one: 'dépublié', many: 'dépubliés', noun: false },
    { count: c.byStatus.review, one: 'en relecture', many: 'en relecture', noun: false },
    { count: c.byStatus.draft, one: 'brouillon', many: 'brouillons', noun: true },
  ].filter(i => i.count > 0);
  if (items.length === 0) return null;
  let named = false;
  const parts = items.map(i => {
    const word = i.count > 1 ? i.many : i.one;
    if (i.noun || named) return `${i.count} ${word}`;
    named = true;
    return `${i.count} ${i.count > 1 ? 'articles' : 'article'} ${word}`;
  });
  const single = items.length === 1 && items[0].count === 1;
  return `Votre base contient ${joinFr(parts)}. `
    + (single
      ? 'Il sera importé comme les autres, visible de tous les publics après publication. Vérifiez-le avant de publier.'
      : 'Ils seront importés comme les autres, visibles de tous les publics après publication. Vérifiez-les avant de publier.');
}

/** Le quota du jour ne suffira sans doute pas (estimation du back). */
export function quotaShort(q: ZohoPreview['quota'], chosenArticles: number, totalArticles: number): boolean {
  if (q.remaining === null || totalArticles === 0) return false;
  const needed = Math.ceil(q.needed * Math.max(chosenArticles, 1) / totalArticles);
  return needed > q.remaining - q.reserve;
}

export const QUOTA_WARNING = 'Votre Zoho Desk limite le nombre de lectures par jour, et ce qui reste aujourd\'hui ne suffira sans doute pas pour '
  + 'toute cette base. KnowDesk s\'arrêtera avant d\'épuiser vos lectures, pour ne pas bloquer vos autres outils. Importez moins de '
  + 'catégories, ou réessayez demain.';

/**
 * Ce que le bilan ajoute pour Zoho Desk : les articles absents dans la langue choisie (non importés).
 * Les articles importés et les images non reprises sont déjà dans la synthèse de l'import (une
 * image que Zoho n'a pas fournie y est comptée) ; les pièces jointes ont leur ligne et leur liste.
 * null : rien à ajouter.
 */
export function zohoReportLine(z: ZohoImport): string | null {
  if (!z.counts || z.counts.notTranslated === 0) return null;
  return z.counts.notTranslated > 1
    ? `${z.counts.notTranslated} articles n'existent pas dans la langue choisie : ils n'ont pas été importés`
    : '1 article n\'existe pas dans la langue choisie : il n\'a pas été importé';
}

/** Un import Zoho en échec après la lecture, si le back ne donne pas son message. */
export const ZOHO_IMPORT_FAILED_MESSAGE = 'Reconnectez-vous à Zoho pour relancer l\'import ; si le problème persiste, contactez votre interlocuteur KnowDesk.';
