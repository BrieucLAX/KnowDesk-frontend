import { apiClient } from '../../../shared/lib/apiClient';
import type { ArticleStatus } from '../types';
import { readPassages, type ToCompletePassage } from '../lib/states';

/** Ce que le back rend d'une publication pour proposer « Annuler » ; null si l'article était déjà en ligne. */
export interface PublicationReceipt { id: string; previousStatus: ArticleStatus; undoSeconds: number }
export interface PublishedArticle { id: string; title: string; status: ArticleStatus; publication?: PublicationReceipt | null }

/** Une ligne de l'historique d'un article (`GET /articles/:id/history`). */
export interface TimelineEntry {
  id:   string;
  type: 'created' | 'sent_to_review' | 'published' | 'unpublished' | 'restored' | 'archived' | 'unarchived';
  at:   string;
  by:   string;
  withoutValidation: boolean;
  republished:       boolean;
  reason:            string | null;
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

export const publicationApi = {
  publish: (id: string, expectedStatus: ArticleStatus, acceptIncomplete: boolean, summary?: string) =>
    apiClient.put<PublishedArticle>(`/articles/${id}/publish`, { expectedStatus, acceptIncomplete, ...(summary && { summary }) }),
  undo: (id: string, publicationId: string) =>
    apiClient.post<PublishedArticle>(`/articles/${id}/publish/undo`, { publicationId }),
  sendToReview: (id: string) => apiClient.put<PublishedArticle>(`/articles/${id}/send-to-review`),
  history: (id: string) => apiClient.get<TimelineEntry[]>(`/articles/${id}/history`),
  /** L'état d'un article avant de l'ouvrir ; sa réponse sert à l'afficher (`takePrefetched`), sans le relire. */
  prefetch: async (id: string): Promise<ArticleStatus> => {
    const raw = await apiClient.get<{ status: ArticleStatus }>(`/articles/${id}`);
    prefetched = { id, raw, at: Date.now() };
    return raw.status;
  },
  /** Les passages à montrer dans l'alerte, et qui verra l'article. */
  toComplete: async (id: string): Promise<{ passages: ToCompletePassage[]; isPublic: boolean }> => {
    const a = await apiClient.get<{ toComplete?: unknown; visibility?: string }>(`/articles/${id}`);
    return { passages: readPassages(a.toComplete), isPublic: a.visibility === 'public' };
  },
};
