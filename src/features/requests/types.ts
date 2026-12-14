import type { ReportType } from '../reports/types';

/** KD-56 : statuts d'une demande (back, migration 88). */
export type RequestStatus = 'non_attribuee' | 'prise_en_charge' | 'traitee' | 'classee_sans_suite';
export type RequestType   = ReportType | 'nouvelle_procedure';
export type RequestOrigin = 'conseiller' | 'qualite' | 'formation';
/** Les trois onglets de la file (KD-57), noms du back. */
export type QueueTab      = 'non_attribuees' | 'mes_demandes' | 'toutes';
/** KD-61 : motif de « Clôturer sans modification ». */
export type CloseReason   = 'deja_corrige' | 'article_juste' | 'hors_perimetre';

interface Person { id: string; name: string }

/** Une ligne de la file, telle que la rend `GET /reports?tab=` (ou `POST …/take`, `…/put-back`). */
export interface RequestItem {
  id:               string;
  type:             RequestType;
  status:           RequestStatus;
  origin:           RequestOrigin;
  /** null : pas d'article (réponse manquante, nouvelle procédure) ou article supprimé (`articleDeleted`). */
  article:          { id: string; title: string } | null;
  articleDeleted:   boolean;
  searchQuery:      string | null;
  customerQuestion: string | null;
  comment:          string | null;
  /** Ligne : « Prénom N. » ; détail : prénom et nom. null : compte supprimé. */
  author:           Person | null;
  assignee:         Person | null;
  createdAt:        string;
  closedAt:         string | null;
  /** KD-62 : la demande a une pièce jointe (encore gardée). */
  hasAttachment:    boolean;
}

/** KD-64 : filtres de la file, tous facultatifs ; `category` : identifiant ou `none` (« Sans catégorie »). */
export interface QueueFilters {
  origin?:   RequestOrigin;
  type?:     RequestType;
  category?: string;
}

/** KD-62 : ce que `GET /reports/create-form` rend au formulaire « Nouvelle demande ». */
export interface CreateForm {
  /** Origine imposée par l'équipe de la personne ; null : à choisir entre Qualité et Formation. */
  origin:    'qualite' | 'formation' | null;
  canAssign: boolean;
}

/** KD-62 : un article publié proposé dans « Article concerné ». */
export interface ArticleOption { id: string; title: string; category: string | null }

export type AttachmentFormat = 'pdf' | 'doc' | 'docx';

export interface QueueMeta {
  tab:     QueueTab;
  total:   number;
  counts:  Record<QueueTab, number>;
  /** KD-60 : demandes attribuées par un autre depuis la dernière ouverture de « Mes demandes ». */
  received: number;
  page:    number;
  perPage: number;
}

export type RequestEventType = 'creee' | 'prise_en_charge' | 'remise_dans_la_file' | 'attribuee' | 'reattribuee' | 'traitee' | 'classee';

export interface RequestEvent {
  id:        string;
  type:      RequestEventType;
  comment:   string | null;
  createdAt: string;
  actor:     Person | null;
  target:    Person | null;
  /** « Réattribuée de X à Y » : X. */
  source:    Person | null;
  /** Motif d'une clôture du lot 2 (KD-61) ; null sinon. */
  reason:    CloseReason | null;
  /**
   * KD-63 : remise dans la file sans geste de la personne (`source`) : compte désactivé, retiré de
   * l'organisation, plus le droit de modifier, compte supprimé. Null sinon (et absent d'un back
   * d'avant le lot 4).
   */
  requeueReason?: RequeueReason | null;
}

export type RequeueReason = 'desactive' | 'retire' | 'droits' | 'supprime';

/** Une personne à qui attribuer (KD-60), `GET /reports/assignees`. */
export interface Assignee {
  id:   string;
  name: string;
  team: 'qualite' | 'formation' | 'service_client' | null;
  /** Demandes prises en charge en ce moment. */
  open: number;
}

/** Le détail (KD-58), `GET /reports/:id`. */
export interface RequestDetail extends Omit<RequestItem, 'article'> {
  articleVersion:   number | null;
  article:          { id: string; title: string; status: string; category: string | null; essentiel: string | null; version: number } | null;
  message:          string | null;
  correctedArticle: { id: string; title: string } | null;
  assignedAt:       string | null;
  othersOpen:       Array<{ id: string; type: RequestType; status: RequestStatus; createdAt: string; author: string }>;
  history:          RequestEvent[];
  /** KD-61 : venue d'un conseiller (il reçoit le message) ; sinon le message reste dans la demande. */
  fromAdvisor:      boolean;
  /** KD-61 : motif ; null pour une demande ouverte ou fermée avant le lot 2. */
  closeReason:      CloseReason | null;
  /** KD-62 : la pièce jointe ; null si aucune, ou effacée (`attachmentErasedAt`). */
  attachment:       { name: string; size: number; format: AttachmentFormat } | null;
  attachmentErasedAt: string | null;
  /** Ce que la personne connectée peut faire, décidé par le back. */
  can:              { take: boolean; putBack: boolean; assign: boolean; close: boolean; editArticle: boolean };
}
