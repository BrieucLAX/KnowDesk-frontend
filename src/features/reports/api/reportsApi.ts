import { apiClient } from '../../../shared/lib/apiClient';
import type { SearchResult } from '../../search/types';
import type { ArticleProblem, Report, ReportsMeta, ReportStatus } from '../types';

export const REPORTS_PER_PAGE = 20;

export const reportsApi = {
  reportArticle: (body: { type: ArticleProblem; articleId: string; articleVersion: number; comment?: string }) =>
    apiClient.post('/reports', body),

  list: (status: ReportStatus | null, page: number) =>
    apiClient.getWithMeta<Report[], ReportsMeta>(`/reports?${status ? `status=${status}&` : ''}page=${page}&perPage=${REPORTS_PER_PAGE}`),

  take:    (id: string) => apiClient.post(`/reports/${id}/take`, {}),
  resolve: (id: string, body: { message?: string; correctedArticleId: string | null; applyToOthers: boolean }) =>
    apiClient.post<{ closed: number }>(`/reports/${id}/resolve`, body),
  dismiss: (id: string, body: { message: string; applyToOthers: boolean }) =>
    apiClient.post<{ closed: number }>(`/reports/${id}/dismiss`, body),

  /** Articles publiés dont le texte répond à la recherche (l'index ne contient que les publiés). */
  searchArticles: async (q: string) => (await apiClient.get<SearchResult[]>(`/search?q=${encodeURIComponent(q)}&types=article&perPage=5`))
    .filter(r => r.type === 'article')
    .map(r => ({ id: r.id, title: r.title.replace(/<\/?mark>/g, '') })),
};
