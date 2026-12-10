/**
 * Relecture des articles (lot 5a « Relecture », US 5.1 à 5.5 ; construction 0.4.0), côté front.
 *
 * Le back rend la relecture entière (`GET …/plans/:planId/review`) et la rend de nouveau après
 * chaque écriture ; l'écran ne calcule rien de ce que le back décide (statut d'un article,
 * compteurs, usage proposé, phrases encore à vérifier). Ici : le contrat lu et les libellés.
 * Le texte d'un article est du HTML nettoyé par le back : chaque phrase à vérifier y est entourée
 * de `<mark data-phrase-id>`, la partie réservée aux conseillers est un seul
 * `<div data-type="conseillers">` en fin d'article.
 */

/** La construction qui a une relecture ; les rédactions plus anciennes gardent l'affichage d'avant. */
import type { PublicationSignals } from './publication';

export const REVIEW_BUILD_SCHEMA = '0.4.0';

/** Intervalle de relecture tant qu'un article ajouté se rédige (comme la planche du plan). */
export const REVIEW_POLL_MS = 2000;

export type ReviewStatus = 'en_redaction' | 'a_verifier' | 'a_rediger' | 'a_relire' | 'relu';
export type ArticleUsage = 'clients_conseillers' | 'conseillers';
export type PhraseStatus = 'a_verifier' | 'validee' | 'corrigee';

export interface ReviewSource {
  documentId: string;
  filename:   string;
  title:      string | null;
  /** « page 2 », « diapositive 3 », ou l'emplacement dans une base existante. */
  location:   string | null;
  page:       number | null;
  quote:      string;
}

export interface ReviewPhrase {
  id:            string;
  text:          string;
  correctedText: string | null;
  /** Le motif en clair, écrit par le back (« Cette phrase réunit deux passages de vos documents. »). */
  motive:        string;
  reason:        string;
  status:        PhraseStatus;
  cardId:        string | null;
  sources:       ReviewSource[];
}

export interface ReviewDocument { id: string; filename: string; title: string | null }

export interface ReviewArticle {
  id:              string;
  title:           string;
  categoryId:      string;
  status:          ReviewStatus;
  origin:          'base_existante' | 'redaction' | 'utilisateur';
  usage:           ArticleUsage;
  usageOrigin:     'knowdesk' | 'utilisateur';
  /** Un public de la fiche ; null : tous les publics. */
  audience:        string | null;
  html:            string;
  textOrigin:      'knowdesk' | 'utilisateur';
  covers:          string | null;
  questions:       string[];
  emptyReason:     string | null;
  /** KD-20, base importée : article ou FAQ ; « Découpé par KnowDesk ». */
  kind?:           'article' | 'faq';
  cutByKnowdesk?:  boolean;
  /** KD-20 : les pages de la base reprises par l'article (un lien `#kd-page-<clé>` y mène). */
  pageKeys?:       string[];
  sourceDocuments: ReviewDocument[];
  phrases:         ReviewPhrase[];
  phrasesLeft:     number;
  modifiedByUser:  boolean;
  reviewedAt:      string | null;
}

export interface ReviewArticleItem {
  id: string; title: string; status: ReviewStatus; phrasesLeft: number;
  /** KD-20 : une FAQ d'une base importée, relue dans la section « FAQ ». */
  kind?: 'article' | 'faq';
}

export interface ReviewCategory {
  id:       string;
  name:     string;
  position: number;
  reviewed: number;
  total:    number;
  articles: ReviewArticleItem[];
}

export interface ReviewState {
  planId:     string;
  /** La dernière rédaction complète : celle de « Créer la base de connaissance » ; null pour une base importée. */
  buildId:    string | null;
  /** KD-20 : une base importée, relue sans phrase à vérifier ; publics = étiquettes de l'organisation. */
  imported?:  boolean;
  /** `total` : les articles ; `faqs` (base importée) : les questions de FAQ, relues à part. */
  summary:    { reviewed: number; total: number; faqs?: { reviewed: number; total: number } };
  /** Vrai tant qu'un article ajouté se rédige : l'écran relit la relecture. */
  writing:    boolean;
  audiences:  string[];
  categories: ReviewCategory[];
  articles:   Record<string, ReviewArticle>;
  /** Absent s'il n'y en a pas. */
  unplacedAnswers?: Array<{ cardId: string; title: string | null }>;
  /** Lot 5b : le bandeau (ce qui sera signalé aux relecteurs) ; `published` : la relecture ne se modifie plus. Absent : back d'avant. */
  publication?: PublicationSignals & { published: boolean };
}

/** Codes du back que l'écran traite à part (les autres ont leur message, `apiErrors.ts`). */
export const REVIEW_NOT_FOUND = 'REVIEW_NOT_FOUND';
export const REVIEW_UNAVAILABLE = 'REVIEW_UNAVAILABLE';
export const REVIEW_WOULD_BE_ERASED = 'REVIEW_WOULD_BE_ERASED';
export const REVIEW_UNAVAILABLE_MESSAGE = 'La relecture n\'est pas encore disponible. Réessayez dans quelques minutes.';

