/**
 * « À clarifier » : l'audit 0.8.0 de la lecture globale (plan-lecture-globale.md §3.4 et §3.7).
 *
 * Le back lit l'audit défensivement et renvoie `reading` à côté de lui : les cartes (nature,
 * documents, citations vérifiées de chaque côté, analyse du modèle, réponses de la nature), les
 * notes temporaires, les points écartés. Ici : les libellés, l'ordre des natures, la progression
 * et la forme des réponses envoyées (decision-0.8.0).
 *
 * L'analyse du modèle (raison, proposition) ne s'affiche que sous « Analyse proposée par l'IA » :
 * elle aide à répondre, elle n'entre jamais dans une réponse. Seul son sujet sert aussi de libellé
 * de repérage à la carte (cardTitle). Exception voulue : « Je suis la recommandation de l'IA »
 * (audit 0.9.0, et en consigne seule sur 0.8.0) fige la proposition dans la décision ; le back la
 * recopie depuis l'audit, elle sert de consigne de rédaction et n'est jamais recopiée dans la base.
 */
import { sourceRef, type Audit, type SourceRef } from './audit';
import type { Decision } from './decisions';

/**
 * Audits à cartes : 0.8.0, 0.9.0 qui ajoute « Je suis la recommandation de l'IA », 0.10.0 qui
 * ajoute les renvois vers un contenu absent, et 0.11.0 (plan v6, B2 et C) qui ajoute les cartes
 * levées par le code (`check`) et la raison d'écart « mesure terminée », et 0.12.0 (lot Elyra v2)
 * qui ajoute les courriels et les classeurs, et la base existante repérée (`base`), et 0.13.0 (lot
 * Elyra v2.1) qui ajoute les raisons d'écart « objet non nommé » et « même valeur », et 0.14.0
 * (lot Elyra v2.2) où une valeur d'écart dit ce qu'elle mesure (`unit.measure`), et 0.15.0 (lot
 * « images non disponibles ») qui dit les images non lues (`unreadImages`), et 0.16.0
 * (plan-construire-v1, lot A) qui regroupe les passages par valeur, écrit la recommandation par le
 * code quand une valeur est identifiée, et ajoute les cartes de versions. Même liste que
 * `READING_AUDIT_SCHEMAS` du back.
 */
export const READING_AUDIT_SCHEMAS: readonly string[] = ['0.8.0', '0.9.0', '0.10.0', '0.11.0', '0.12.0', '0.13.0', '0.14.0', '0.15.0', '0.16.0', '0.17.0', '0.18.0'];
export const isReadingAudit = (version: string): boolean => READING_AUDIT_SCHEMAS.includes(version);

// ── Contrat (GET …/audit, champ `reading`) ────────────────────

export type CardNature =
  | 'dated_change' | 'contradiction' | 'probable_error' | 'incomplete_or_outdated'
  /** Audit 0.16.0 : « X annule et remplace Y », et un document qui reprend les valeurs d'une version remplacée. */
  | 'remplacement_version' | 'reprise_version_remplacee';
export type SideLabel = 'A' | 'B';

export type CardAnswerCode =
  | 'accept_side' | 'adjust' | 'distinct_cases' | 'same_meaning' | 'different_subjects' | 'example_only'
  | 'complete' | 'remove' | 'up_to_date' | 'not_a_problem' | 'out_of_scope' | 'other_answer' | 'later'
  /** Décision 0.10.0 (audit 0.16.0). */
  | 'retain_value' | 'confirm_replacement' | 'confirm_update' | 'document_stays_valid';

/** Citation vérifiée : un passage d'un document (son SourceRef), ou de la fiche de cadrage. */
export type RawQuote =
  | { kind: 'document'; excerptRealigned: boolean; source: unknown }
  | { kind: 'briefing'; excerptRealigned: boolean; excerpt: string };

export interface ModelAnalysis { subject: string; reason: string; proposal: string }

export interface UnverifiedQuote { side: SideLabel; document: string; location: string; text: string; reason: string }

/** L'effet de « Je suis la recommandation de l'IA », lu par le pipeline ; null : consigne seule. */
export type RecommendedEffect = { type: 'accept_side'; side: SideLabel } | { type: 'complete' } | { type: 'retain_value'; group: string };

/** La recommandation d'une carte, telle que le back la recopiera dans la décision. */
export interface CardRecommendation { text: string; effect: RecommendedEffect | null; basis: string }

/** Audit 0.16.0 : les passages d'une carte qui donnent une même valeur, lue par le code. */
export interface ValueGroup {
  id:        string;
  /** Normalisée : un décimal avec un point, une date ISO ; le code la compare, l'écran montre `label`. */
  value:     string;
  dimension: string;
  /** La valeur telle qu'on la montre, écrite par le code : « 0,1952 € », « 36 mois ». */
  label:     string;
  quotes:    RawQuote[];
}

/** Audit 0.16.0 : un document d'une carte de versions ; sa date lue se montre, elle ne décide rien. */
export interface VersionDocument { documentId: string; path: string; dateRead: string | null }

/** Une valeur qui diffère entre deux documents, chacune avec sa citation vérifiée. */
export interface VersionDifference {
  subject:  string;
  oldValue: string;
  oldQuote: RawQuote;
  newValue: string;
  newQuote: RawQuote;
}

/** Une carte ligne par ligne rangée sous une carte de versions : plus posée, toujours consultable. */
export interface RangedCard {
  cardId:      string;
  rank:        number;
  nature:      string;
  subject:     string;
  documentIds: string[];
  origin:      'model' | 'code';
}

export interface ReplacementVersion {
  replacedDocument:  VersionDocument;
  replacingDocument: VersionDocument;
  differences:       VersionDifference[];
  rangedCards:       RangedCard[];
}

export interface VersionReuse {
  document:          VersionDocument;
  replacedDocument:  VersionDocument;
  replacingDocument: VersionDocument;
  replacementCardId: string;
  updates:           VersionDifference[];
  rangedCards:       RangedCard[];
}

export interface ReadingCard {
  id:               string;
  nature:           CardNature;
  rank:             number;
  mergedRanks:      number[];
  documentIds:      string[];
  sides:            Array<{ label: SideLabel; quotes: RawQuote[] }>;
  analysis:         ModelAnalysis;
  answers:          CardAnswerCode[];
  unverifiedQuotes: UnverifiedQuote[];
  /** « Je suis la recommandation de l'IA » : absente d'un back plus ancien, null sans recommandation. */
  recommendation?:  CardRecommendation | null;
  /**
   * Audit 0.10.0 : les citations qui renvoient à un contenu absent de vos documents (« voir grille
   * complète en pièce jointe »), leur extrait mot pour mot ; absent d'un back plus ancien.
   */
  absentReferences?: Array<{ documentId: string; excerpt: string }>;
  /** Audit 0.11.0 : `code` pour une carte levée par un contrôle du code ; absent d'un back plus ancien. */
  origin?:          'model' | 'code';
  /** Audit 0.11.0 : le contrôle du code, tel que le pipeline l'a écrit (lu par codeCheck) ; null sinon. */
  check?:           unknown;
  /** Audit 0.16.0 : au moins deux groupes ; vide ou absent, pas de valeur lisible, la carte comme avant. */
  valueGroups?:     ValueGroup[];
  /** Audit 0.16.0 : le groupe dont la recommandation écrit la valeur. */
  recommendedGroup?: string | null;
  /** Audit 0.16.0 : `code`, le texte de `recommendation` est écrit par le code ; le texte du modèle reste dans `analysis.proposal`. */
  recommendationOrigin?: 'code' | 'model' | null;
  /** Audit 0.16.0 : la paire de versions d'une carte `remplacement_version`. */
  replacement?:     ReplacementVersion | null;
  /** Audit 0.16.0 : le document et la paire reprise d'une carte `reprise_version_remplacee`. */
  versionReuse?:    VersionReuse | null;
}

