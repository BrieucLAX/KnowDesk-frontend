import { apiClient } from '../../../shared/lib/apiClient';
import type { ArticleOption, Assignee, CloseReason, CreateForm, QueueFilters, QueueMeta, QueueTab, RequestDetail, RequestItem } from '../types';

/** `?tab=…&page=…` et les filtres actifs (KD-64), lus par le serveur. */
export function queueQuery(tab: QueueTab, page: number, filters: QueueFilters = {}): string {
  const params = new URLSearchParams({ tab, page: String(page) });
  for (const key of ['origin', 'type', 'category'] as const) if (filters[key]) params.set(key, filters[key]!);
  return `?${params.toString()}`;
}

export const requestsApi = {
  queue:   (tab: QueueTab, page: number, filters: QueueFilters = {}) => apiClient.getWithMeta<RequestItem[], QueueMeta>(`/reports${queueQuery(tab, page, filters)}`),
  /** KD-62 : origine imposée, droit d'attribuer. */
  createForm: () => apiClient.get<CreateForm>('/reports/create-form'),
  /** KD-62 : articles publiés dont le titre contient `q`. */
  articleOptions: (q: string) => apiClient.get<ArticleOption[]>(`/reports/article-options?q=${encodeURIComponent(q)}`),
  /** KD-62 : « Créer la demande » (multipart : champs et fichier `attachment`). */
  create:  (form: FormData) => apiClient.postForm<RequestItem>('/reports/requests', form),
  /** KD-62 : lien signé de 5 minutes vers la pièce jointe. */
  attachmentLink: (id: string) => apiClient.get<{ url: string; expiresIn: number }>(`/reports/${id}/attachment`),
  badge:   () => apiClient.get<{ tab: QueueTab; count: number; received: number }>('/reports/badge'),
  detail:  (id: string) => apiClient.get<RequestDetail>(`/reports/${id}`),
  /** « Je m'en occupe » : la ligne à jour ; 409 `REPORT_ALREADY_TAKEN` avec le nom de la personne. */
  take:    (id: string) => apiClient.post<RequestItem>(`/reports/${id}/take`, {}),
  putBack: (id: string, comment: string) => apiClient.post<RequestItem>(`/reports/${id}/put-back`, comment ? { comment } : {}),
  /** KD-60 : administrateur et responsable. */
  assignees: () => apiClient.get<Assignee[]>('/reports/assignees'),
  assign:  (id: string, assigneeId: string) => apiClient.post<RequestItem>(`/reports/${id}/assign`, { assigneeId }),
  /** KD-61 : « Clôturer sans modification ». */
  close:   (id: string, reason: CloseReason, message: string) => apiClient.post<RequestItem>(`/reports/${id}/close`, { reason, message }),
  /** KD-60 : « Mes demandes » ouvert, la pastille de l'onglet repart de zéro. */
  markReceivedSeen: () => apiClient.post<{ received: number }>('/reports/received/seen', {}),
};