export const USAGE_LABEL: Readonly<Record<ArticleUsage, string>> = {
  clients_conseillers: 'Clients et conseillers',
  conseillers:         'Réservé aux conseillers',
};
export const USAGE_HELP = 'Un article réservé aux conseillers ne sera jamais montré aux clients.';
export const ADVISORS_TITLE = 'Réservé aux conseillers';
export const EMPTY_TEXT_REQUIRED = 'Rédigez le texte de l\'article avant de l\'enregistrer.';
export const ADDED_EMPTY_NOTICE = 'Cet article a été ajouté vide : rédigez son texte.';
export const NO_SOURCE_NOTICE = 'Aucun passage de vos documents ne répond à cette question. Rédigez la réponse vous-même, ou ajoutez un document qui en parle.';
export const LEFT_EMPTY_NOTICE = 'S\'il reste vide, l\'article sera publié comme « À compléter » et signalé aux relecteurs.';
/** KD-20 : une base importée n'est jamais rédigée ; ses articles repassent en relecture tels quels. */
export const REOPEN_NOTICE_IMPORTED = 'Le plan redeviendra modifiable. Quand vous le validerez de nouveau, vos articles repasseront en relecture tels qu\'ils sont dans le plan.';
export const REOPEN_NOTICE = 'Le plan redeviendra modifiable. Quand vous le validerez de nouveau, tous les articles seront rédigés à nouveau.';
export const WRITE_PLACEHOLDER = 'Rédigez ici la réponse que les conseillers donneront au client.';

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** « 26 articles relus sur 34 » (US 5.1). */
export const progressLabel = (s: ReviewState['summary']) =>
  `${plural(s.reviewed, 'article relu', 'articles relus')} sur ${s.total}`
  + (s.faqs ? ` · ${plural(s.faqs.reviewed, 'question relue', 'questions relues')} sur ${s.faqs.total}` : '');

export type BadgeTone = 'warning' | 'info' | 'success' | 'outline';

/** Le badge d'un article dans la liste (maquette Relecture : « 1 à vérifier », « En rédaction »…). */
export function statusBadge(a: Pick<ReviewArticleItem, 'status' | 'phrasesLeft'>): { label: string; tone: BadgeTone } {
  switch (a.status) {
    case 'a_verifier':   return { label: `${a.phrasesLeft} à vérifier`, tone: 'warning' };
    case 'a_rediger':    return { label: 'À rédiger', tone: 'warning' };
    case 'en_redaction': return { label: 'En rédaction', tone: 'info' };
    case 'relu':         return { label: 'Relu', tone: 'success' };
    default:             return { label: 'À relire', tone: 'outline' };
  }
}

/** L'étiquette cliquable du haut de l'article : « Tous les publics · Clients et conseillers ». */
export const articleTag = (a: Pick<ReviewArticle, 'audience' | 'usage'>) =>
  `${a.audience ?? 'Tous les publics'} · ${USAGE_LABEL[a.usage]}`;

export const documentName = (d: Pick<ReviewDocument, 'title' | 'filename'>) => d.title ?? d.filename;

/** « Sources : A, B, C » en bas de l'article ; null sans document. */
export function sourcesLine(a: Pick<ReviewArticle, 'sourceDocuments'>): string | null {
  if (a.sourceDocuments.length === 0) return null;
  return `Sources : ${a.sourceDocuments.map(documentName).join(', ')}`;
}

/** L'emplacement d'un extrait : « Grille tarifaire · page 2 ». */
export const sourcePlace = (s: ReviewSource) =>
  [s.title ?? s.filename, s.location].filter(Boolean).join(' · ');

/**
 * La mention KnowDesk de l'article (règle transverse 7) : un texte rédigé par KnowDesk à partir de
 * ses sources ; « · modifié par vous » s'il a été retouché. null : texte écrit par l'utilisateur
 * seul (article à rédiger), ou pas encore de texte.
 */
/**
 * KD-20 : la mention prune d'un article d'une base importée : « Repris de votre base », ou
 * « Découpé par KnowDesk » si l'IA a fait la découpe ; rien pour un article ajouté par vous.
 */
export function importedMention(a: Pick<ReviewArticle, 'origin' | 'cutByKnowdesk' | 'modifiedByUser'>): string | null {
  if (a.origin === 'utilisateur') return null;
  const base = a.cutByKnowdesk ? 'Découpé par KnowDesk' : 'Repris de votre base';
  return a.modifiedByUser ? `${base} · modifié par vous` : base;
}

export function writtenBy(a: Pick<ReviewArticle, 'sourceDocuments' | 'modifiedByUser' | 'html' | 'status'>): string | null {
  const n = a.sourceDocuments.length;
  if (n === 0 || a.html === '' || a.status === 'en_redaction') return null;
  const base = `Rédigé par KnowDesk à partir de ${n > 1 ? `${n} documents` : '1 document'}`;
  return a.modifiedByUser ? `${base} · modifié par vous` : base;
}

/** L'article montré à l'ouverture : le premier qui reste à traiter, sinon le premier. */
export function firstArticle(state: ReviewState): string | null {
  const items = state.categories.flatMap(c => c.articles);
  return (items.find(a => a.status !== 'relu') ?? items[0])?.id ?? null;
}

/** La catégorie d'un article de la liste. */
export const categoryOf = (state: ReviewState, articleId: string) =>
  state.categories.find(c => c.articles.some(a => a.id === articleId)) ?? null;

/** Le texte de l'éditeur est vide (TipTap rend `<p></p>` pour un document vide). */
export const isEmptyHtml = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim() === '';
