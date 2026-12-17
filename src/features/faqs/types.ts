import type { ArticleStatus } from '../articles/types';
import type { MissingPart, StateMark, ToCompletePassage } from '../articles/lib/states';

/** Les états d'un article, sans « Archivé » : une FAQ ne s'archive pas (KD-73, lot 2). */
export type FaqStatus     = Exclude<ArticleStatus, 'archived'>;
export type FaqVisibility = 'internal' | 'public';

export interface FaqListItem {
  id:                string;
  question:          string;
  status:            FaqStatus;
  visibility:        FaqVisibility;
  category_id:       string | null;
  category_name:     string | null;
  linked_article_id: string | null;
  position:          number;
  /** Cumulatif depuis la création — gardé pour compat. */
  views:             number;
  /** Vues sur les 30 derniers jours (event `faq.view`), parité avec articles. */
  views_30d:         number;
  helpful_yes:       number;
  helpful_no:        number;
  last_reviewed_at:  string | null;
  updated_at:        string;
  tags:              string[];
  /** Ce qui manque avant la publication : question, réponse (« Vide ») ; mentions « à compléter ». */
  missing?:          MissingPart[];
  toCompleteCount?:  number;
  /** En relecture, et pas vérifiée pendant l'onboarding (KD-79). */
  unverified?:       boolean;
  /** Qui a validé ou publié, et quand (KD-75) ; null : inconnu. */
  stateMark?:        StateMark | null;
}

export interface FaqDetail extends FaqListItem {
  answer:            string;
  /** KD-20 : 'html' pour une FAQ importée d'une base existante (mise en forme, liens, images) ; absent ou 'text' sinon. */
  answer_format?:    'text' | 'html';
  toComplete?:       ToCompletePassage[];
  created_by:        string | null;
  created_at:        string;
}

export type FaqSortBy  = 'updated' | 'views' | 'helpful' | 'category';
export type FaqSortDir = 'asc' | 'desc';

export interface FaqListFilters {
  status?:     FaqStatus;
  categoryId?: string;
  /** Si true et categoryId fourni → backend élargit aux sous-catégories. */
  includeSubcategories?: boolean;
  q?:          string;
  /** Multi-tag AND : la FAQ doit porter tous les tags. Slugs lowercase. */
  tags?:       string[];
  sortBy?:     FaqSortBy;
  sortDir?:    FaqSortDir;
  page?:       number;
  perPage?:    number;
}

export interface FaqInput {
  question:         string;
  answer:           string;
  /** L'état affiché : publiée entre-temps par quelqu'un d'autre, rien n'est écrit. */
  expectedStatus?:  FaqStatus;
  visibility?:      FaqVisibility;
  categoryId?:      string | null;
  linkedArticleId?: string | null;
  tags?:            string[];
}

export interface FaqHistoryActor {
  id:        string;
  email:     string | null;
  firstName: string | null;
  lastName:  string | null;
}

export interface FaqHistoryEntry {
  id:        string;
  action:    'faq.updated' | 'faq.deleted';
  createdAt: string;
  actor:     FaqHistoryActor | null;
}

/** Un changement d'état : qui, quoi, quand (KD-73). */
export interface FaqStateEntry {
  id:   string;
  type: 'created' | 'sent_to_review' | 'validated' | 'returned_to_review' | 'published' | 'unpublished' | 'deleted'
    /** Contrôlée pendant l'onboarding (KD-79) : une trace, pas un état. */
    | 'verified';
  at:   string;
  by:   string;
  withoutValidation: boolean;
  reason:            string | null;
  /** Remise en relecture après une modification : ce qui a changé. */
  changed?:          string[];
}

export interface FaqHistory {
  states?: FaqStateEntry[];
  creation: {
    createdAt: string;
    actorId:   string | null;
  };
  entries: FaqHistoryEntry[];
}
