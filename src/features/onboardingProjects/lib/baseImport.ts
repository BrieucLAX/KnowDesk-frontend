import type { ZohoImport } from './zoho';

/**
 * KD-20, parcours 1 « Intégrer ma base existante » (US 2, KD-22) : l'import d'une base en
 * Markdown, tel que le back le rend (`GET …/projects/:id/base`). Rien n'est calculé ici que les
 * libellés.
 */

export type BaseImportStatus = 'queued' | 'running' | 'succeeded' | 'failed';

/** `format` : pas un fichier Markdown ni une image ; `unused_image` : image qu'aucune page n'affiche ; `unreadable` : illisible. */
export type IgnoredReason = 'format' | 'unused_image' | 'unreadable';

export interface BaseImportSummary {
  pages:      number;
  images:     number;
  ignored:    Array<{ path: string; reason: IgnoredReason }>;
  emptyPages: number;
  /** Retours du 10/12 : les pages qui ne font que lister leurs pages (pas d'article). Absent : back d'avant. */
  indexPages?:    Array<{ title: string; text: string }>;
  /** Q2 : les passages sans place, rattachés à l'article précédent (article, début du passage). */
  attached?:      Array<{ article: string; excerpt: string }>;
  /** Les images non reprises (autre site injoignable ou refusé…), et leur page. */
  imagesNotKept?: Array<{ target: string; page: string }>;
}

export interface BaseImport {
  /** KD-27 : `zendesk` pour un import fait depuis un centre d'aide Zendesk ; KD-82 : `zoho`. Absent : back d'avant. */
  source?:    'file' | 'zendesk' | 'zoho';
  id:         string;
  filename:   string;
  status:     BaseImportStatus;
  errorCode:  string | null;
  createdAt:  string;
  finishedAt: string | null;
  summary:    BaseImportSummary | null;
  /** KD-27 : pour un import Zendesk en échec, le message du back (quoi faire, sans parler de fichier). */
  message?:   string | null;
}

/** KD-27 : la récupération d'un centre d'aide Zendesk (en cours, en échec, ou celle de l'import courant). */
export interface ZendeskImport {
  id:          string;
  status:      'queued' | 'running' | 'done' | 'failed';
  errorCode:   string | null;
  /** Le message du back pour un échec (générique, jamais de contenu). */
  message:     string | null;
  subdomain:   string;
  locale:      string;
  createdAt:   string;
  counts:      { categories: number; sections: number; articles: number } | null;
  filesNotKept: Array<{ name: string; article: string }>;
}

/** L'aperçu d'un centre d'aide, avant l'import. */
export interface ZendeskPreview {
  subdomain: string;
  locales:   string[];
  locale:    string;
  counts:    { categories: number; sections: number; articles: number; drafts: number };
}

/** KD-27 (décision du porteur du 10/12) : un client OAuth « Confidentiel » du centre d'aide, plus de jeton d'API. */
export interface ZendeskCredentialsInput { subdomain: string; clientId: string; clientSecret: string; locale?: string }

export interface BaseImportState {
  /** null : aucune base importée dans ce projet. */
  import: BaseImport | null;
  /** KD-27 : absent avant le lot 2 ; null sans récupération Zendesk. */
  zendesk?: ZendeskImport | null;
  /** KD-82 : la connexion à Zoho Desk du projet ; absent : back d'avant ; null : aucune. */
  zoho?: ZohoImport | null;
  /** KD-82 : l'option Zoho Desk se montre (application déclarée sur le serveur). Absent : non. */
  zohoAvailable?: boolean;
  /** Le plan repris de la base, une fois l'import réussi. */
  planId: string | null;
  /** KD-20, lot 3a : les nombres de la base importée (aperçu du parcours 3) ; absent : back d'avant. */
  counts?: { categories: number; articles: number; faqs: number } | null;
}

/** Parcours 3 (KD-28) : l'aperçu en lecture seule, « 4 catégories · 24 articles · 15 questions ». */
export function baseCountsLine(c: { categories: number; articles: number; faqs: number }): string {
  const n = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;
  return [n(c.categories, 'catégorie', 'catégories'), n(c.articles, 'article', 'articles'), n(c.faqs, 'question', 'questions')].join(' · ');
}

export const BASE_POLL_MS = 3000;
export const BASE_IMPORT_UNAVAILABLE = 'BASE_IMPORT_UNAVAILABLE';
export const JOURNEY_RESET_REQUIRED = 'JOURNEY_RESET_REQUIRED';