export interface TemporaryNote {
  id:          string;
  rank:        number;
  documentIds: string[];
  window:      { start: string | null; end: string | null };
  quotes:      RawQuote[];
  analysis:    ModelAnalysis;
}

export interface RejectedPoint {
  rank:             number;
  nature:           string;
  documents:        string[];
  reason:           string;
  briefingQuotes:   RawQuote[];
  unverifiedQuotes: UnverifiedQuote[];
  analysis:         ModelAnalysis;
  /** Audit 0.11.0, `measure_ended` : le jour où la mesure s'est terminée (AAAA-MM-JJ). */
  endedOn?:         string | null;
  /**
   * Audit 0.11.0 : ses citations vérifiées, au format de celles des cartes ; pour une mesure
   * terminée, les passages de la mesure, montrés sous « Mesure terminée le … » ; depuis 0.13.0,
   * ceux d'un objet non nommé ou d'une même valeur, sous leur raison.
   */
  verifiedQuotes?:  RawQuote[];
  /**
   * Qui a écrit son analyse (back : `analysis.origin`) : `code` pour un écart de valeurs relevé par
   * le code (0.13.0, `unnamed_object`), sans « Analyse proposée par l'IA » ; `model` sinon.
   */
  origin?:          'model' | 'code';
  /** Audit 0.16.0, `ranged_under_version` : la carte de versions qui règle ce point. */
  versionCardId?:   string | null;
}

/**
 * Le back rend aussi, depuis l'audit 0.11.0, les valeurs extraites et leur extraction
 * (`extractedValues`, `extractionRun`) : l'écran ne les affiche pas, elles ne sont pas déclarées ici.
 */
export interface Reading {
  readingDate:           string | null;
  briefingGiven:         boolean;
  cards:                 ReadingCard[];
  temporaryNotes:        TemporaryNote[];
  rejectedPoints:        RejectedPoint[];
  unverifiedQuotes:      Partial<Record<string, number>>;
  unavailableDetections: string[];
  /**
   * Audit 0.12.0 : la base existante repérée par Knowdesk, jamais demandée ; null avant (ou absent
   * d'un back plus ancien) : rien n'est annoncé, la règle d'avant s'applique.
   */
  base?:                 ExistingBase | null;
  /**
   * Audit 0.15.0 : les images que l'analyse n'a pas lues (leur contenu n'est pas analysé) ; null
   * quand toutes ont été lues, et avant (ou absent d'un back plus ancien).
   */
  unreadImages?:         UnreadImages | null;
}

/**
 * Audit 0.15.0 (lot « images non disponibles ») : `vision_unavailable`, le modèle de lecture des
 * images n'a pas répondu (panne complète quand `count` vaut `total`) ; `unreadable`, il a répondu
 * et ces images n'ont pas pu être lues.
 */
export interface UnreadImages {
  cause:     'vision_unavailable' | 'unreadable';
  count:     number;
  total:     number;
  documents: Array<{ documentId: string; path: string; count: number }>;
}

const images = (n: number) => `${n} image${n > 1 ? 's' : ''}`;

/** Les images non lues, en clair : jamais « 0 », jamais tues. */
export function unreadImagesText(u: UnreadImages): string {
  const lost = u.count > 1
    ? 'les informations qu\'elles contiennent ne sont pas analysées'
    : 'les informations qu\'elle contient ne sont pas analysées';
  if (u.cause === 'vision_unavailable' && u.count === u.total) {
    return u.total > 1
      ? `Le modèle de lecture des images n'a pas répondu : aucune des ${u.total} images n'a été lue, ${lost}.`
      : `Le modèle de lecture des images n'a pas répondu : l'image n'a pas été lue, ${lost}.`;
  }
  if (u.cause === 'vision_unavailable') {
    return `Le modèle de lecture des images n'a pas répondu pour ${images(u.count)} sur ${u.total} : ${lost}.`;
  }
  return u.count > 1
    ? `${images(u.count)} n'ont pas pu être lues : ${lost}.`
    : `1 image n'a pas pu être lue : ${lost}.`;
}

/** `document_type` (audit 0.16.0 élargi, lot 2a) : les documents rangés dans le type « Base ou FAQ existante ». */
export type BaseReason = 'briefing' | 'numbered_files' | 'notion_export' | 'faq_documents' | 'document_type' | 'none';

export interface ExistingBase {
  mode:            'correct' | 'build';
  reason:          BaseReason;
  documentIds:     string[];
  briefingExcerpt: string | null;
}

const BASE_REASONS: Readonly<Record<BaseReason, string>> = {
  briefing:       'Votre fiche de cadrage la désigne',
  numbered_files: 'Ses fichiers sont numérotés « NN- »',
  notion_export:  'C\'est un export Notion',
  faq_documents:  'Plusieurs documents sont nommés FAQ, base ou KB, ou écrits en questions et réponses',
  document_type:  'C\'est le type choisi pour vos documents : « Base ou FAQ existante »',
  none:           'Aucun document n\'est désigné comme base dans votre fiche de cadrage, aucun fichier n\'est '
    + 'numéroté « NN- », il n\'y a pas d\'export Notion ni plusieurs documents de FAQ',
};

/**
 * Ce que Knowdesk annonce de la base (lot Elyra v2, décision du porteur du 2026-11-01) : la
 * détection décide, l'écran l'explique, sans rien demander. null pour un audit d'avant 0.12.0.
 */
export function baseAnnouncement(reading: Pick<Reading, 'base'>): { title: string; reason: string } | null {
  const base = reading.base;
  if (!base) return null;
  if (base.mode === 'build') {
    return { title: 'Pas de base existante', reason: `${BASE_REASONS.none}.` };
  }
  const n = base.documentIds.length;
  const excerpt = base.reason === 'briefing' && base.briefingExcerpt ? ` : « ${base.briefingExcerpt} »` : '';
  return {
    title:  `Nous avons repéré une base existante (${n} document${n > 1 ? 's' : ''}) : nous allons la corriger`,
    reason: `${BASE_REASONS[base.reason]}${excerpt}.`,
  };
}

/** Sans base existante (audit 0.12.0) : la préparation est refusée, avec ce message (le back : 409 NO_EXISTING_BASE). */
export const NO_BASE_TO_PREPARE = 'Knowdesk ne sait pas encore construire une nouvelle base : la préparation n\'est pas '
  + 'disponible pour un projet sans base existante. Les cartes se traitent normalement.';

// ── Citations ─────────────────────────────────────────────────

/** Citation prête à afficher ; null pour un SourceRef illisible (le back l'a déjà écarté). */
export type Quote =
  | { kind: 'document'; source: SourceRef; realigned: boolean }
  | { kind: 'briefing'; excerpt: string; realigned: boolean };

export function toQuote(q: RawQuote): Quote | null {
  if (q.kind === 'briefing') return { kind: 'briefing', excerpt: q.excerpt, realigned: q.excerptRealigned };
  const source = sourceRef(q.source);
  return source ? { kind: 'document', source, realigned: q.excerptRealigned } : null;
}

export const toQuotes = (quotes: RawQuote[]): Quote[] => quotes.map(toQuote).filter((q): q is Quote => q !== null);

