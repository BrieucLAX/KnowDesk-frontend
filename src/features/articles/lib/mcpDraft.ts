/**
 * Trace d'un brouillon créé par un assistant IA par le connecteur MCP (KD-45, `docs/mcp.md` §6 du
 * back), telle que `GET /articles/:id` et `GET /articles` la rendent (`mcpDraft`). Le front ne
 * calcule rien : il dit d'où vient le brouillon, à la demande de qui, quand, et quel article publié
 * il corrige (cet article n'a pas changé).
 */

export interface McpDraftTrace {
  /** L'application, telle qu'elle s'est déclarée (« Claude », « Le Chat »…). */
  clientName:    string;
  createdAt:     string;
  /** `name` null : membre sans prénom ni nom ; `createdBy` null : plus membre de l'organisation. */
  createdBy:     { id: string; name: string | null } | null;
  /** L'article publié corrigé ; null s'il a été supprimé depuis (ou hors correction). */
  sourceArticle: { id: string; title: string; status: string } | null;
  isCorrection:  boolean;
}

/** La trace du back, ou null (article créé dans l'app, ou back d'avant KD-45). */
export function readMcpDraft(raw: unknown): McpDraftTrace | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<McpDraftTrace>;
  if (typeof r.clientName !== 'string' || typeof r.createdAt !== 'string') return null;
  const by = r.createdBy && typeof r.createdBy === 'object' && typeof r.createdBy.id === 'string'
    ? { id: r.createdBy.id, name: typeof r.createdBy.name === 'string' ? r.createdBy.name : null } : null;
  const src = r.sourceArticle && typeof r.sourceArticle === 'object' && typeof r.sourceArticle.id === 'string' && typeof r.sourceArticle.title === 'string'
    ? { id: r.sourceArticle.id, title: r.sourceArticle.title, status: String(r.sourceArticle.status ?? '') } : null;
  return { clientName: r.clientName, createdAt: r.createdAt, createdBy: by, sourceArticle: src, isCorrection: r.isCorrection === true || src !== null };
}

const WHEN = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** « Camille Martin », « un membre de l'équipe » (sans nom), « un ancien membre » (plus membre). */
export const requesterOf = (trace: McpDraftTrace) =>
  trace.createdBy ? (trace.createdBy.name ?? 'un membre de l’équipe') : 'un ancien membre';

/** Pastille de la liste : « Créé par Claude ». */
export const mcpDraftBadge = (trace: McpDraftTrace) => `Créé par ${trace.clientName}`;

/** En-tête du bandeau de l'article. */
export const mcpDraftTitle = (trace: McpDraftTrace) =>
  trace.isCorrection ? `Correction proposée par ${trace.clientName}` : `Brouillon créé par ${trace.clientName}`;

/** « À la demande de Camille Martin, le 13 décembre 2026 à 12:03, depuis Claude (connecteur MCP). » */
export const mcpDraftOrigin = (trace: McpDraftTrace) =>
  `À la demande de ${requesterOf(trace)}, le ${WHEN.format(new Date(trace.createdAt))}, depuis ${trace.clientName} (connecteur MCP).`;

/** Ce qu'il reste à faire, tant que l'article est un brouillon. */
export const MCP_DRAFT_REVIEW = 'Relisez-le avant de le publier : l’assistant ne publie jamais.';
export const MCP_CORRECTION_HOWTO =
  'L’article publié n’a pas été modifié. Pour appliquer la correction, reportez ce texte dans l’article publié, puis supprimez ce brouillon. Publier ce brouillon tel quel créerait un second article.';
export const MCP_CORRECTION_SOURCE_GONE = 'L’article qu’il corrigeait a été supprimé depuis.';
