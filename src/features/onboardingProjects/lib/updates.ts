/**
 * KD-20, lot 3b (KD-30, KD-31) : parcours 3, étapes « Mises à jour » et « Publication ». Le back
 * décide de tout (ce qui change, d'où, ce qui est traité, ce qui sera publié et signalé) ; ici,
 * seulement les types et les phrases.
 */

export type ChangeKind = 'modifie' | 'ajoute' | 'retire';

export interface UpdateSource {
  documentName: string;
  location:     string | null;
  excerpt:      string;
  /** Le passage est dans la base importée : `documentName` nomme l'article (« article « … » de votre base »). */
  fromBase:     boolean;
}

export interface UpdateAnswer { questionId: string; title: string; settled: boolean }

export interface UpdateChange {
  id:       string;
  kind:     ChangeKind;
  before:   string | null;
  after:    string | null;
  /** Ce qu'un document interne seul ajoute : dans l'encadré « Réservé aux conseillers ». */
  reserved: boolean;
  /** Retrouvé dans l'article d'origine et appliqué au texte proposé. */
  applied:  boolean;
  /** Pourquoi il n'est pas appliqué : ligne non retrouvée, ou ajout réservé aux conseillers dans une question de FAQ. */
  reason?:  'not_found' | 'faq_reserved' | null;
  answer:   UpdateAnswer | null;
  sources:  UpdateSource[];
}

export type ModificationStatus = 'a_traiter' | 'acceptee' | 'refusee';
export type NewArticleStatus = 'a_traiter' | 'ajoutee' | 'ecartee';
export type Usage = 'clients_conseillers' | 'conseillers';

export interface ModifiedArticle {
  id:              string;
  reviewArticleId: string;
  title:           string;
  category:        string;
  kind:            'article' | 'faq';
  status:          ModificationStatus;
  modifiedByUser:  boolean;
  /** Le texte actuel, ce qui change marqué (`<mark data-change>`). */
  originalHtml:    string;
  /** Le texte proposé, ce qui change marqué ; le texte modifié par l'utilisateur tel quel. */
  proposedHtml:    string;
  /** Le texte proposé sans marques : celui que « Modifier » ouvre. */
  editableHtml:    string;
  changes:         UpdateChange[];
  usage:           Usage;
  audience:        string | null;
  answers:         UpdateAnswer[];
}

export interface UpdatePhrase {
  id:            string;
  text:          string;
  correctedText: string | null;
  motive:        string;
  status:        'a_verifier' | 'validee' | 'corrigee';
  sources:       Array<Pick<UpdateSource, 'documentName' | 'location' | 'excerpt'>>;
}

export interface NewArticle {
  id:               string;
  reviewArticleId:  string;
  title:            string;
  status:           NewArticleStatus;
  proposedCategory: string | null;
  categoryId:       string | null;
  html:             string;
  usage:            Usage;
  audience:         string | null;
  documents:        string[];
  phrases:          UpdatePhrase[];
  phrasesLeft:      number;
  answers:          UpdateAnswer[];
  modifiedByUser:   boolean;
}

export interface UnchangedArticle { reviewArticleId: string; title: string; category: string; kind: 'article' | 'faq' }

/**
 * Retours du porteur du 11/12, point 6 : les articles inchangés rangés par catégorie, dans l'ordre
 * de la base, puis les questions de FAQ à part, comme à la relecture.
 */
export function unchangedGroups(
  items: UnchangedArticle[], categories: Array<{ name: string }> = [],
): Array<{ key: string; name: string; items: UnchangedArticle[] }> {
  const groups = new Map<string, UnchangedArticle[]>(categories.map(c => [c.name, []]));
  for (const u of items.filter(i => i.kind !== 'faq')) {
    const name = u.category || 'Sans catégorie';
    groups.set(name, [...(groups.get(name) ?? []), u]);
  }
  const faqs = items.filter(i => i.kind === 'faq');
  return [
    ...[...groups].filter(([, list]) => list.length > 0).map(([name, list]) => ({ key: `cat-${name}`, name, items: list })),
    ...(faqs.length > 0 ? [{ key: 'faq', name: 'FAQ', items: faqs }] : []),
  ];
}

