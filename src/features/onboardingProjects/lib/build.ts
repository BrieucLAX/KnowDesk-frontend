/**
 * Rédaction des articles d'une base à construire (plan-construire-v1, lot C ; décisions du porteur
 * C-Q1 à C-Q6 du 2026-11-14), côté front.
 *
 * Depuis un plan prêt, Knowdesk rédige un article par article du plan, à partir de ses seules
 * sources. Un article ne contient que deux sortes de texte : des passages des documents, chacun
 * avec ses sources, et le texte de l'expert (« Autre réponse » ou précision d'une carte, D11),
 * mot pour mot, « saisi par l'expert le … ». Ce que les documents ne donnent pas n'est jamais
 * écrit, ni ailleurs à l'écran : Knowdesk n'affirme rien sur ce qui n'est pas dans les documents
 * (C-Q11, 2026-11-16, remplace C-Q3, C-Q4 et C-Q9). Les phrases retirées restent sous leur article ;
 * les réponses de l'expert qu'aucun article ne porte font l'encart en tête des articles. Le contrat
 * ne change pas : ses autres points (`missing_information`…) sont lus, jamais affichés. Ici : le contrat lu
 * (construction 0.1.0, telle que le back la rend), les étapes, les libellés en clair. Aucun code
 * (identifiant d'article, de carte, de raison) ne sort de ce module vers l'écran.
 */
import VERSIONS from './contract-versions.json';
import { sourceRef, type SourceRef } from './audit';
import type { PlanComment, PlanQuota, StepState } from './plan';

// ── Contrat du back (onboarding.builds.ts) ────────────────────

export type BuildStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export interface OnboardingBuild {
  id:            string;
  planId:        string;
  analysisId:    string;
  /** 1, 2… : chaque nouvelle rédaction du même plan. */
  generation:    number;
  status:        BuildStatus;
  /** Étape du pipeline, ou `storing` côté back. */
  stage:         string | null;
  /** Articles rédigés sur le total, pendant l'étape `build`. */
  done:          number;
  total:         number;
  /** Code seul, jamais de message. */
  errorCode:     string | null;
  decisionCount: number;
  createdAt:     string;
  submittedAt:   string | null;
  finishedAt:    string | null;
  /** Modifications du plan envoyé à cette rédaction (0 : le plan proposé) ; null avant la migration 63 du back. */
  planEditCount?: number | null;
}

/** Ce que le back dit du lancement : permis, ou refusé avec son message (C-Q1 : réponses changées). */
export interface BuildLaunch { allowed: boolean; code?: string; message?: string }

export interface BuildsMeta { quota: PlanQuota; launch: BuildLaunch }

/** La rédaction telle que livrée (construction 0.1.0), et si elle se commente encore. */
export interface BuildContent {
  buildId:       string;
  planId:        string;
  schemaVersion: string;
  construction:  unknown;
  createdAt:     string;
  commentable:   boolean;
}

/** Un commentaire de la rédaction : sur un article, ou sur la rédaction entière (`subjectId: null`). */
export type BuildComment = PlanComment;

/** Rédactions que l'écran sait afficher, lues dans la copie de `contract-versions.json` du back. */
export const SUPPORTED_BUILD_SCHEMAS: readonly string[] = VERSIONS.builds.accepted;

export const isBuildActive = (b: Pick<OnboardingBuild, 'status'>) => b.status === 'queued' || b.status === 'running';

// ── Construction 0.1.0 : listes fermées du contrat, en clair ──

export type ToVerifyReason =
  | 'sentence_below_quotes' | 'joined_passages' | 'dated_change_without_date' | 'restored_from_sources' | 'updated_by_answer';

/**
 * Pourquoi une phrase gardée est « À vérifier ». `restored_from_sources` (construction 0.3.0 élargie,
 * 2026-11-25) : une ligne de vos documents reprise mot pour mot en fin d'article, parce qu'aucun
 * article n'écrivait sa valeur.
 */