/** Un côté qui ne cite que la fiche de cadrage : il se présente comme « Votre fiche de cadrage ». */
export const isBriefingOnly = (quotes: Quote[]): boolean => quotes.length > 0 && quotes.every(q => q.kind === 'briefing');

/** Une citation lue par vision, non vérifiée. */
const isVision = (q: Quote) => q.kind === 'document' && q.source.visionUnverified;

// ── Natures et réponses ───────────────────────────────────────

/** Ordre d'affichage : les natures qui bloquent la publication d'abord, puis le rang du modèle. */
export const NATURE_ORDER: readonly CardNature[] = ['remplacement_version', 'reprise_version_remplacee', 'contradiction', 'dated_change', 'probable_error', 'incomplete_or_outdated'];

export const NATURES: Readonly<Record<CardNature, { label: string; plural: string; sides: string; blocking: boolean }>> = {
  contradiction:          { label: 'Contradiction',         plural: 'Contradictions',         sides: 'Quel côté est juste ?',                          blocking: true },
  dated_change:           { label: 'Changement daté',       plural: 'Changements datés',      sides: 'Quel côté dit ce qui vaut aujourd\'hui ?',      blocking: true },
  probable_error:         { label: 'Erreur probable',       plural: 'Erreurs probables',      sides: 'Quel côté porte la bonne valeur ?',              blocking: true },
  incomplete_or_outdated: { label: 'Incomplet ou périmé',   plural: 'Incomplets ou périmés',  sides: '',                                               blocking: false },
  // Audit 0.16.0 : sans vraie réponse, une carte de versions bloque la préparation (décision du 2026-11-04).
  remplacement_version:      { label: 'Remplacement de version', plural: 'Remplacements de version', sides: 'Confirmez-vous ce remplacement ?', blocking: true },
  reprise_version_remplacee: { label: 'Reprise d\'une version remplacée', plural: 'Reprises d\'une version remplacée', sides: 'Confirmez-vous cette mise à jour ?', blocking: true },
};

/** Libellé de la nature, avec un repli pour une valeur inconnue. */
export const natureLabel = (n: string): string => (n in NATURES ? NATURES[n as CardNature].label : 'Question');

/** Natures du modèle d'un point écarté (avant conversion en carte). */
const MODEL_NATURES: Readonly<Record<string, string>> = {
  changement_date: 'Changement daté', contradiction: 'Contradiction', erreur_probable: 'Erreur probable',
  incomplet_ou_perime: 'Incomplet ou périmé', note_temporaire: 'Note temporaire',
};
export const modelNatureLabel = (n: string): string => MODEL_NATURES[n] ?? natureLabel(n);

/**
 * Une carte bloque tant qu'elle n'est pas tranchée selon sa nature seule (contradiction,
 * changement daté, erreur probable) : la règle du back, qui refuse de préparer la nouvelle base
 * tant qu'une telle carte reste ouverte (aligné le 2026-10-07, premier essai en production).
 */
export function isBlocking(card: ReadingCard): boolean {
  return NATURES[card.nature].blocking;
}

/** Un côté de la carte ne repose que sur une lecture d'image, à confirmer : une mention, pas une exemption. */
export function readsImageOnly(card: ReadingCard): boolean {
  return card.sides.some(s => {
    const quotes = toQuotes(s.quotes);
    return quotes.length > 0 && quotes.every(isVision);
  });
}

/** Réponses saisies : un texte enregistré « saisi par X le Y ». */
export type TypedAnswer = 'adjust' | 'distinct_cases' | 'complete' | 'other_answer';
export const TYPED_ANSWERS: readonly CardAnswerCode[] = ['adjust', 'distinct_cases', 'complete', 'other_answer'];

/** Toute réponse, hors celles qui se libellent par leur objet : un côté (`accept_side`), une valeur (`retain_value`). */
export type PlainAnswerCode = Exclude<CardAnswerCode, 'accept_side' | 'retain_value'>;

/**
 * Libellé de chaque réponse de fond, et, pour une réponse saisie, ce qu'on demande de saisir.
 * `accept_side` est libellé par côté (« Retenir A : fichiers ») : la consigne de lecture ne fixe
 * pas encore quel côté est l'ancien ou le cité (plan-lecture-globale.md §3.4).
 */
export const ANSWERS: Readonly<Record<PlainAnswerCode, { label: string; field?: string }>> = {
  adjust:             { label: 'Oui, mais la date ou le périmètre est différent', field: 'Date ou périmètre exacts' },
  distinct_cases:     { label: 'Les deux sont vraies, selon le cas', field: 'Dans quel cas chaque côté s\'applique' },
  same_meaning:       { label: 'Ils disent la même chose' },
  different_subjects: { label: 'Ce sont deux sujets différents' },
  example_only:       { label: 'C\'est un exemple, pas une règle' },
  complete:           { label: 'À compléter', field: 'Ce qu\'il faut ajouter ou corriger' },
  remove:             { label: 'À retirer de la base' },
  up_to_date:         { label: 'C\'est à jour' },
  not_a_problem:      { label: 'Ce n\'est pas un problème pour la base' },
  out_of_scope:       { label: 'Ce sujet n\'a pas sa place dans la base' },
  other_answer:       { label: 'Autre réponse', field: 'Votre réponse' },
  later:              { label: 'Plus tard' },
  confirm_replacement:  { label: 'Je confirme' },
  confirm_update:       { label: 'Je confirme' },
  document_stays_valid: { label: 'Non, ce document reste valable tel quel' },
};

/**
 * Audits où le texte de l'expert (« Autre réponse », précision) est un arbitrage qui entre dans la
 * base pour le sujet de la carte (décision du porteur du 2026-11-09, audit 0.16.0 et plus). Les
 * analyses plus anciennes gardent leur fonctionnement.
 */
export const ARBITRAGE_AUDIT_SCHEMAS: readonly string[] = ['0.16.0', '0.17.0', '0.18.0'];

/** Une carte de versions (audit 0.16.0) : une affirmation à confirmer, sans côtés ni analyse de l'IA. */
export const isVersionCard = (card: Pick<ReadingCard, 'nature'>): boolean =>
  card.nature === 'remplacement_version' || card.nature === 'reprise_version_remplacee';

/** La phrase d'une carte de reprise, telle que le porteur l'a écrite. */
export const VERSION_REUSE_SENTENCE =
  'Ce document reprend les valeurs d\'une version remplacée ; ses valeurs seront mises à jour avec celles de la nouvelle.';

/** Les groupes de valeurs d'une carte qui les propose ; vide : la carte comme avant 0.16.0. */
export const valueGroups = (card: ReadingCard): ValueGroup[] =>
  card.answers.includes('retain_value') ? card.valueGroups ?? [] : [];

export const retainValueLabel = (group: Pick<ValueGroup, 'label'>): string => `Retenir ${group.label}`;

/** La recommandation écrite par le code (audit 0.16.0) : le texte du modèle reste sous « Analyse proposée par l'IA ». */
export const isCodeRecommendation = (card: ReadingCard): boolean =>
  card.recommendationOrigin === 'code' && Boolean(card.recommendation);

/**
 * Les passages d'une carte à valeurs qui ne sont dans aucun groupe : rien n'est tu, ils restent
 * montrés, à part.
 */