/** « 21 articles · 15 questions » : les questions de FAQ comptées à part. */
export function unchangedCount(items: UnchangedArticle[]): string {
  const faqs = items.filter(i => i.kind === 'faq').length;
  const articles = items.length - faqs;
  return faqs > 0 ? `${articles} · ${n(faqs, 'question', 'questions')}` : String(articles);
}

export interface UpdatesRun {
  id:         string;
  status:     'queued' | 'running' | 'succeeded' | 'failed';
  stage:      string | null;
  done:       number;
  total:      number;
  errorCode:  string | null;
  message:    string | null;
  createdAt:  string;
  finishedAt: string | null;
}

export interface UpdatesState {
  run:            UpdatesRun | null;
  launch:         { allowed: boolean; code?: string; message?: string };
  planId:         string | null;
  published:      boolean;
  answersChanged: boolean;
  /** L'analyse a été relancée depuis la préparation : la publication est refusée jusqu'à la suivante. */
  staleAnalysis?: boolean;
  progress:       { treated: number; total: number };
  summary:        null | {
    modified: number; added: number; unchanged: number; accepted: number; refused: number;
    addedToBase: number; discarded: number; untreated: number;
    /** Articles de la base (sans les questions de FAQ) dont la mise à jour n'est pas acceptée. */
    keptArticles?: number;
    /** Mises à jour d'articles acceptées, sans les questions de FAQ (« N articles mis à jour »). */
    acceptedArticles?: number;
    faqs?: number;
  };
  categories:     Array<{ id: string; name: string }>;
  modified:       ModifiedArticle[];
  added:          NewArticle[];
  unchanged:      UnchangedArticle[];
  /** Les réponses de l'étape Questions qui ne changent rien à la base (`no_change`) ou qu'aucun article n'a pu prendre. */
  answersLeft?:   Array<{ title: string; reason: 'no_change' | 'unplaced' }>;
}

export const UPDATES_POLL_MS = 3000;
export const UPDATES_UNAVAILABLE = 'UPDATES_UNAVAILABLE';

const n = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/** « N mises à jour traitées sur M » (KD-30). */
export const progressLabel = (p: UpdatesState['progress']) =>
  `${p.treated} ${p.treated > 1 ? 'mises à jour traitées' : 'mise à jour traitée'} sur ${p.total}`;

export const isPreparing = (s: UpdatesState) => s.run?.status === 'queued' || s.run?.status === 'running';
export const isReady = (s: UpdatesState) => s.run?.status === 'succeeded';

/** Ce que dit le statut d'une mise à jour, dans la liste et en haut de l'article. */
export const MODIFICATION_STATUS: Record<ModificationStatus, string> = {
  a_traiter: 'À traiter',
  acceptee:  'Acceptée',
  refusee:   'Refusée',
};
export const NEW_ARTICLE_STATUS: Record<NewArticleStatus, string> = {
  a_traiter: 'À traiter',
  ajoutee:   'Ajouté à la base',
  ecartee:   'Écarté',
};

export const CHANGE_LABEL: Record<ChangeKind, string> = {
  modifie: 'Modifié',
  ajoute:  'Ajouté',
  retire:  'Retiré',
};

/** La source d'un changement : la réponse de l'étape Questions, ou un document. */
export function answerLine(a: UpdateAnswer): string {
  return a.settled ? `Question « ${a.title} », réglée par KnowDesk selon vos règles` : `Votre réponse à la question « ${a.title} »`;
}

export function sourceCaption(s: Pick<UpdateSource, 'documentName' | 'location'>): string {
  return s.location ? `${s.documentName} · ${s.location}` : s.documentName;
}

/** « Rédigé par KnowDesk à partir de N documents » (KD-30, comme US 5.2). */
export function writtenFrom(documents: readonly string[]): string {
  if (documents.length === 0) return 'Rédigé par KnowDesk à partir de votre réponse';
  return `Rédigé par KnowDesk à partir de ${n(documents.length, 'document', 'documents')}`;
}

