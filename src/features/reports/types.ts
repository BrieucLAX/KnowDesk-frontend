export type ArticleProblem = 'info_fausse' | 'info_manquante' | 'difficile';
export type ReportType     = ArticleProblem | 'reponse_manquante';
export type ReportStatus   = 'envoye' | 'pris_en_charge' | 'traite' | 'cloture';

interface Person { id: string; name: string }

/** Un signalement, tel que le rend `GET /reports` (administrateurs et responsables). */
export interface Report {
  id:               string;
  type:             ReportType;
  status:           ReportStatus;
  comment:          string | null;
  searchQuery:      string | null;
  customerQuestion: string | null;
  /** null : réponse manquante, ou article supprimé depuis. */
  article:          { id: string; title: string; published: boolean } | null;
  articleVersion:   number | null;
  author:           Person | null;
  assignee:         Person | null;
  message:          string | null;
  correctedArticle: { id: string; title: string } | null;
  /** Autres signalements ouverts sur le même article. */
  othersOpen:       number;
  createdAt:        string;
  assignedAt:       string | null;
  closedAt:         string | null;
}

export interface ReportsMeta {
  total:   number;
  counts:  Record<ReportStatus, number>;
  page:    number;
  perPage: number;
}