export function ungroupedQuotes(card: ReadingCard): Quote[] {
  const key = (q: Quote) => (q.kind === 'document' ? `${q.source.documentId}:${q.source.excerpt}` : `briefing:${q.excerpt}`);
  const grouped = new Set(valueGroups(card).flatMap(g => toQuotes(g.quotes).map(key)));
  const seen = new Set<string>();
  return card.sides.flatMap(s => toQuotes(s.quotes)).filter(q => {
    const k = key(q);
    if (grouped.has(k) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Côté manquant d'une carte qui compare deux côtés (contradiction, changement daté, erreur
 * probable) : le back retire un côté dont aucune citation n'a été retrouvée dans les documents.
 * Null pour une carte complète, ou d'une nature qui n'a pas à comparer deux côtés.
 */
export function missingSide(card: ReadingCard): SideLabel | null {
  if (!NATURES[card.nature].blocking || isVersionCard(card) || card.sides.length !== 1) return null;
  return card.sides[0].label === 'A' ? 'B' : 'A';
}

/** Réponses qui comparent deux côtés : sans objet quand l'un d'eux manque. */
const TWO_SIDED: ReadonlySet<CardAnswerCode> = new Set(['distinct_cases', 'same_meaning', 'different_subjects']);

/** Question posée sur une carte qui compare deux côtés, ou sur son seul côté retrouvé. */
export function sidesQuestion(card: ReadingCard): string {
  const check = codeCheck(card);
  if (valueGroups(card).length > 0) return 'Quelle valeur est juste ?';
  if (check) return CHECKS[check.kind].question;
  return missingSide(card) ? 'Ce passage est-il juste ?' : NATURES[card.nature].sides;
}

/** Réponses de fond de la carte, hors côtés, « Autre réponse », « Plus tard » et menu secondaire. */
export function substantiveAnswers(card: ReadingCard): PlainAnswerCode[] {
  // `follow_recommendation` se propose à part (`recommendation`) : ignorée si un back la rendait parmi les réponses.
  const secondary = new Set<string>(['follow_recommendation', 'accept_side', 'retain_value', 'other_answer', 'later', 'out_of_scope']);
  const oneSided = missingSide(card) !== null;
  return cardAnswers(card).filter((a): a is PlainAnswerCode => !secondary.has(a) && !(oneSided && TWO_SIDED.has(a)));
}

/** Noms de fichier des documents d'un côté, sans doublon ; « votre fiche de cadrage » pour une citation de la fiche. */
export function sideDocuments(quotes: Quote[], name: (documentId: string) => string): string[] {
  const names = quotes.map(q => (q.kind === 'document' ? name(q.source.documentId) : 'votre fiche de cadrage'));
  return [...new Set(names)];
}

/** Libellé de repérage d'une carte : son sujet (rédigé par l'IA), sinon « Carte N ». */
export const cardTitle = (card: ReadingCard, position: number): string => card.analysis.subject.trim() || `Carte ${position}`;

// ── Cartes du code (audit 0.11.0) ─────────────────────────────

/**
 * Les contrôles du code qui lèvent une carte (plan v6, B2 et C). Une telle carte n'a ni « Analyse
 * proposée par l'IA » ni recommandation : un texte neutre, tiré de ce que le code a comparé.
 */
export type CheckKind = 'value_gap' | 'outdated_content' | 'period_gap' | 'date_without_year';

/** Une période telle que le document l'écrit, lue par le code par rapport à la date de lecture. */
export interface Period { start: string | null; end: string | null; status: 'past' | 'current' | 'future' | 'unknown' }

/**
 * Ce que mesure une valeur (audit 0.14.0, `unit.measure`) : un montant en euros, une durée en mois
 * ou en jours, un pourcentage. Absente (audits antérieurs) : un montant. Une mesure que l'écran ne
 * connaît pas est lue `unknown` : la valeur se montre nue, jamais avec un « € » faux.
 */
export type GapMeasure = 'amount' | 'months' | 'days' | 'percent' | 'unknown';

export interface GapValue {
  side:  SideLabel;
  /** Décimal écrit avec un point (« 45.80 », « 36 », « 5.5 »). */
  value: string;
  unit:  { measure: GapMeasure; currency: string | null; per: 'month' | 'year' | 'once' | null; tax: 'ht' | 'ttc' | null };
}

const MEASURES: ReadonlySet<string> = new Set(['amount', 'months', 'days', 'percent']);

function readMeasure(v: unknown): GapMeasure {
  if (v === undefined || v === null) return 'amount';
  return typeof v === 'string' && MEASURES.has(v) ? v as GapMeasure : 'unknown';
}

export type CodeCheck =
  | { kind: 'value_gap'; period: Period | null; values: GapValue[] }
  | { kind: 'outdated_content'; period: Period }
  | { kind: 'period_gap'; gapStart: string; gapEnd: string }
  | { kind: 'date_without_year'; written: string };

/**
 * Libellé, question et réponses de chaque contrôle : les réponses sont celles que le back autorise
 * (`answersOfCheck`, recopiées de `CHECK_ANSWERS` du pipeline), dans l'ordre d'affichage.
 */
export const CHECKS: Readonly<Record<CheckKind, { label: string; plural: string; question: string; answers: readonly CardAnswerCode[] }>> = {
  value_gap:         { label: 'Écart entre documents', plural: 'Écarts entre documents', question: 'Quelle valeur est juste ?',
    answers: ['accept_side', 'not_a_problem', 'other_answer', 'later'] },
  outdated_content:  { label: 'Contenu périmé', plural: 'Contenus périmés', question: 'Ce contenu est périmé : le retirer de la base ?',
    answers: ['remove', 'up_to_date', 'other_answer', 'later'] },
  period_gap:        { label: 'Période sans règle', plural: 'Périodes sans règle', question: 'Quelle règle s\'applique pendant cette période ?',
    answers: ['complete', 'not_a_problem', 'other_answer', 'later'] },
  date_without_year: { label: 'Date sans année', plural: 'Dates sans année', question: 'Quelle est la date complète ?',
    answers: ['other_answer', 'not_a_problem', 'later'] },
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const dateOrNull = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const STATUSES: ReadonlySet<string> = new Set(['past', 'current', 'future', 'unknown']);

function readPeriod(v: unknown): Period | null {
  if (!isRecord(v)) return null;
  const status = typeof v.status === 'string' && STATUSES.has(v.status) ? v.status as Period['status'] : 'unknown';
  return { start: dateOrNull(v.start), end: dateOrNull(v.end), status };
}

function readGapValue(v: unknown): GapValue | null {
  if (!isRecord(v) || (v.side !== 'A' && v.side !== 'B') || typeof v.value !== 'string' || !/^-?\d+(\.\d+)?$/.test(v.value)) return null;
  const u = isRecord(v.unit) ? v.unit : {};
  const measure = readMeasure(u.measure);
  return {
    side:  v.side,
    value: v.value,
    unit:  {
      measure,
      currency: measure !== 'amount' ? null : typeof u.currency === 'string' ? u.currency : 'EUR',
      per:      u.per === 'month' || u.per === 'year' || u.per === 'once' ? u.per : null,
      tax:      u.tax === 'ht' || u.tax === 'ttc' ? u.tax : null,
    },
  };
}

/** Le contrôle du code d'une carte, lu défensivement ; null pour une carte du modèle ou un contrôle illisible. */
export function codeCheck(card: Pick<ReadingCard, 'check'>): CodeCheck | null {
  const c = card.check;
  if (!isRecord(c)) return null;
  switch (c.kind) {
    case 'value_gap': {
      const values = Array.isArray(c.values) ? c.values.map(readGapValue).filter((x): x is GapValue => x !== null) : [];
      return values.length === 2 ? { kind: 'value_gap', period: readPeriod(c.period), values } : null;
    }
    case 'outdated_content': {
      const period = readPeriod(c.period);
      return period ? { kind: 'outdated_content', period } : null;
    }
    case 'period_gap': {
      const gapStart = dateOrNull(c.gap_start);
      const gapEnd = dateOrNull(c.gap_end);
      return gapStart && gapEnd ? { kind: 'period_gap', gapStart, gapEnd } : null;
    }
    case 'date_without_year':
      return typeof c.written === 'string' && c.written.trim() ? { kind: 'date_without_year', written: c.written.trim() } : null;
    default:
      return null;
  }
}

/** Une carte levée par le code : jamais d'« Analyse proposée par l'IA », jamais de recommandation. */
export const isCodeCard = (card: Pick<ReadingCard, 'origin' | 'check'>): boolean => card.origin === 'code' || codeCheck(card) !== null;

/** « 2026-09-29 » → « 29/09/2026 », sans passer par un fuseau horaire. */
export function formatDay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

const PER: Readonly<Record<string, string>> = { month: ' par mois', year: ' par an', once: ' en une fois' };

/** « 5.5 » → « 5,5 » : la virgule, sans zéro ajouté. */
const decimal = (value: string): string => value.replace('.', ',');

/** Singulier pour une valeur égale à 1 (« 1 mois », « 1 jour »), pluriel sinon. */
const isOne = (value: string): boolean => Number(value) === 1;

/**
 * Une valeur d'écart en clair, selon ce qu'elle mesure : « 45,80 € TTC par mois », « 36 mois »,
 * « 14 jours », « 5,5 % ». Une durée ou un pourcentage ne porte jamais « € » ; une mesure inconnue
 * se montre nue.
 */
export function formatGapValue(v: GapValue): string {
  switch (v.unit.measure) {
    case 'months':
      return `${decimal(v.value)} mois`;
    case 'days':
      return `${decimal(v.value)} ${isOne(v.value) ? 'jour' : 'jours'}`;
    case 'percent':
      return `${decimal(v.value)} %`;
    case 'unknown':
      return decimal(v.value);
    case 'amount': {
      const [int, dec] = v.value.split('.');
      const amount = dec ? `${int},${dec.padEnd(2, '0')}` : int;
      const currency = v.unit.currency === 'EUR' || v.unit.currency === null ? '€' : v.unit.currency;
      return `${amount} ${currency}${v.unit.tax ? ` ${v.unit.tax.toUpperCase()}` : ''}${v.unit.per ? PER[v.unit.per] : ''}`;
    }
  }
}

/** Une période en clair : « du 01/01/2027 », « jusqu'au 14/09/2026 », « le 14/09/2026 »… */
export function formatPeriod(p: Period | null): string {
  if (!p || (!p.start && !p.end)) return 'aucune période écrite dans les documents';
  if (p.start && p.end) return p.start === p.end ? `le ${formatDay(p.start)}` : `du ${formatDay(p.start)} au ${formatDay(p.end)}`;
  return p.start ? `à compter du ${formatDay(p.start)}` : `jusqu'au ${formatDay(p.end!)}`;
}

/**
 * Ce que le code a relevé, en phrases neutres, à la place de l'analyse de l'IA : les deux valeurs
 * et leur période ; la fin de la période d'un contenu périmé ; les dates du trou ; la date telle
 * qu'écrite.
 */
export function checkFacts(check: CodeCheck): string[] {
  switch (check.kind) {
    case 'value_gap':
      return [
        ...check.values.map(v => `Côté ${v.side} : ${formatGapValue(v)}.`),
        `Période : ${formatPeriod(check.period)}.`,
      ];
    case 'outdated_content':
      return [check.period.end
        ? `La période écrite s'est terminée le ${formatDay(check.period.end)}.`
        : `Période écrite : ${formatPeriod(check.period)}.`];
    case 'period_gap':
      return [`Aucune règle du ${formatDay(check.gapStart)} au ${formatDay(check.gapEnd)}.`];
    case 'date_without_year':
      return [`Date écrite : « ${check.written} », sans année. Aucune année n'est supposée.`];
  }
}

/** Libellé de la carte : celui de son contrôle, sinon celui de sa nature. */
export function cardLabel(card: ReadingCard): string {
  const check = codeCheck(card);
  return check ? CHECKS[check.kind].label : NATURES[card.nature].label;
}

/** Réponses de la carte : pour une carte du code, celles de son contrôle seulement. */
export function cardAnswers(card: ReadingCard): CardAnswerCode[] {
  const check = codeCheck(card);
  if (check) return card.answers.filter(a => a === 'retain_value' || CHECKS[check.kind].answers.includes(a));
  return isCodeCard(card) ? card.answers.filter(a => a !== 'out_of_scope') : card.answers;
}

/** Libellés propres à un contrôle, à la place de ceux de la nature (« Le retirer de la base »). */
const CHECK_ANSWER_LABELS: Readonly<Partial<Record<CheckKind, Partial<Record<CardAnswerCode, { label: string; field?: string }>>>>> = {
  outdated_content:  {
    remove:     { label: 'Le retirer de la base' },
    up_to_date: { label: 'Le garder, il est à jour' },
  },
  period_gap:        { complete: { label: 'Indiquer la règle de cette période', field: 'La règle qui s\'applique pendant cette période' } },
  date_without_year: { other_answer: { label: 'Indiquer la date complète', field: 'La date complète, avec son année' } },
};

/** Libellé d'une réponse sur cette carte, et ce qu'on demande de saisir. */
export function answerLabel(card: ReadingCard | undefined, a: PlainAnswerCode): { label: string; field?: string } {
  const check = card ? codeCheck(card) : null;
  return (check && CHECK_ANSWER_LABELS[check.kind]?.[a]) || ANSWERS[a];
}

/** La valeur d'un côté d'un écart entre documents, pour « Retenir A : 45,80 € par mois ». */
export function sideValue(card: ReadingCard, side: SideLabel): string | null {
  const check = codeCheck(card);
  if (check?.kind !== 'value_gap') return null;
  const v = check.values.find(x => x.side === side);
  return v ? formatGapValue(v) : null;
}

/** Titre d'un côté : « Côté A », ou, pour une période sans règle, la règle qui finit et celle qui commence. */
export function sideTitle(card: ReadingCard, side: SideLabel): string {
  if (codeCheck(card)?.kind === 'period_gap') return side === 'A' ? 'La règle qui finit' : 'La règle qui commence';
  return `Côté ${side}`;
}

// ── Réponses (decision-0.8.0) ─────────────────────────────────

export type CardAction =
  | { type: 'follow_recommendation'; precisions: string | null }
  | { type: 'accept_side'; side: SideLabel }
  | { type: 'retain_value'; group: string }
  | { type: TypedAnswer; text: string }
  | { type: Exclude<PlainAnswerCode, TypedAnswer> };

export type CardStatus = 'open' | 'answered' | 'later';

export function cardStatus(current: Decision | undefined): CardStatus {
  if (!current) return 'open';
  return current.action.type === 'later' ? 'later' : 'answered';
}

export const CARD_STATUS_LABEL: Record<CardStatus, string> = { open: 'À traiter', answered: 'Répondue', later: 'Plus tard' };

/** Cartes dans l'ordre d'affichage : par nature (NATURE_ORDER), puis rang du modèle. */
export function orderedCards(cards: ReadingCard[]): ReadingCard[] {
  return [...cards].sort((a, b) => NATURE_ORDER.indexOf(a.nature) - NATURE_ORDER.indexOf(b.nature) || a.rank - b.rank);
}

/** Cartes regroupées par nature, dans l'ordre d'affichage ; une nature sans carte est omise. */
export function groupByNature(cards: ReadingCard[]): Array<{ nature: CardNature; cards: ReadingCard[] }> {
  const ordered = orderedCards(cards);
  return NATURE_ORDER
    .map(nature => ({ nature, cards: ordered.filter(c => c.nature === nature) }))
    .filter(g => g.cards.length > 0);
}

/** Progression : cartes répondues (« Plus tard » à part) sur le nombre de cartes. */
export function cardProgress(cards: ReadingCard[], current: ReadonlyMap<string, Decision>) {
  const statuses = cards.map(c => cardStatus(current.get(c.id)));
  return {
    answered: statuses.filter(s => s === 'answered').length,
    later:    statuses.filter(s => s === 'later').length,
    total:    cards.length,
  };
}

/**
 * Étape « Questions » (US 3.1) : « N réponses sur M ». M ne compte que les questions qui attendent
 * une réponse de l'utilisateur (`reading.cards`) ; les questions réglées par KnowDesk (cartes
 * rangées sous une carte de versions) n'y entrent jamais. « Plus tard » n'est pas une réponse.
 */
export function answersLabel(answered: number, total: number): string {
  return `${answered} ${answered > 1 ? 'réponses' : 'réponse'} sur ${total}`;
}

/** Une question réglée par KnowDesk : une carte rangée, et la carte de versions qui la règle. */
export interface SettledQuestion { ranged: RangedCard; byCardId: string }

/**
 * Les questions réglées par KnowDesk, sans statut nouveau : les cartes ligne par ligne rangées sous
 * une carte de versions (« plus posées », `rangedCards`), une seule fois chacune, dans l'ordre des cartes.
 */
export function settledQuestions(cards: ReadingCard[]): SettledQuestion[] {
  const seen = new Set<string>();
  const out: SettledQuestion[] = [];
  for (const card of orderedCards(cards)) {
    const ranged = [...(card.replacement?.rangedCards ?? []), ...(card.versionReuse?.rangedCards ?? [])];
    for (const r of ranged) {
      if (seen.has(r.cardId)) continue;
      seen.add(r.cardId);
      out.push({ ranged: r, byCardId: card.id });
    }
  }
  return out;
}

/**
 * Résumé de la vue d'ensemble : cartes par nature, dans l'ordre d'affichage ; celles qui bloquent
 * la publication (isBlocking), dont celles encore à traiter (« Plus tard » compris).
 */
export function clarifySummary(cards: ReadingCard[], current: ReadonlyMap<string, Decision>) {
  const blocking = cards.filter(isBlocking);
  return {
    total:          cards.length,
    byNature:       groupByNature(cards).map(g => ({ nature: g.nature, count: g.cards.length })),
    blocking:       blocking.length,
    blockingOpen:   blocking.filter(c => cardStatus(current.get(c.id)) !== 'answered').length,
  };
}

/** Le résumé en clair : « 10 questions : 2 contradictions, 1 erreur probable et 7 incomplets ou périmés. » */
export function describeSummary(s: ReturnType<typeof clarifySummary>, withStatus: boolean): string[] {
  if (s.total === 0) return [];
  const parts = s.byNature.map(({ nature, count }) =>
    `${count} ${(count > 1 ? NATURES[nature].plural : NATURES[nature].label).toLowerCase()}`);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} et ${parts[parts.length - 1]}` : parts[0];
  const lines = [`${s.total} ${s.total > 1 ? 'questions' : 'question'} : ${list}.`];

  if (s.blocking === 0) lines.push('Aucune ne bloque la publication.');
  else if (withStatus && s.blockingOpen === 0) {
    lines.push(s.blocking > 1
      ? `Les ${s.blocking} questions qui bloquaient la publication ont toutes une réponse.`
      : 'La question qui bloquait la publication a une réponse.');
  } else {
    const head = s.blocking > 1
      ? `${s.blocking} bloquent la publication tant qu'elles n'ont pas de réponse`
      : '1 bloque la publication tant qu\'elle n\'a pas de réponse';
    lines.push(withStatus ? `${head}, dont ${s.blockingOpen} encore à traiter.` : `${head}.`);
  }
  return lines;
}

/** Première carte à traiter (« Plus tard » compris) dans l'ordre d'affichage, sinon la première. */
export function firstOpenCard(ordered: ReadingCard[], current: ReadonlyMap<string, Decision>): number {
  const i = ordered.findIndex(c => cardStatus(current.get(c.id)) !== 'answered');
  return i === -1 ? 0 : i;
}

export const FOLLOW_RECOMMENDATION_LABEL = 'Je suis la recommandation de l\'IA';
/** Audit 0.16.0 : la recommandation écrite par le code n'est pas celle de l'IA. */
export const FOLLOW_CODE_RECOMMENDATION_LABEL = 'Je suis la recommandation';
export const followLabel = (card: ReadingCard): string =>
  isCodeRecommendation(card) ? FOLLOW_CODE_RECOMMENDATION_LABEL : FOLLOW_RECOMMENDATION_LABEL;

/**
 * « Je suis la recommandation de l'IA » ne peut rien écrire quand le côté qu'elle retient n'a
 * aucune citation vérifiée dans vos documents (plan-corrections-v4, point 5) : le bouton est
 * désactivé, avec sa raison. Le pipeline laisse d'ailleurs une telle carte en attente.
 */
export function followBlocked(card: ReadingCard): boolean {
  const effect = card.recommendation?.effect ?? null;
  if (effect?.type !== 'accept_side') return false;
  const side = card.sides.find(s => s.label === effect.side);
  return !side || !toQuotes(side.quotes).some(q => q.kind === 'document');
}

export const FOLLOW_BLOCKED_REASON =
  'Le passage que retient cette recommandation n\'a pas pu être retrouvé dans vos documents : répondez vous-même ci-dessous.';

/**
 * Un passage cité par l'IA n'a pas pu être retrouvé (citation non vérifiée), alors que la
 * recommandation reste possible : elle retient un côté vérifié, ou n'en retient aucun. Un bandeau
 * le signale à côté du bouton.
 */
export const followWarned = (card: ReadingCard): boolean =>
  Boolean(card.recommendation) && card.unverifiedQuotes.length > 0 && !followBlocked(card);

export const FOLLOW_WARNING =
  'Un passage cité par l\'IA n\'a pas pu être retrouvé dans vos documents : la recommandation ne s\'appuie que sur les passages affichés.';

/**
 * Ce que « Je suis la recommandation de l'IA » fera dans la base, en clair, selon l'effet que le
 * pipeline a lu dans la recommandation.
 */
export function recommendationOutcome(card: ReadingCard, name: (documentId: string) => string): string {
  const effect = card.recommendation?.effect ?? null;
  if (effect?.type === 'accept_side') {
    const side = card.sides.find(s => s.label === effect.side);
    const docs = side ? sideDocuments(toQuotes(side.quotes), name) : [];
    const where = docs.length > 0 ? ` (${docs.join(', ')})` : '';
    return card.nature === 'dated_change'
      ? `Le changement daté sera retenu : la base suivra le côté ${effect.side}${where}.`
      : `Le côté ${effect.side}${where} sera retenu dans la base.`;
  }
  if (effect?.type === 'complete') return 'Le passage sera complété dans la base, en suivant la recommandation.';
  if ((card.absentReferences ?? []).length > 0) {
    return 'La base restera telle quelle, avec son avertissement : la source renvoie à un contenu absent de vos documents. Une précision de votre part s\'appliquera seule.';
  }
  return 'Consigne seule : rien n\'est ajouté ni décidé dans la base par cette réponse ; la recommandation sert de consigne.';
}

const FOLLOWED_EFFECT: Record<string, string> = {
  dated_change: 'changement daté retenu', complete: 'passage à compléter', none: 'consigne seule',
};

/** La réponse en clair. Un texte saisi est cité entre guillemets ; l'auteur et la date s'affichent à côté. */
export function describeCardAnswer(action: Decision['action'], card: ReadingCard | undefined, name: (documentId: string) => string): string {
  const a = action as { type: string; side?: SideLabel; group?: string; text?: string; precisions?: string | null; effect?: RecommendedEffect | null };
  const groupLabel = (group: string | undefined) => card?.valueGroups?.find(g => g.id === group)?.label ?? null;
  if (a.type === 'retain_value') {
    const value = groupLabel(a.group);
    return value ? `${value} retenu` : 'Valeur retenue';
  }
  if (a.type === 'follow_recommendation') {
    const effect = a.effect ?? null;
    if (effect?.type === 'retain_value') {
      const value = groupLabel(effect.group);
      return `Recommandation suivie (${value ? `${value} retenu` : 'valeur retenue'})${a.precisions ? ` — précision : « ${a.precisions} »` : ''}`;
    }
    const what = effect === null ? FOLLOWED_EFFECT.none
      : effect.type === 'complete' ? FOLLOWED_EFFECT.complete
      : card?.nature === 'dated_change' ? FOLLOWED_EFFECT.dated_change
      : `côté ${effect.side} retenu`;
    return `Recommandation de l'IA suivie (${what})${a.precisions ? ` — précision : « ${a.precisions} »` : ''}`;
  }
  if (a.type === 'accept_side' && a.side) {
    const side = card?.sides.find(s => s.label === a.side);
    const quotes = side ? toQuotes(side.quotes) : [];
    if (isBriefingOnly(quotes)) return 'Votre fiche de cadrage retenue';
    const docs = sideDocuments(quotes, name);
    const label = card && missingSide(card) ? 'Passage jugé juste' : `Côté ${a.side} retenu`;
    return `${label}${docs.length > 0 ? ` : ${docs.join(', ')}` : ''}`;
  }
  const known = a.type in ANSWERS ? answerLabel(card, a.type as keyof typeof ANSWERS) : null;
  if (!known) return 'Réponse';
  return a.text ? `${known.label} : « ${a.text} »` : known.label;
}

// ── Détails de l'analyse ──────────────────────────────────────

/**
 * `no_verified_quote` : aucune citation retrouvée, ou, depuis le plan v6 (B1), un des deux côtés
 * d'une contradiction, d'un changement daté ou d'une erreur probable sans citation retrouvée.
 */
const REJECTION_REASONS: Readonly<Record<string, string>> = {
  no_verified_quote: 'Un des passages cités est introuvable dans vos documents',
  briefing_only:     'Ne cite que la fiche de cadrage',
  measure_ended:     'Mesure terminée : elle n\'entre pas dans la base',
  // Audit 0.13.0 (lot Elyra v2.1) : un écart de valeurs relevé par le code dont l'objet n'est pas
  // nommé (aucune carte n'est posée), et une carte dont les deux côtés donnent la même valeur.
  unnamed_object:    'Objet non nommé : ni produit, ni libellé, ni zone',
  same_value:        'Même valeur des deux côtés',
  // Audit 0.16.0 : un point réglé par une carte de versions, sans sujet quand sa carte est introuvable.
  ranged_under_version: 'Réglé par une carte de version',
  version_pair_missing: 'La version remplacée n\'a pas de carte de remplacement',
  // Audit 0.18.0 (lot « contrat d'analyse commun ») : une information d'une seule source, claire,
  // que rien ne contredit, ne devient pas une question ; elle reste une source des articles.
  single_source:     'Information donnée par une seule source, claire : rien à demander',
};
export const rejectionReasonLabel = (r: string) => REJECTION_REASONS[r] ?? 'Autre raison';

/**
 * La raison d'un point écarté, avec sa date pour une mesure terminée (audit 0.11.0) : « Mesure
 * terminée le 29/09/2026 : elle n'entre pas dans la base ».
 */
export function rejectedPointLabel(r: Pick<RejectedPoint, 'reason' | 'endedOn' | 'versionCardId'>, cards: readonly ReadingCard[] = []): string {
  if (r.reason === 'ranged_under_version') {
    const subject = cards.find(c => c.id === r.versionCardId)?.analysis.subject.trim();
    if (subject) return `Réglé par la carte de version « ${subject} »`;
  }
  if (r.reason === 'measure_ended' && r.endedOn) return `Mesure terminée le ${formatDay(r.endedOn)} : elle n'entre pas dans la base`;
  return rejectionReasonLabel(r.reason);
}

/**
 * `other` : une raison que le back ne connaît pas encore ; il la compte et la journalise
 * plutôt que de l'écarter.
 */
const UNVERIFIED_REASONS: Readonly<Record<string, string>> = {
  not_found:              'introuvable dans le corpus',
  wrong_document:         'trouvée dans un autre document que celui nommé',
  punctuation_only:       'ne se retrouve dans la source qu\'en ignorant la ponctuation',
  found_in_briefing:      'trouvée seulement dans la fiche de cadrage',
  image_description_only: 'reprend seulement la description d\'une image, pas son texte',
  other:                  'autre raison',
};
export const unverifiedReasonLabel = (r: string) => UNVERIFIED_REASONS[r] ?? UNVERIFIED_REASONS.other;

/** Les décomptes par raison, « autre raison » en dernier. */
export const unverifiedCounts = (counts: Reading['unverifiedQuotes']): Array<[string, number]> =>
  Object.entries(counts)
    .flatMap(([reason, n]): Array<[string, number]> => (n === undefined ? [] : [[reason, n]]))
    .sort(([a], [b]) => Number(a === 'other') - Number(b === 'other'));

/**
 * Fichiers que l'analyse n'a pas lus (inventaire en échec) : un document
 * illisible, ou ce qu'une archive d'export Notion contient sans être lu. Le
 * pipeline les liste avec leur raison (`code: détail`), pour que rien ne soit
 * écarté en silence.
 */
const UNREAD_REASONS: Readonly<Record<string, string>> = {
  unsafe_archive:     'archive refusée : chemin qui en sort, lien symbolique ou taille excessive',
  unreadable_archive: 'archive illisible ou chiffrée',
  nested_archive:     'archive contenue dans une archive, non lue',
  unsupported_file:   'format non lu',
  unreferenced_image: 'image citée par aucun document',
};

/**
 * Un doublon (même empreinte qu'un fichier lu, lot Elyra v2) : le pipeline écrit
 * `duplicate_file: même contenu que <chemin>` ; le fichier gardé est nommé.
 */
const DUPLICATE = 'duplicate_file';

export function unreadReasonLabel(error: string | null): string {
  const [code, ...rest] = (error ?? '').split(':');
  if (code.trim() === DUPLICATE) {
    const detail = rest.join(':').trim();
    return detail ? `doublon, pas analysé : ${detail}` : 'doublon d\'un autre fichier, pas analysé';
  }
  return UNREAD_REASONS[code.trim()] ?? 'document illisible';
}

/** Les fichiers non lus, dans l'ordre de l'inventaire. */
export const unreadFiles = (audit: Audit): Array<{ path: string; reason: string }> =>
  audit.inventory
    .filter(i => i.status === 'failed')
    .map(i => ({ path: i.path, reason: unreadReasonLabel(i.error) }));

/** Ce que la lecture ne produit pas encore, en clair : rien n'en est montré dans la vue d'ensemble. */
const UNAVAILABLE: Readonly<Record<string, string>> = {
  temporary_notes: 'Les situations temporaires (maintenance, offre limitée dans le temps) : '
    + 'si aucune n\'est signalée, cela ne veut pas dire qu\'il n\'y en a pas.',
  corpus_split:    'Les ensembles de documents trop volumineux pour être lus en une seule fois : '
    + 'ils ne sont pas encore découpés en plusieurs lectures.',
};
export const unavailableLabel = (d: string) => UNAVAILABLE[d] ?? d;

/**
 * Les détections de l'audit 0.11.0 que l'extraction n'a pas pu faire pour cette analyse (appel en
 * échec) : dites dans la vue d'ensemble, en clair, jamais tues ni rangées avec ce que l'analyse ne
 * repère « pas encore ».
 */
const FAILED_DETECTIONS: Readonly<Record<string, string>> = {
  value_gaps: 'Les écarts de valeurs entre documents (montants, tarifs) n\'ont pas pu être recherchés pour cette analyse.',
  dates:      'Les dates (contenus périmés, périodes sans règle, dates sans année) n\'ont pas pu être vérifiées pour cette analyse.',
};
/**
 * Audit 0.15.0 : des images non lues, dites dans la vue d'ensemble comme les détections en échec ;
 * sans leur détail (back plus ancien), une phrase générale, jamais rien.
 */
const UNREAD_IMAGES_FALLBACK = 'Des images n\'ont pas pu être lues : les informations qu\'elles contiennent ne sont pas analysées.';

export const failedDetections = (reading: Pick<Reading, 'unavailableDetections' | 'unreadImages'>): string[] =>
  reading.unavailableDetections.flatMap(d => {
    if (d === 'images') return [reading.unreadImages ? unreadImagesText(reading.unreadImages) : UNREAD_IMAGES_FALLBACK];
    return d in FAILED_DETECTIONS ? [FAILED_DETECTIONS[d]] : [];
  });
export const notYetDetections = (reading: Pick<Reading, 'unavailableDetections'>): string[] =>
  reading.unavailableDetections.filter(d => d !== 'images' && !(d in FAILED_DETECTIONS));

// ── Documents analysés (inventaire de l'audit) ───────────────

/** Le type d'un document, en clair ; un format inconnu de la liste, par l'extension du fichier. */
const DOCUMENT_TYPES: Readonly<Record<string, string>> = {
  pdf: 'PDF', docx: 'Word', pptx: 'PowerPoint', xlsx: 'Excel', md: 'Markdown', eml: 'Courriel', zip: 'Archive',
};
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'svg']);