/** Les pastilles d'une base du parcours 3 créée avant KD-79 : ce qui était signalé aux relecteurs. */
export function updatesChips(summary: NonNullable<UpdatesState['summary']>) {
  const s = withArticles(summary);
  return [
    { key: 'accepted', tone: 'warning' as const, label: `${n(s.accepted, 'article mis à jour', 'articles mis à jour')} · ${s.accepted > 1 ? 'signalés' : 'signalé'}` },
    { key: 'added', tone: 'warning' as const, label: `${n(s.addedToBase, 'nouvel article', 'nouveaux articles')} · ${s.addedToBase > 1 ? 'signalés' : 'signalé'}` },
    // Point 4 : les articles de la base sans leurs questions de FAQ (dites à part par l'écran de fin).
    { key: 'unchanged', tone: 'success' as const, label: `${n(s.keptArticles ?? s.unchanged + s.refused + s.untreated, 'article repris tel quel', 'articles repris tels quels')}` },
  ].filter((c, i) => i === 2 || (i === 0 ? s.accepted : s.addedToBase) > 0);
}

/**
 * Ce que deviennent les mises à jour, au-dessus du choix de la suite (parcours 3) ; jamais un nombre nul. Un
 * nouvel article proposé mais pas ajouté n'entre pas dans la base : il est dit à part, il n'est pas « à vérifier ».
 */
export function recapLines(u: Pick<UpdatesState, 'summary' | 'modified' | 'added'>): string[] {
  const s = withArticles(u.summary!);
  const untreated = u.modified.filter(m => m.status === 'a_traiter').length;
  const proposed = u.added.filter(a => a.status === 'a_traiter').length;
  return [
    ...(s.accepted > 0 ? [n(s.accepted, 'article mis à jour', 'articles mis à jour')] : []),
    ...(s.addedToBase > 0 ? [n(s.addedToBase, 'nouvel article ajouté', 'nouveaux articles ajoutés')] : []),
    ...(untreated > 0 ? [n(untreated, 'mise à jour non traitée, non appliquée', 'mises à jour non traitées, non appliquées')] : []),
    ...(proposed > 0 ? [n(proposed, 'nouvel article proposé, pas ajouté à votre base', 'nouveaux articles proposés, pas ajoutés à votre base')] : []),
    'Le reste de votre base est repris tel quel.',
  ];
}

/** Les mises à jour d'articles acceptées, sans les questions de FAQ (back d'avant : toutes). */
export function withArticles<T extends NonNullable<UpdatesState['summary']>>(s: T): T {
  return { ...s, accepted: s.acceptedArticles ?? s.accepted };
}

export const UPDATES_STAGE: Record<string, string> = {
  download:   'Lecture de vos documents',
  parsing:    'Lecture de vos documents',
  images:     'Lecture de vos documents',
  complement: 'Recherche de ce que vos documents ajoutent',
  build:      'Rédaction des mises à jour',
  checks:     'Contrôle des sources',
};
export const stageLabel = (stage: string | null) => (stage && UPDATES_STAGE[stage]) || 'Préparation des mises à jour';

/** Ce que dit une réponse qui ne donne aucune mise à jour. */
export function answersLeftText(left: NonNullable<UpdatesState['answersLeft']>): string {
  const said = left.filter(a => a.reason === 'no_change').map(a => `« ${a.title} »`);
  const none = left.filter(a => a.reason === 'unplaced').map(a => `« ${a.title} »`);
  const parts = [];
  if (said.length) parts.push(`Votre base dit déjà ce que retiennent ${said.length > 1 ? 'les réponses aux questions' : 'la réponse à la question'} ${said.join(', ')} : rien n'y change.`);
  if (none.length) parts.push(`${none.length > 1 ? 'Les réponses aux questions' : 'La réponse à la question'} ${none.join(', ')} ${none.length > 1 ? 'n\'ont trouvé' : 'n\'a trouvé'} aucun article où s'écrire : ajoutez-${none.length > 1 ? 'les' : 'la'} dans un article une fois votre base créée.`);
  return parts.join(' ');
}

/** Ce que dit un changement non appliqué. */
export const NOT_APPLIED: Record<'not_found' | 'faq_reserved', string> = {
  not_found:    'Cette ligne n\'a pas été retrouvée telle quelle dans l\'article : ce changement n\'est pas appliqué au texte proposé.',
  faq_reserved: 'Une question de FAQ n\'a pas d\'encadré « Réservé aux conseillers » : cet ajout, réservé aux conseillers, n\'est pas écrit dans la réponse.',
};
