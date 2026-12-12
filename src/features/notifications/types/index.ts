export type NotificationType =
  | 'article_published'
  | 'article_updated'
  | 'member_joined'
  | 'learning_renewal'
  /** Nouveau signalement (KD-48) : `payload` porte `reportId` et `reportType`, jamais le texte. */
  | 'report_created'
  /** Réponse à un de ses signalements (KD-40), lue surtout dans l'extension : `reportId` et `status`. */
  | 'report_answered';

export interface Notification {
  id:         string;
  org_id:     string;
  user_id:    string;
  type:       NotificationType;
  payload:    Record<string, unknown>;
  read_at:    string | null;
  created_at: string;
}

export interface NotificationMeta {
  unreadCount: number;
  page:        number;
  perPage:     number;
}