export function documentType(format: string, path: string): string {
  if (format in DOCUMENT_TYPES) return DOCUMENT_TYPES[format];
  const ext = (path.split('.').pop() ?? '').toLowerCase();
  if (IMAGE_EXTENSIONS.has(ext)) return 'Image';
  if (ext in DOCUMENT_TYPES) return DOCUMENT_TYPES[ext];
  return ext && ext !== path.toLowerCase() ? ext.toUpperCase() : 'Autre';
}

/**
 * Le statut d'un document de l'inventaire : lu (avec le nombre de cartes qui le citent, 0 compris) ;
 * écarté comme doublon d'un autre fichier (son chemin, quand le pipeline l'écrit) ; non lu, avec sa
 * raison.
 */
export type AnalyzedDocumentStatus =
  | { kind: 'read'; cards: number }
  | { kind: 'duplicate'; of: string | null }
  | { kind: 'unread'; reason: string };

export interface AnalyzedDocument {
  documentId:   string;
  path:         string;
  type:         string;
  status:       AnalyzedDocumentStatus;
  /** Audit 0.15.0 : les images de ce document que l'analyse n'a pas lues ; 0 sinon. */
  unreadImages: number;
}

/** Les documents qu'une carte cite : ceux qu'elle nomme, et ceux de ses citations vérifiées. */
export function cardDocuments(card: ReadingCard): Set<string> {
  const ids = new Set(card.documentIds);
  for (const s of card.sides) {
    for (const q of toQuotes(s.quotes)) if (q.kind === 'document') ids.add(q.source.documentId);
  }
  return ids;
}

