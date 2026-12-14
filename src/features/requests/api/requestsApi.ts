import { apiClient } from '../../../shared/lib/apiClient';
import type { QueueMeta, QueueTab, RequestDetail, RequestItem } from '../types';

export const requestsApi = {
  queue:   (tab: QueueTab, page: number) => apiClient.getWithMeta<RequestItem[], QueueMeta>(`/reports?tab=${tab}&page=${page}`),
  badge:   () => apiClient.get<{ tab: QueueTab; count: number }>('/reports/badge'),
  detail:  (id: string) => apiClient.get<RequestDetail>(`/reports/${id}`),
  /** « Je m'en occupe » : la ligne à jour ; 409 `REPORT_ALREADY_TAKEN` avec le nom de la personne. */
  take:    (id: string) => apiClient.post<RequestItem>(`/reports/${id}/take`, {}),
  putBack: (id: string, comment: string) => apiClient.post<RequestItem>(`/reports/${id}/put-back`, comment ? { comment } : {}),
};
