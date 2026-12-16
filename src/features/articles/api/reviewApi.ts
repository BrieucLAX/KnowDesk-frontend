import { apiClient } from '../../../shared/lib/apiClient';
import type { ArticleReview, ArticleStatus } from '../types';

/** Un type dans le bandeau d'avancement (KD-76) : les nombres des onglets, et ce qui est à regarder avant de publier. */
export interface KindProgress { inReview: number; validated: number; incomplete: number; empty: number }

/**
 * Ce que « Ouvrir la base » publie (la base initiale encore à publier ; `toComplete` : contenus vides),
 * et `progress`, le bandeau, qui compte tout ce qui est en relecture ou validé. Tout à 0 pour un conseiller.
 */
export interface ReviewSummary {
  inReview:    number;
  toComplete:  number;
  /** Absent d'un back d'avant le lot 3 : pas de bandeau. `visible` : il reste un contenu de la base initiale à publier. */
  progress?:   { visible: boolean; articles: KindProgress; faqs: KindProgress };
  /** Absent d'une réponse d'avant le lot 2 ; à 0 sans le module FAQ. `toComplete` : sans question ou sans réponse. */
  faqs?:       { inReview: number; toComplete: number };
}

export interface OpenBaseResult {
  /** Articles publiés. */
  opened:     number;
  /** Articles encore vides, restés en relecture « À compléter ». */
  toComplete: number;
  faqs?:      { opened: number; toComplete: number };
  summary:    ReviewSummary;
}

export interface ArticleComment {
  id:         string;
  body:       string;
  createdAt:  string;
  authorId:   string | null;
  /** Relu dans le profil par le back : prénom et nom, sinon « un membre de l'équipe ». */
  authorName: string;
}

/** La relecture d'un article telle que le back la rend, ou null (champ absent d'une réponse ancienne). */
export function readReview(raw: unknown): ArticleReview | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<ArticleReview>;
  return {
    inReview: r.inReview === true,
    signal:   r.signal === 'non_relu' || r.signal === 'a_completer' ? r.signal : null,
    replaced: r.replaced === true,
    comments: typeof r.comments === 'number' ? r.comments : 0,
  };
}

/** Base en relecture (lot 5b, US 6.1 et 6.2) : nombres, « Ouvrir la base », commentaires d'article. */
export const reviewApi = {
  getReviewSummary: () => apiClient.get<ReviewSummary>('/articles/review'),
  openBase:         () => apiClient.post<OpenBaseResult>('/articles/review/open', {}),
  listComments:     (articleId: string) => apiClient.get<ArticleComment[]>(`/articles/${articleId}/comments`),
  addComment:       (articleId: string, body: string) => apiClient.post<ArticleComment[]>(`/articles/${articleId}/comments`, { body }),
  /** Un relecteur ne modifie que le titre et le texte d'un article en relecture (le back refuse le reste : 422). */
  saveText:         (articleId: string, title: string, html: string) =>
    apiClient.patch<{ status?: ArticleStatus }>(`/articles/${articleId}`, { title, content: { html } }),
};