export const TO_VERIFY_LABEL: Readonly<Record<ToVerifyReason, string>> = {
  sentence_below_quotes:     'vos documents ne la confirment pas mot pour mot.',
  joined_passages:           'cette phrase relie deux passages différents de vos documents.',
  dated_change_without_date: 'elle donne une nouvelle valeur sans sa date d\'effet.',
  restored_from_sources:     'reprise mot pour mot de vos documents, car aucun article ne donnait cette valeur : vérifiez qu\'elle a sa place ici.',
  // Construction 0.4.0 (lot 5a) : une ligne d'une base existante changée par une réponse de l'étape 3.
  updated_by_answer:         'cette phrase a été mise à jour d\'après votre réponse.',
};

export type RemovedReason =
  | 'quote_not_verified' | 'value_without_source' | 'discarded_source' | 'discarded_value'
  | 'retired_source' | 'ended_measure' | 'introduction_without_content' | 'duplicate';

/**
 * Pourquoi un texte rédigé a été retiré de l'article. `{card}` est le titre de la carte dont la
 * réponse a écarté le passage (« Retenir … », « Plus tard », « Je confirme » sur une version).
 */
export const REMOVED_LABEL: Readonly<Record<RemovedReason, string>> = {
  quote_not_verified:           'aucune de ses sources ne se retrouve dans vos documents.',
  value_without_source:         'valeur qu\'aucune source citée ne donne.',
  discarded_source:             'passage écarté par votre réponse à la carte « {card} ».',
  // Décision A du porteur (2026-11-16) : une valeur non retenue pour l'objet d'une carte est retirée
  // quel que soit le document qui la porte.
  discarded_value:              'valeur non retenue par votre réponse à la carte « {card} ».',
  retired_source:               'passage d\'une version remplacée (carte « {card} »).',
  ended_measure:                'mesure terminée à la date de la rédaction.',
  introduction_without_content: 'titre ou introduction sans texte gardé après lui.',
  // Construction 0.3.0 (étape 5, 2026-11-22, voie A) : montrée sous « Redites retirées », jamais parmi
  // les retraits.
  duplicate:                    'redite : un autre passage de cet article le dit déjà.',
};

export type EmptyReason = 'no_source' | 'all_removed' | 'invalid_output';

/** Pourquoi un article n'a aucun texte. */
export const EMPTY_LABEL: Readonly<Record<EmptyReason, string>> = {
  no_source:      'toutes ses sources sont écartées par vos réponses',
  all_removed:    'tout le texte rédigé a été retiré, faute de source',
  invalid_output: 'la rédaction de cet article a échoué',
};

export type UncoveredKind =
  | 'card_without_article' | 'missing_information' | 'value_without_source' | 'article_without_text' | 'unresolved_card';

/**
 * Les points du contrat (`uncovered`), tous connus pour valider la lecture ; seul
 * `card_without_article` s'affiche (C-Q11) : une réponse de l'expert qu'aucun article ne porte.
 */
export const UNCOVERED_KINDS: readonly UncoveredKind[] = [
  'card_without_article', 'missing_information', 'value_without_source', 'article_without_text', 'unresolved_card',
];

// ── Construction 0.1.0 et 0.2.0, lue ───────────────────────────────────

export interface ExpertText { cardId: string; text: string; enteredOn: string }

export interface BuiltBlock {
  id:       string;
  kind:     'intertitle' | 'text' | 'list' | 'table';
  fromExpert: boolean;
  text:     string;
  items:    string[];
  header:   string[];
  rows:     string[][];
  sources:  SourceRef[];
  expert:   ExpertText | null;
  toVerify: Array<{ reason: ToVerifyReason; passages: string[] }>;
  /** Construction 0.2.0 : dans un article commun, le public de toutes les sources du bloc ; null sinon (et en 0.1.0). */
  audience: BlockAudience | null;
}

export interface RemovedBlock { id: string; text: string; reason: RemovedReason; cardId: string | null; passages: SourceRef[] }