/** `duplicate_file: même contenu que <chemin>` : le chemin du fichier gardé. */
function duplicateOf(error: string | null): string | null {
  const detail = (error ?? '').split(':').slice(1).join(':').trim();
  const kept = detail.replace(/^même contenu que\s*/i, '').trim();
  return kept || null;
}

/**
 * Tout l'inventaire de l'audit, dans son ordre : ce qui a été lu, écarté ou non lu, et, pour un
 * document lu, le nombre de cartes qui le citent. Un document lu cité par aucune carte reste listé
 * (« 0 carte ») : lu ne veut pas dire sans question manquée, mais l'experte voit qu'il a été lu.
 */
export function analyzedDocuments(audit: Audit, reading: Pick<Reading, 'cards' | 'unreadImages'>): AnalyzedDocument[] {
  const cited = new Map<string, number>();
  for (const c of reading.cards) for (const id of cardDocuments(c)) cited.set(id, (cited.get(id) ?? 0) + 1);
  const images = new Map((reading.unreadImages?.documents ?? []).map(d => [d.documentId, d.count]));
  return audit.inventory.map(i => {
    const code = (i.error ?? '').split(':')[0].trim();
    const status: AnalyzedDocumentStatus = i.status === 'parsed'
      ? { kind: 'read', cards: cited.get(i.documentId) ?? 0 }
      : i.status === 'failed' && code === DUPLICATE
        ? { kind: 'duplicate', of: duplicateOf(i.error) }
        : { kind: 'unread', reason: i.status === 'failed' ? unreadReasonLabel(i.error) : 'lecture non terminée' };
    return { documentId: i.documentId, path: i.path, type: documentType(i.format, i.path), status, unreadImages: images.get(i.documentId) ?? 0 };
  });
}

