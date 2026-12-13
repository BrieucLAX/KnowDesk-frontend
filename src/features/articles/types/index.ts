import type { Essentiel } from '../lib/essentiel';
import type { McpDraftTrace } from '../lib/mcpDraft';
export type ArticleStatus  = 'draft' | 'published' | 'archived';

/** Ce qui est signalé aux relecteurs (lot 5b) ; null : relu par le chargé qualité. */
export type ArticleReviewSignal = 'non_relu' | 'a_completer';

/**
 * La relecture d'un article publié pour relecture (lot 5b, US 6.1 et 6.2), telle que le back la
 * rend ; null : jamais publié pour relecture (un conseiller ne voit pas ces articles).
 */
export interface ArticleReview {
  /** Vrai tant que la base n'est pas ouverte : invisible des conseillers et des clients. */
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
  /** Article publié non modifié depuis > 6 mois. Calculé à la volée
   *  backend (cf articles.repository.findMany). Pas de
   *  `last_reviewed_at` séparé pour l'instant — si on veut un bouton
   *  « C'est à jour » à la FAQ, faudra une migration. */
  isStale:      boolean;
  /** Nombre d'events `article.view` sur les 30 derniers jours. */
  viewsCount:   number;
  /** 'internal' (défaut) ou 'public' — gouvernance visibilité chatbot. */
  visibility:   'internal' | 'public';
  review?:      ArticleReview | null;
  /** KD-45 : brouillon créé par un assistant IA (pastille « Créé par Claude »). */
  mcpDraft?:    McpDraftTrace | null;
}