/** Les formats acceptés, pour le sélecteur de fichier et le message de refus. */
export const BASE_ACCEPT = '.md,.markdown,.zip';
export const BASE_FORMATS_TEXT = 'Un fichier Markdown (.md) ou une archive .zip de fichiers .md, comme un export Notion.';
export const BASE_FORMAT_REFUSED = 'Ce format n\'est pas accepté à cette étape. Déposez un fichier .md ou une archive .zip de fichiers .md.';

/** Un seul fichier, .md ou .zip : sinon le message à afficher. Le back vérifie de même. */
export function checkBaseFile(files: readonly File[]): string | null {
  if (files.length === 0) return null;
  if (files.length > 1) return 'Déposez un seul fichier : un .md, ou une archive .zip qui contient toute votre base.';
  return /\.(md|markdown|zip)$/i.test(files[0].name) ? null : BASE_FORMAT_REFUSED;
}

const n = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/** « N pages importées · N images · N fichiers ignorés » (KD-22) ; « N articles importés » depuis Zendesk (KD-27). */
export function baseSummaryLine(s: BaseImportSummary, source: BaseImport['source'] = 'file'): string {
  return [
    source === 'zendesk' || source === 'zoho' ? n(s.pages, 'article importé', 'articles importés') : n(s.pages, 'page importée', 'pages importées'),
    n(s.images, 'image', 'images'),
    n(s.ignored.length, 'fichier ignoré', 'fichiers ignorés'),
  ].join(' · ');
}

export const IGNORED_REASON_LABEL: Readonly<Record<IgnoredReason, string>> = {
  format:       'format non repris',
  unused_image: 'image affichée par aucune page',
  unreadable:   'fichier illisible',
};

/** Les pages vides ne deviennent pas des articles : on le dit. */
export function emptyPagesLine(count: number): string | null {
  if (count === 0) return null;
  return count > 1 ? `${count} pages vides n'ont pas été reprises.` : '1 page vide n\'a pas été reprise.';
}

/** Message d'un import en échec : le back ne rend qu'un code, jamais le contenu. */
export const IMPORT_FAILED_MESSAGE = 'L\'import n\'a pas abouti. Déposez de nouveau votre fichier ; si le problème persiste, '
  + 'contactez votre interlocuteur KnowDesk.';

/** KD-27 : un import Zendesk en échec, si le back ne donne pas son message (back d'avant). */
export const ZENDESK_IMPORT_FAILED_MESSAGE = 'Relancez l\'import en ressaisissant la clé secrète du client OAuth ; si le problème persiste, '
  + 'contactez votre interlocuteur KnowDesk.';

/** Une page plus longue que ce qu'un article garde (`page_too_large`). */
export const PAGE_TOO_LARGE_MESSAGE = 'Une page de votre base est trop longue pour devenir un article. Découpez-la en plusieurs pages, puis déposez de nouveau votre base.';

/**
 * « N pages non reprises » : les pages de sommaire (elles ne font que lister leurs pages) et les
 * pages de questions réduites à leur phrase d'introduction (leurs questions sont dans la FAQ).
 */
export const indexPagesLine = (count: number) =>
  count > 1
    ? `${count} pages non reprises : elles ne font que lister leurs pages ou présenter leurs questions`
    : '1 page non reprise : elle ne fait que lister ses pages ou présenter ses questions';
/** Q2 : « N passages rattachés à l'article précédent ». */
export const attachedLine = (count: number) =>
  count > 1 ? `${count} passages rattachés à l'article précédent` : '1 passage rattaché à l\'article précédent';
/** « N images non reprises ». */
export const imagesNotKeptLine = (count: number) => (count > 1 ? `${count} images non reprises` : '1 image non reprise');

// ── KD-27 : Zendesk ───────────────────────────────────────────

/** « 3 catégories · 8 sections · 31 articles » : l'aperçu d'un centre d'aide. */
export function zendeskCountsLine(c: { categories: number; sections: number; articles: number }): string {
  return [n(c.categories, 'catégorie', 'catégories'), n(c.sections, 'section', 'sections'), n(c.articles, 'article', 'articles')].join(' · ');
}

/** Le nom lisible d'une langue du centre d'aide (« fr » → « français »), sinon son code. */
export function localeLabel(locale: string): string {
  try {
    const name = new Intl.DisplayNames(['fr'], { type: 'language' }).of(locale);
    return name && name.toLowerCase() !== locale.toLowerCase() ? `${name} (${locale})` : locale;
  } catch {
    return locale;
  }
}

/** « N pièces jointes non reprises ». */
export const filesNotKeptLine = (count: number) => (count > 1 ? `${count} pièces jointes non reprises` : '1 pièce jointe non reprise');
