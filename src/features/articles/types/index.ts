import type { Essentiel } from '../lib/essentiel';
import type { McpDraftTrace } from '../lib/mcpDraft';
import type { MissingPart, StateMark, ToCompletePassage } from '../lib/states';

/** Un article non archivé a un seul état (KD-80, `lib/states.ts`). */
export type ArticleStatus  = 'draft' | 'in_review' | 'validated' | 'published' | 'archived';

/** Ce qui est signalé aux relecteurs (lot 5b) ; null : vérifié pendant l'onboarding, ou validé depuis. */
export type ArticleReviewSignal = 'non_relu' | 'a_completer';

/**
 * La relecture d'un article (onboarding, lot 5b) et ses commentaires, telle que le back la rend ;
 * null : ni passé par l'onboarding, ni envoyé en relecture, ni commenté. L'état est dans `status`.
 */
export interface ArticleReview {
  inReview: boolean;
  signal:   ArticleReviewSignal | null;
  /** Article déjà dans la base, mis à jour par la publication. */
  replaced: boolean;
  comments: number;
}

export interface ArticleVersion {
  version:   number;
  updatedAt: string;
  authorName: string;
  summary?:  string;  // optional change summary
}

export interface Article {
  id:          string;
  title:       string;
  content:     string;       // stored as HTML (from Tiptap)
  status:      ArticleStatus;
  categoryId:  string;
  categoryName: string;
  version:     number;
  versions:    ArticleVersion[];
  authorName:  string;
  updatedAt:   string;
  createdAt:   string;
  faqs:        ArticleFaq[];
  tags?:       string[];     // display_names ; absent si l'API n'a pas hydraté
  /** 'internal' : réservé à l'équipe (carte « Interne · réservé aux agents ») ; absent d'une réponse ancienne. */
  visibility?: 'internal' | 'public';
  review?:     ArticleReview | null;
  /** Qui a validé ou publié, et quand (KD-75) ; null : inconnu, ou conseiller. */
  stateMark?:  StateMark | null;
  /** Ce qui manque à un article pas encore publié (KD-74) : vide, ou passages « à compléter ». */
  missing:     MissingPart[];
  toComplete:  ToCompletePassage[];
  /** « L'essentiel » d'un article publié (KD-49) ; null sans résumé, absent d'un back d'avant. */
  essentiel?:  Essentiel | null;
  /** Brouillon créé par un assistant IA par le connecteur MCP (KD-45) ; null sinon, absent d'un back d'avant. */
  mcpDraft?:   McpDraftTrace | null;
}

export interface ArticleFaq {
  id:       string;
  question: string;
  answer:   string;
  followUpQuestions?: string[];
}

export interface ArticleListItem {
  id:           string;
  title:        string;
  status:       ArticleStatus;
  categoryId:   string;
  categoryName: string;
  version:      number;
  authorName:   string;
  updatedAt:    string;
  tags?:        string[];
  /** Nombre d'events `article.view` sur les 30 derniers jours. */
  viewsCount:   number;
  /** 'internal' (défaut) ou 'public' — gouvernance visibilité chatbot. */
  visibility:   'internal' | 'public';
  review?:      ArticleReview | null;
  stateMark?:   StateMark | null;
  /** « Vide » et « N infos à compléter » (KD-74), avant la publication seulement. */
  missing:         MissingPart[];
  toCompleteCount: number;
  /** KD-45 : brouillon créé par un assistant IA (pastille « Créé par Claude »). */
  mcpDraft?:    McpDraftTrace | null;
}