/**
 * Une redite retirée (construction 0.3.0, étape 5 des retours de l'experte, 2026-11-22, voie A) : ce
 * qu'elle disait, ses sources, et ce qui le dit déjà dans l'article (un passage, ou une ligne d'un
 * tableau, ses cases séparées par « | »).
 */
export interface Duplicate { id: string; text: string; passages: SourceRef[]; keptBy: string; inTable: boolean }

export interface BuiltArticle {
  subjectId:   string;
  title:       string;
  question:    string;
  audience:    string | null;
  cardIds:     string[];
  written:     boolean;
  emptyReason: EmptyReason | null;
  blocks:      BuiltBlock[];
  /** Les retraits, redites à part. */
  removed:     RemovedBlock[];
  /** Construction 0.3.0 : les redites retirées ; aucune avant. */
  duplicates:  Duplicate[];
}

export interface BuiltChapter { id: string; title: string; articles: BuiltArticle[] }

/** Une réponse de l'expert qu'aucun article ne porte (`card_without_article`, C-Q11). */
export interface UnplacedAnswer { cardId: string }

/**
 * Une valeur de vos documents qu'aucun article n'écrit (articles vides de Test Elyra, 2026-11-25,
 * Q3) : relevée par le code dans les sources d'un article (`missing_information` **avec** sa ligne en
 * passage ; ceux de la rédaction n'en ont pas et restent cachés, C-Q11).
 */
export interface MissingValue { subjectId: string; note: string; passages: SourceRef[] }

export interface Construction {
  chapters:        BuiltChapter[];
  /** Les cartes répondues dont la réponse ne figure dans aucun article, une fois chacune. */
  unplacedAnswers: UnplacedAnswer[];
  /** Les valeurs de vos documents qu'aucun article n'écrit, dans l'ordre des articles. */
  missingValues:   MissingValue[];
  preparationDate: string;
  articleCount:    number;
  writtenCount:    number;
  toVerifyCount:   number;
  /** Les raisons « À vérifier » que la rédaction porte, chacune une fois. */
  toVerifyReasons: ToVerifyReason[];
  expertCount:     number;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const objs  = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
const str   = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);
const strs  = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const refs  = (v: unknown): SourceRef[] => (Array.isArray(v) ? v : []).map(sourceRef).filter((r): r is SourceRef => r !== null);

const oneOf = <T extends string>(allowed: readonly T[], v: unknown): T | null =>
  (typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : null);

const TO_VERIFY = Object.keys(TO_VERIFY_LABEL) as ToVerifyReason[];
const REMOVED = Object.keys(REMOVED_LABEL) as RemovedReason[];
const EMPTY = Object.keys(EMPTY_LABEL) as EmptyReason[];
const KINDS = ['intertitle', 'text', 'list', 'table'] as const;

/** Le public d'un bloc (construction 0.2.0, retours de l'experte du 2026-11-18, Q2 a). */
export const BLOCK_AUDIENCES = ['particuliers', 'professionnels'] as const;
export type BlockAudience = (typeof BLOCK_AUDIENCES)[number];

function expertOf(v: unknown): ExpertText | null {
  if (!isObj(v)) return null;
  const text = strOrNull(v.text);
  const enteredOn = strOrNull(v.entered_on);
  return text && enteredOn ? { cardId: str(v.card_id), text, enteredOn } : null;
}

function blockOf(b: Obj): BuiltBlock | null {
  const kind = oneOf(KINDS, b.kind);
  if (kind === null) return null;
  return {
    id:         str(b.id),
    kind,
    fromExpert: b.origin === 'expert',
    text:       str(b.text),
    items:      strs(b.items),
    header:     strs(b.header),
    rows:       (Array.isArray(b.rows) ? b.rows : []).map(strs),
    sources:    refs(b.sources),
    expert:     b.origin === 'expert' ? expertOf(b.expert) : null,
    toVerify:   objs(b.to_verify).flatMap(m => {
      const reason = oneOf(TO_VERIFY, m.reason);
      // 0.4.0 : une phrase par entrée (`passage`) ; avant, une liste (`passages`).
      return reason ? [{ reason, passages: typeof m.passage === 'string' ? [m.passage] : strs(m.passages) }] : [];
    }),
    audience:   b.origin === 'expert' ? null : oneOf(BLOCK_AUDIENCES, b.audience),
  };
}

