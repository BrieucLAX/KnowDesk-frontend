/**
 * Miroir des réponses du module onboarding du back
 * (src/modules/onboarding/onboarding.service.ts, onboarding.cadrage.ts).
 */

export interface OnboardingLimits {
  maxFileBytes:           number;
  maxDocumentsPerProject: number;
  maxProjectBytes:        number;
  maxFilesPerUpload:      number;
  /** Caractères de texte qu'une analyse peut lire (plafond d'entrée du back). */
  maxTextChars?:          number;
}

/** Statut du parcours (back, migration 65, `onboarding.projectStatus`). */
export type ProjectStatus =
  | 'documents' | 'contexte' | 'analyse_en_cours' | 'questions' | 'plan' | 'redaction_en_cours' | 'relecture' | 'publie';

export interface OnboardingProjectSummary {
  id:             string;
  name:           string;
  createdAt:      string;
  updatedAt:      string;
  documentsCount: number;
  totalBytes:     number;
  /** Statut du parcours ; null avant la migration 65 du back (ou absent d'un back plus ancien). */
  status?:         ProjectStatus | null;
  /** Étape en cours, 1 à 5 (l'analyse attend à l'étape 3). */
  currentStep?:    1 | 2 | 3 | 4 | 5 | null;
  /** Étapes terminées, 0 à 5 (5 une fois la base publiée). */
  completedSteps?: number | null;
  publishedAt?:    string | null;
  /**
   * KD-20 : le parcours du projet. `base` : intégrer une base existante (parcours 1) ;
   * `documents` : créer la base à partir des documents (parcours 2, celui de tous les projets
   * d'avant) ; null : pas encore choisi. Absent (back d'avant) : parcours 2.
   */
  journey?:        Journey | null;
}

export type Journey = 'base' | 'documents' | 'base_documents';

export interface OnboardingProject extends OnboardingProjectSummary {
  limits:         OnboardingLimits;
  /** Dernière version de la fiche de cadrage, null s'il n'y en a pas. */
  cadrageVersion: number | null;
  /** Caractères de texte mesurés à l'import, documents non mesurés exclus. */
  textChars?:           number;
  /** Documents importés avant la mesure du volume. */
  unmeasuredDocuments?: number;
}

/**
 * `zip` : anciennes lignes seulement (lot 2a : une archive est développée en documents, jamais stockée).
 * `eml`, `msg` (KD-1 lot 1) : un e-mail, dont les pièces jointes deviennent des documents séparés.
 */
export type OnboardingFormat = 'pdf' | 'docx' | 'pptx' | 'xlsx' | 'md' | 'zip' | 'eml' | 'msg';

/** Les 8 types de document (contrat lot 2a, section 1 ; KD-1 lot 1 : « Communications internes »), dans l'ordre de leur rang par défaut. */
export type DocumentTypeKey =
  | 'conditions_contrats' | 'tarifs' | 'descriptions_offres' | 'procedures_internes'
  | 'communications_internes' | 'supports_formation' | 'communications_clients' | 'base_faq';

export type DocumentUsage = 'client' | 'interne';
/** Qui a posé la valeur : KnowDesk (classement) ou l'utilisateur (jamais écrasée ensuite). */
export type ValueOrigin = 'knowdesk' | 'utilisateur';
/**
 * `titre` : dans le nom du fichier ; `corps` : dans le texte (avec sa page) ; `aucune` : cherchée, rien trouvé ;
 * `envoi` (KD-1 lot 1) : la date d'envoi d'un e-mail.
 */
export type DateOrigin = 'titre' | 'corps' | 'utilisateur' | 'aucune' | 'envoi';
export type DocumentState = 'lu' | 'illisible';
export type ClassificationStatus = 'en_attente' | 'en_cours' | 'termine' | 'echec';

