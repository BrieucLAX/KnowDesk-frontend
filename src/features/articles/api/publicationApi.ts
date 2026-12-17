import { apiClient } from '../../../shared/lib/apiClient';
import type { ArticleStatus } from '../types';
import { KIND, type ContentKind } from '../lib/contentKinds';
import { readPassages, type ToCompletePassage } from '../lib/states';

/** Ce que le back rend d'une publication pour proposer « Annuler » ; null si l'article était déjà en ligne. */
export interface PublicationReceipt { id: string; previousStatus: ArticleStatus; undoSeconds: number }
/** L'article publié, ou la FAQ (qui a une question, pas de titre). */
export interface PublishedArticle { id: string; title?: string; status: ArticleStatus; publication?: PublicationReceipt | null }

/** Une ligne de l'historique d'un article (`GET /articles/:id/history`). */
export interface TimelineEntry {
  id:   string;
  type: 'created' | 'sent_to_review' | 'validated' | 'returned_to_review' | 'published' | 'unpublished' | 'restored' | 'archived' | 'unarchived'
    /** Contrôlé pendant l'onboarding (KD-79) : une trace, pas un état. */
    | 'verified';
  at:   string;
  by:   string;
  withoutValidation: boolean;
  republished:       boolean;
  reason:            string | null;
  /** Remis en relecture après une modification : ce qui a changé. */
  changed?:          string[];
}

/** Codes de refus du back (`docs/etats-articles.md`). */
export const INFO_TO_COMPLETE = 'INFO_TO_COMPLETE';
export const ALREADY_PUBLISHED = 'ARTICLE_ALREADY_PUBLISHED';

let prefetched: { id: string; raw: unknown; at: number } | null = null;
/** L'article lu juste avant de l'ouvrir (moins de 3 s), une seule fois. */
export function takePrefetched(id: string): unknown {
  const hit = prefetched && prefetched.id === id && Date.now() - prefetched.at < 3_000 ? prefetched.raw : null;
  prefetched = null;
  return hit;
}

export const publicationApiOf = (kind: ContentKind) => {
  const { path } = KIND[kind];
  // Lire une FAQ depuis l'écran de relecture n'est pas une vue.
  const read = <T>(id: string) => apiClient.get<T>(`${path}/${id}${kind === 'faq' ? '?noTrack=1' : ''}`);
  return {
    publish: (id: string, expectedStatus: ArticleStatus, acceptIncomplete: boolean, summary?: string) =>
      apiClient.put<PublishedArticle>(`${path}/${id}/publish`, { expectedStatus, acceptIncomplete, ...(summary && { summary }) }),
    undo: (id: string, publicationId: string) =>
      apiClient.post<PublishedArticle>(`${path}/${id}/publish/undo`, { publicationId }),
    sendToReview: (id: string) => apiClient.put<PublishedArticle>(`${path}/${id}/send-to-review`),
    /** KD-75 : En relecture → Validé, sans mettre en ligne. */
    validate: (id: string, acceptIncomplete: boolean) => apiClient.put<PublishedArticle>(`${path}/${id}/validate`, { acceptIncomplete }),
    returnToReview: (id: string) => apiClient.put<PublishedArticle>(`${path}/${id}/return-to-review`),
    /** L'état actuel du suivant, avant de l'ouvrir : quelqu'un a pu le publier. L'article lu sert aussitôt à l'afficher. */
    prefetch: async (id: string): Promise<ArticleStatus> => {
      const raw = await read<{ status: ArticleStatus }>(id);
      if (kind === 'article') prefetched = { id, raw, at: Date.now() };
      return raw.status;
    },
    /** Les passages à montrer dans l'alerte, et qui verra le contenu. */
    toComplete: async (id: string): Promise<{ passages: ToCompletePassage[]; isPublic: boolean }> => {
      const a = await read<{ toComplete?: unknown; visibility?: string }>(id);
      return { passages: readPassages(a.toComplete), isPublic: a.visibility === 'public' };
    },
  };
};

export const publicationApi = {
  ...publicationApiOf('article'),
  history: (id: string) => apiClient.get<TimelineEntry[]>(`/articles/${id}/history`),
};
