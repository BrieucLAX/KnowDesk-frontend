import { fetchAllPages } from '../../../shared/lib/fetchAllPages';
import type { ArticleStatus } from '../types';
import { KIND, type ContentKind } from './contentKinds';
import { isUnpublished } from './states';

/**
 * La suite d'articles à relire, dans l'ordre et avec les filtres de la liste (KD-74) : « Article 13
 * sur 31 », précédent, suivant, « Publier et passer au suivant ». La liste la pose à l'ouverture d'un
 * article ; elle ne bouge plus ensuite (publier change la date de mise à jour, donc l'ordre de la
 * liste). Un article publié garde sa place : « Annuler » le remet là où il était. Les FAQ ont leur
 * propre suite : jamais une FAQ après un article, ni l'inverse.
 */
export interface SequenceItem { id: string; status: ArticleStatus }

const KEY: Readonly<Record<ContentKind, string>> = { article: 'knowdesk.articles.sequence', faq: 'knowdesk.faqs.sequence' };

const read = (kind: ContentKind): SequenceItem[] => {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY[kind]) ?? '[]');
    return Array.isArray(raw) ? raw.filter(i => typeof i?.id === 'string' && typeof i?.status === 'string') : [];
  } catch { return []; }
};
const write = (kind: ContentKind, items: SequenceItem[]) => {
  try { sessionStorage.setItem(KEY[kind], JSON.stringify(items)); } catch { /* stockage plein ou refusé : pas de position */ }
};

export const saveSequence = (articles: ReadonlyArray<SequenceItem>, kind: ContentKind = 'article'): void =>
  write(kind, articles.filter(a => isUnpublished(a.status)).map(({ id, status }) => ({ id, status })));

export const setSequenceStatus = (id: string, status: ArticleStatus, kind: ContentKind = 'article'): void =>
  write(kind, read(kind).map(i => (i.id === id ? { ...i, status } : i)));

/** Les brouillons d'un côté ; de l'autre, ce qui est à publier (En relecture et Validé). */
const groupOf = (s: ArticleStatus) => (s === 'draft' ? 'draft' : s === 'in_review' || s === 'validated' ? 'review' : null);

export interface Position { label: string; previous: string | null; next: string | null }

export function positionOf(id: string, kind: ContentKind = 'article'): Position | null {
  const items = read(kind);
  const group = groupOf(items.find(i => i.id === id)?.status ?? 'published');
  if (!group) return null;
  const same = items.filter(i => groupOf(i.status) === group);
  const at = same.findIndex(i => i.id === id);
  return {
    label: `${group === 'draft' ? 'Brouillon' : KIND[kind].position} ${at + 1} sur ${same.length}`,
    previous: same[at - 1]?.id ?? null, next: same[at + 1]?.id ?? null,
  };
}

/** À publier après `id`, dans l'ordre ; arrivé au bout, on reprend ceux laissés au début. */
export function candidatesAfter(id: string, kind: ContentKind = 'article'): string[] {
  const items = read(kind);
  const at = items.findIndex(i => i.id === id);
  return [...items.slice(at + 1), ...items.slice(0, Math.max(at, 0))].filter(i => groupOf(i.status) === 'review').map(i => i.id);
}

/**
 * La suite contient l'article, à son état actuel. Ouvert par un lien direct (aucune liste), elle est
 * lue au back, dans l'ordre de la liste par défaut : le plus récemment mis à jour d'abord.
 */
export async function ensureSequence(article: SequenceItem, kind: ContentKind = 'article'): Promise<void> {
  if (read(kind).some(i => i.id === article.id)) { setSequenceStatus(article.id, article.status, kind); return; }
  if (!isUnpublished(article.status)) return;
  const statuses: ArticleStatus[] = article.status === 'draft' ? ['draft'] : ['in_review', 'validated'];
  const rows = (await Promise.all(statuses.map(status =>
    fetchAllPages<SequenceItem & { updated_at: string }>(KIND[kind].path, new URLSearchParams({ status, [kind === 'faq' ? 'sortBy' : 'sort']: 'updated' }), KIND[kind].perPage)))).flat();
  rows.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  saveSequence(rows, kind);
}