/** « 34 lus, 5 doublons écartés, 1 non lu » : le résumé du volet, sans les catégories vides. */
export function analyzedDocumentsSummary(docs: AnalyzedDocument[]): string {
  const count = (k: AnalyzedDocumentStatus['kind']) => docs.filter(d => d.status.kind === k).length;
  const read = count('read');
  const dup = count('duplicate');
  const unread = count('unread');
  return [
    read > 0 ? `${read} ${read > 1 ? 'lus' : 'lu'}` : '',
    dup > 0 ? `${dup} ${dup > 1 ? 'doublons écartés' : 'doublon écarté'}` : '',
    unread > 0 ? `${unread} ${unread > 1 ? 'non lus' : 'non lu'}` : '',
  ].filter(Boolean).join(', ');
}

/** Le nombre de cartes qui citent un document lu, 0 compris. */
export const citedByText = (n: number): string =>
  n === 0 ? 'cité par aucune carte' : `cité par ${n} ${n > 1 ? 'cartes' : 'carte'}`;

// ── Cartes de versions et préparation (audit 0.16.0) ─────────

/**
 * Les cartes de versions sans vraie réponse (aucune réponse, ou « Plus tard ») : elles bloquent la
 * préparation de la base, et le message les nomme (décision du porteur du 2026-11-04).
 */
export function versionCardsWaiting(cards: ReadingCard[], current: ReadonlyMap<string, Decision>): ReadingCard[] {
  return orderedCards(cards).filter(c => isVersionCard(c) && cardStatus(current.get(c.id)) !== 'answered');
}

export const versionCardWaitingMessage = (card: ReadingCard): string =>
  `La question « ${card.analysis.subject.trim()} » attend votre réponse.`;