export interface OnboardingDocument {
  id:        string;
  filename:  string;
  format:    OnboardingFormat;
  sizeBytes: number;
  sha256:    string;
  /** Caractères de texte mesurés à l'import ; null : importé avant la mesure. */
  textChars?: number | null;
  /** Figé par une analyse : ne peut plus être retiré. */
  locked:    boolean;
  createdAt: string;
  // Lot 2a « Documents » (contrat, section 5).
  /** Titre lisible proposé par KnowDesk ; null : l'écran montre le nom du fichier. */
  title:                string | null;
  documentType:         DocumentTypeKey | null;
  typeOrigin:           ValueOrigin | null;
  usage:                DocumentUsage | null;
  usageOrigin:          ValueOrigin | null;
  /** Type incertain (ou classement en échec) : badge « À vérifier » jusqu'à ce que l'utilisateur confirme ou change le type. */
  toVerify:             boolean;
  /** `YYYY-MM-DD`. */
  date:                 string | null;
  /** null : pas encore cherchée. */
  dateOrigin:           DateOrigin | null;
  /** Posée seulement avec `corps`. */
  datePage:             number | null;
  state:                DocumentState;
  classificationStatus: ClassificationStatus;
  /**
   * KD-20, lot 3a (parcours 3) : le document « Votre base existante », écrit par KnowDesk à partir
   * de la base importée, avec ses nombres ; null (ou absent, back d'avant) pour un document déposé.
   */
  base?: { articles: number; faqs: number } | null;
  /**
   * KD-32 (parcours 2) : `propose` quand le classement a pris ce document pour une base ou une FAQ
   * existante (bandeau vers le parcours 3, le document rangé dans « Communications aux clients ») ;
   * `ferme` une fois le bandeau fermé ; null ou absent sinon.
   */
  baseHint?: 'propose' | 'ferme' | null;
  /**
   * KD-1 lot 1 : l'e-mail dont ce document est une pièce jointe ; null (ou absent) pour un document
   * déposé tel quel. `subject` est un texte prêt (« E-mail sans objet » au besoin) ; `documentId`
   * vaut null quand l'e-mail a été retiré (la mention reste).
   */
  attachedTo?: { documentId: string | null; subject: string } | null;
}

/** Un type de document du projet (`GET …/document-types`), trié par rang. */
export interface DocumentTypeDef {
  key:          DocumentTypeKey;
  name:         string;
  rank:         number;
  internalRule: 'plus_recent' | 'demander';
}

/** Synthèse d'un import (`meta.summary` du POST …/documents). */
export interface ImportSummary {
  /** Fichiers trouvés (archives développées, fichiers parasites exclus). */
  received:    number;
  /** Documents créés, illisibles compris. */
  created:     number;
  duplicates:  Array<{ filename: string; reason: 'nom' | 'contenu'; duplicateOf: string }>;
  /** `attachedTo` (KD-1 lot 1) : objet de l'e-mail dont ce document illisible est une pièce jointe. */
  unreadable:  Array<{ id: string; filename: string; attachedTo?: string }>;
  /**
   * Membres d'archive d'un format non accepté, ignorés. KD-1 lot 1 : avec `attachedTo` (objet de
   * l'e-mail), une pièce jointe non importée, et sa raison.
   */
  unsupported: Array<{ filename: string; attachedTo?: string; reason?: UnsupportedReason }>;
  /** KD-1 lot 1 : pièces jointes d'e-mails devenues des documents dans cet envoi. */
  attachments?: number;
}

/** Pourquoi un fichier n'a pas été importé (KD-1 lot 1 ; `vide` : pièce jointe vide, lot 2). */
export type UnsupportedReason = 'format' | 'nombre' | 'taille' | 'imbrication' | 'vide';

/** Ce que l'utilisateur corrige sur un document (PATCH, au moins un champ). */
export interface DocumentPatch {
  /** La valeur actuelle confirme le type proposé. */
  documentType?: DocumentTypeKey;
  usage?:        DocumentUsage;
  /** null : date retirée. */
  date?:         string | null;
  /** KD-32 : garder le parcours 2, le bandeau se ferme. */
  baseHint?:     'ferme';
}

export interface OnboardingNotice {
  version:    string;
  text:       string;
  sha256:     string;
  /** Acceptation de l'utilisateur courant pour cette version, null sinon. */
  acceptedAt: string | null;
}

// ── Analyses (back, étape F2) ─────────────────────────────────

/** queued : pas encore acceptée par le service d'analyse ; running : en cours chez lui. */
export type AnalysisStatus = 'queued' | 'running' | 'succeeded' | 'failed';

/** Étapes du pipeline, plus `storing` (le back enregistre l'audit et ses images). */
export type AnalysisStage =
  | 'download' | 'cadrage' | 'parsing' | 'extraction' | 'detection' | 'questions' | 'storing'
  // Lecture globale (audit 0.8.0) : noms fixés avec le back (migration 50) et la PR 5 du pipeline.
  | 'images' | 'reading' | 'verification';

export interface OnboardingAnalysis {
  id:             string;
  status:         AnalysisStatus;
  stage:          AnalysisStage | null;
  /** Avancement i/n de l'étape en cours (lecture, extraction). */
  done:           number;
  total:          number;
  llmCalls:       number;
  llmRetries:     number;
  /** Version de la fiche figée au lancement. */
  cadrageVersion: number;
  /** Documents figés au lancement. */
  documents:      Array<{ id: string; filename: string }>;
  /** Code seul, jamais de message (voir lib/analysisStatus.ts). */
  errorCode:      string | null;
  pipelineVersion: { package: string; commit: string; prompts: string[] } | null;
  createdAt:      string;
  createdBy:      string | null;
  submittedAt:    string | null;
  finishedAt:     string | null;
  /** Au-delà, l'analyse est arrêtée (60 min après le lancement). */
  deadlineAt:     string;
}

export interface AnalysisQuota {
  used: number;
  max:  number;
}