/** La rédaction stockée (construction 0.1.0, 0.2.0 ou 0.3.0, validée par le back), lue pour l'écran ; null si illisible. */
export function readConstruction(raw: unknown): Construction | null {
  if (!isObj(raw) || !Array.isArray(raw.articles) || !Array.isArray(raw.chapters)) return null;
  const articles = new Map(objs(raw.articles).map(a => [str(a.subject_id), a]));
  const chapters: BuiltChapter[] = objs(raw.chapters).map(c => ({
    id:       str(c.id),
    title:    str(c.title),
    articles: strs(c.subject_ids).map(id => articles.get(id)).filter(isObj).map(a => {
      const blocks = objs(a.blocks).map(blockOf).filter((b): b is BuiltBlock => b !== null);
      const byId = new Map(blocks.map(b => [b.id, b]));
      const removed: RemovedBlock[] = [];
      const duplicates: Duplicate[] = [];
      for (const r of objs(a.removed)) {
        const reason = oneOf(REMOVED, r.reason);
        if (reason === null) continue;
        if (reason === 'duplicate') {
          const kept = byId.get(str(r.kept_block_id));
          const row = typeof r.kept_row === 'number' ? kept?.rows[r.kept_row] : undefined;
          duplicates.push({
            id: str(r.id), text: str(r.text), passages: refs(r.passages),
            keptBy: row ? row.join(' | ') : kept?.text ?? '', inTable: row !== undefined,
          });
          continue;
        }
        removed.push({ id: str(r.id), text: str(r.text), reason, cardId: strOrNull(r.card_id), passages: refs(r.passages) });
      }
      return {
        subjectId:   str(a.subject_id),
        title:       str(a.title),
        question:    str(a.question),
        audience:    strOrNull(a.audience),
        cardIds:     strs(a.card_ids),
        written:     a.status === 'written',
        emptyReason: oneOf(EMPTY, a.empty_reason),
        blocks,
        removed,
        duplicates,
      };
    }),
  }));
  // C-Q11 : seules les réponses de l'expert qu'aucun article ne porte ; une carte une fois.
  const unplaced = new Set<string>();
  const missingValues: MissingValue[] = [];
  for (const p of objs(raw.uncovered)) {
    const kind = oneOf(UNCOVERED_KINDS, p.kind);
    const cardId = kind === 'card_without_article' ? strOrNull(p.card_id) : null;
    if (cardId !== null) unplaced.add(cardId);
    const passages = refs(p.passages);
    if (kind === 'missing_information' && passages.length > 0) {
      missingValues.push({ subjectId: str(p.subject_id), note: str(p.note), passages });
    }
  }
  const all = chapters.flatMap(c => c.articles);
  const blocks = all.flatMap(a => a.blocks);
  return {
    chapters,
    unplacedAnswers: [...unplaced].map(cardId => ({ cardId })),
    missingValues,
    preparationDate: str(raw.preparation_date),
    articleCount:    all.length,
    writtenCount:    all.filter(a => a.written).length,
    toVerifyCount:   blocks.reduce((n, b) => n + b.toVerify.reduce((k, m) => k + m.passages.length, 0), 0),
    toVerifyReasons: TO_VERIFY.filter(r => blocks.some(b => b.toVerify.some(m => m.reason === r))),
    expertCount:     blocks.filter(b => b.fromExpert).length,
  };
}

