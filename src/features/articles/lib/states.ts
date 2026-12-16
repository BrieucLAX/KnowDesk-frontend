import type { UserRole } from '../../../shared/types';
import type { ArticleListItem, ArticleStatus } from '../types';

/**
 * Les états d'un article (KD-80 ; `articles/articleStates.ts` et `docs/etats-articles.md` du back) et
 * ce que chaque rôle y fait. Le back refuse tout le reste : ici, on ne fait que ne pas le proposer.
 */
export const STATE_LABEL: Readonly<Record<ArticleStatus, string>> = {
  draft: 'Brouillon', in_review: 'En relecture', validated: 'Validé', published: 'Publié', archived: 'Archivé',
};

/** Ni en ligne ni archivé. */
export const isUnpublished = (s: ArticleStatus): boolean => s === 'draft' || s === 'in_review' || s === 'validated';

export const canPublishArticles = (role: UserRole | null | undefined): boolean => role === 'admin' || role === 'manager';
/** Voir les articles non publiés, les envoyer en relecture, lire l'historique. */
export const canReviewArticles = (role: UserRole | null | undefined): boolean => canPublishArticles(role) || role === 'reviewer';

/** Un brouillon « [Correction] » rattaché à un article publié : sa correction se reporte à la main. */
export const isCorrection = (a: { mcpDraft?: { isCorrection: boolean } | null }): boolean => a.mcpDraft?.isCorrection === true;

type Actionable = Pick<ArticleListItem, 'status' | 'mcpDraft'>;
export const mayPublish = (role: UserRole | null | undefined, a: Actionable): boolean =>
  canPublishArticles(role) && isUnpublished(a.status) && !isCorrection(a);
export const maySendToReview = (role: UserRole | null | undefined, a: Actionable): boolean =>
  canReviewArticles(role) && a.status === 'draft' && !isCorrection(a);

/** Valider (KD-75) : ceux qui relisent, un contenu « En relecture » ; l'auteur aussi. */
export const mayValidate = (role: UserRole | null | undefined, a: { status: ArticleStatus }): boolean =>
  canReviewArticles(role) && a.status === 'in_review';
/** Remettre en relecture : administrateur et responsable, et la personne qui a validé. */
export const mayReturnToReview = (role: UserRole | null | undefined, a: { status: ArticleStatus; stateMark?: StateMark | null }): boolean =>
  a.status === 'validated' && (canPublishArticles(role) || (role === 'reviewer' && a.stateMark?.mine === true));

// ── Qui, quand ───────────────────────────────────────────────

/** Qui a validé un contenu validé, ou publié un contenu publié, et quand ; null : inconnu. `mine` : la personne connectée. */
export interface StateMark { by: string; at: string; mine: boolean }

export function readStateMark(raw: unknown): StateMark | null {
  const m = raw as Partial<StateMark> | null | undefined;
  return m && typeof m.by === 'string' && typeof m.at === 'string' && !Number.isNaN(Date.parse(m.at)) ? { by: m.by, at: m.at, mine: m.mine === true } : null;
}

/** « Camille R., le 15 déc. » ; l'année seulement si ce n'est pas l'année en cours. */
export function stateMarkLabel({ by, at }: StateMark, now = new Date()): string {
  const date = new Date(at);
  const day = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }) }).format(date);
  return `${by.charAt(0).toUpperCase()}${by.slice(1)}, le ${day}`;
}

const CHANGED_LABEL: Readonly<Record<string, string>> = {
  title: 'titre', content: 'texte', question: 'question', answer: 'réponse', visibility: 'visibilité',
};
/** « titre, texte » : ce qui a changé depuis la validation, dit par l'historique. */
export const changedLabel = (changed: readonly string[] | undefined): string =>
  (changed ?? []).flatMap(c => CHANGED_LABEL[c] ?? []).join(', ');

// ── Onglets de la liste ──────────────────────────────────────

/** « Archivés » n'est pas un onglet : un filtre à part, sans nombre. */
export type ArticleFilter = 'all' | 'draft' | 'in_review' | 'validated' | 'published' | 'archived';
export const ARTICLE_TABS: ReadonlyArray<{ id: Exclude<ArticleFilter, 'archived'>; label: string }> = [
  { id: 'all', label: 'Tous' }, { id: 'draft', label: 'Brouillons' }, { id: 'in_review', label: 'En relecture' },
  { id: 'validated', label: 'Validés' }, { id: 'published', label: 'Publiés' },
];

export const matchesFilter = (a: { status: ArticleStatus }, filter: ArticleFilter): boolean =>
  (filter === 'all' ? a.status !== 'archived' : a.status === filter);

/** Le nombre de chaque onglet ; « Tous » est la somme des quatre autres, les archivés n'y sont pas. */
export function tabCounts(articles: ReadonlyArray<{ status: ArticleStatus }>): Record<Exclude<ArticleFilter, 'archived'>, number> {
  const n = (s: ArticleStatus) => articles.filter(a => a.status === s).length;
  const counts = { draft: n('draft'), in_review: n('in_review'), validated: n('validated'), published: n('published') };
  return { all: counts.draft + counts.in_review + counts.validated + counts.published, ...counts };
}

// ── Ce qui manque ────────────────────────────────────────────

/** Titre et contenu d'un article ; question et réponse d'une FAQ. */
export type MissingPart = 'title' | 'content' | 'question' | 'answer';
const MISSING_LABEL: Readonly<Record<MissingPart, string>> = { title: 'le titre', content: 'le contenu', question: 'la question', answer: 'la réponse' };
export interface ToCompletePassage { section: string | null; text: string }

/** « Il manque le titre et le contenu. » (même phrase que le back) */
export const missingSentence = (missing: readonly MissingPart[]): string =>
  `Il manque ${missing.map(m => MISSING_LABEL[m]).join(' et ')}.`;
export const toCompleteLabel = (n: number): string => `${n} info${n > 1 ? 's' : ''} à compléter`;

export const readMissing = (raw: unknown): MissingPart[] =>
  (Array.isArray(raw) ? raw.filter((m): m is MissingPart => typeof m === 'string' && m in MISSING_LABEL) : []);
export const readPassages = (raw: unknown): ToCompletePassage[] => (Array.isArray(raw) ? raw : [])
  .filter((p): p is { section?: unknown; text: string } => typeof p?.text === 'string')
  .map(p => ({ section: typeof p.section === 'string' ? p.section : null, text: p.text }));

/** Le texte de l'éditeur est-il vide ? Une image est un contenu. */
export const isEmptyHtml = (html: string): boolean =>
  !/<(img|video|audio|iframe)\b/i.test(html) && html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').trim() === '';
/** « Sans titre » est ce que l'éditeur enregistre quand le champ est vide. */
export const isMissingTitle = (title: string): boolean => /^(sans titre)?$/i.test(title.trim());
