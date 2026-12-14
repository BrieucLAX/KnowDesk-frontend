import { apiClient } from '../../../shared/lib/apiClient';
import type { Assignee, CloseReason, QueueMeta, QueueTab, RequestDetail, RequestItem } from '../types';

export const requestsApi = {
  queue:   (tab: QueueTab, page: number) => apiClient.getWithMeta<RequestItem[], QueueMeta>(`/reports?tab=${tab}&page=${page}`),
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