/** La raison d'un retrait, en clair, avec le titre de la carte qui l'a décidé. */
export function removedLabel(r: Pick<RemovedBlock, 'reason' | 'cardId'>, cardTitle: (id: string) => string): string {
  return REMOVED_LABEL[r.reason].replace('{card}', r.cardId ? cardTitle(r.cardId) : 'une carte');
}

/** La raison d'un retrait coupée autour de la carte, pour en faire un lien : `null` sans carte. */
export function removedLabelAround(r: Pick<RemovedBlock, 'reason' | 'cardId'>): { before: string; after: string } | null {
  const label = REMOVED_LABEL[r.reason];
  const at = label.indexOf('{card}');
  if (!r.cardId || at < 0) return null;
  return { before: label.slice(0, at), after: label.slice(at + '{card}'.length) };
}

/**
 * La légende « Phrase à vérifier » (retours de l'experte, 2026-11-18) : le pipeline ne marque plus
 * qu'une phrase qui relie deux passages (`joined_passages`). Une rédaction plus ancienne, qui porte
 * encore les autres raisons, garde sa légende d'origine.
 */
export function verifyLegend(c: Pick<Construction, 'toVerifyReasons'>): string {
  const marked = c.toVerifyReasons.filter(r => r !== 'restored_from_sources');
  const base = marked.every(r => r === 'joined_passages')
    ? 'elle relie deux passages différents de vos documents'
    : 'vos documents ne la confirment pas mot pour mot, ou elle relie deux passages différents de vos documents';
  if (!c.toVerifyReasons.includes('restored_from_sources')) return `${base}.`;
  const restored = 'elle reprend mot pour mot une ligne de vos documents qu\'aucun article ne donnait';
  return marked.length === 0 ? `${restored}.` : `${base}, ou ${restored}.`;
}

/** Titre de l'encart des valeurs absentes : « 3 valeurs de vos documents ne figurent dans aucun article ». */
export const missingValuesTitle = (n: number): string =>
  n > 1 ? `${n} lignes de vos documents donnent une valeur qu'aucun article n'écrit` : `1 ligne de vos documents donne une valeur qu'aucun article n'écrit`;

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** « 6 articles · 2 phrases à vérifier · 1 texte saisi par l'expert ». */
export function buildSummary(c: Construction): string {
  return [
    plural(c.articleCount, 'article', 'articles'),
    plural(c.toVerifyCount, 'phrase à vérifier', 'phrases à vérifier'),
    plural(c.expertCount, 'texte saisi par l\'expert', 'textes saisis par l\'expert'),
  ].join(' · ');
}

/** Titre de l'encart (C-Q11) : « 3 de vos réponses ne figurent dans aucun article ». */
export const unplacedAnswersTitle = (n: number): string =>
  n > 1 ? `${n} de vos réponses ne figurent dans aucun article` : `${n} de vos réponses ne figure dans aucun article`;

// ── Progression ───────────────────────────────────────────────

export interface BuildStep { label: string; stages: readonly string[]; counts?: boolean }

/**
 * Étapes affichées : le pipeline relit les documents (`download`, puis la lecture), rédige les
 * articles (`build`, i / n), contrôle les sources (`checks`), puis le back enregistre (`storing`).
 * Une étape inconnue compte comme la lecture des documents.
 */
export const BUILD_STEPS: readonly BuildStep[] = [
  { label: 'Lecture de vos documents', stages: ['download', 'parsing', 'images'], counts: true },
  { label: 'Rédaction des articles',   stages: ['build'], counts: true },
  { label: 'Contrôle des sources',     stages: ['checks'] },
  { label: 'Enregistrement',           stages: ['storing'] },
];

export function buildStepStates(b: Pick<OnboardingBuild, 'status' | 'stage'>): StepState[] {
  if (b.status === 'succeeded') return BUILD_STEPS.map(() => 'done');
  if (b.stage === null) return BUILD_STEPS.map(() => 'pending');
  const found = BUILD_STEPS.findIndex(s => s.stages.includes(b.stage!));
  const current = found === -1 ? 0 : found;
  return BUILD_STEPS.map((_, i) => {
    if (i < current) return 'done';
    if (i > current) return 'pending';
    return b.status === 'running' ? 'current' : 'pending';
  });
}

const FAILURES = new Map<string, string>(Object.entries({
  build_not_supported:  'La rédaction n\'est pas encore disponible : réessayez plus tard.',
  time_limit_exceeded:  'La rédaction a dépassé sa durée maximale.',
  call_limit_exceeded:  'La rédaction a atteint le nombre maximal d\'appels à l\'IA.',
  download_failed:      'Le service n\'a pas pu relire vos documents.',
  checksum_mismatch:    'Un document a changé pendant son envoi.',
  document_too_large:   'Un document dépasse la taille acceptée.',
  rate_limited:         'Le service d\'IA est saturé pour le moment.',
  provider_error:       'Le service d\'IA est indisponible pour le moment.',
  model_output_invalid: 'L\'IA a renvoyé une réponse inexploitable.',
  pipeline_restarted:   'Le service a redémarré pendant la rédaction.',
  input_missing:        'Un document, le plan ou vos réponses ont disparu avant l\'envoi.',
  cancelled:            'La rédaction a été annulée.',
  corpus_too_large:     'Les documents dépassent le volume de texte accepté.',
}));

/** Échecs de notre fait : relancer n'y change rien tout de suite, nous sommes prévenus. */
const OUR_SIDE = new Set(['provider_auth', 'pipeline_invalid_error_code', 'build_invalid', 'invalid_request', 'schema_mismatch', 'internal_error']);

const NOT_COUNTED = 'Elle ne compte pas dans votre quota : vous pouvez la relancer.';

export function buildFailureMessage(code: string | null): string {
  if (code !== null && OUR_SIDE.has(code)) {
    return 'La rédaction a échoué à cause d\'un problème de notre côté. Nous sommes prévenus. Elle ne compte pas dans votre quota.';
  }
  const what = (code !== null && FAILURES.get(code)) || 'La rédaction a échoué.';
  return `${what} ${NOT_COUNTED}`;
}

/** Ce que dit le champ de commentaire de la rédaction : une remarque pour l'équipe, jamais dans la base. */
export const BUILD_COMMENT_HINT = 'Pour l\'équipe Knowdesk seulement : ce commentaire n\'entre jamais dans la base.';

// ── Paragraphes (étape 5 des retours de l'experte, 2026-11-22, voie A) ─────

/** Ce que l'écran montre d'un article : un paragraphe fait de passages qui se suivent, ou un bloc seul. */
export type BlockGroup =
  | { kind: 'paragraph'; blocks: BuiltBlock[] }
  | { kind: 'block'; block: BuiltBlock };

/** Un passage qui se réunit aux voisins : un texte des documents, sans phrase « À vérifier ». */
const joinable = (b: BuiltBlock) => b.kind === 'text' && !b.fromExpert && b.toVerify.length === 0 && b.text.trim() !== '';

/**
 * Les blocs d'un article tels que l'écran les montre : les textes des documents qui se suivent dans
 * une même partie (même intertitre, même mention de public) forment un seul paragraphe ; un
 * intertitre, un tableau, une liste, le texte de l'expert et une phrase « À vérifier » restent à part
 * et coupent le paragraphe. Aucun mot ne change ; vaut pour toute rédaction (0.1.0, 0.2.0, 0.3.0).
 */
export function groupBlocks(blocks: readonly BuiltBlock[]): BlockGroup[] {
  const out: BlockGroup[] = [];
  for (const b of blocks) {
    const last = out[out.length - 1];
    if (joinable(b) && last?.kind === 'paragraph' && last.blocks[0].audience === b.audience) {
      last.blocks.push(b);
    } else if (joinable(b)) {
      out.push({ kind: 'paragraph', blocks: [b] });
    } else {
      out.push({ kind: 'block', block: b });
    }
  }
  return out;
}
