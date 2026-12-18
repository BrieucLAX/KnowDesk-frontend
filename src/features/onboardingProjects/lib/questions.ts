/**
 * Étape 3 « Questions » (lot 3, US 3.1 à 3.4, maquettes Carte et Changer ; audit 0.17.0). L'écran
 * lit les questions telles que le back les rend (`GET …/questions`) et ne décide rien : ni statut,
 * ni règle, ni progression (le back compte, `summary`). Ici : les types, les libellés de
 * l'interface (génériques, règle transverse 3) et les phrases imposées par les US.
 */

import { formatDocumentDate } from './documents';

/** Audits à questions : une analyse plus ancienne se consulte avec l'affichage d'avant, en lecture
 * seule. 0.17.0 (lot 3) et 0.18.0 (lot « contrat d'analyse commun » : une question « incomplet » peut
 * proposer la valeur que ses documents donnent, et une réponse à préciser revient avec son texte). */
export const QUESTIONS_AUDIT_SCHEMAS: readonly string[] = ['0.17.0', '0.18.0'];
export const isQuestionsAudit = (version: string): boolean => QUESTIONS_AUDIT_SCHEMAS.includes(version);

export type QuestionType = 'contradiction' | 'sans_date' | 'erreur_probable' | 'incomplet';
export type SettledCategory = 'remplace_plus_recent' | 'remplace_prioritaire';
export type QuestionCategory = QuestionType | SettledCategory;
export type QuestionStatus = 'a_repondre' | 'reglee_auto' | 'repondue';
/**
 * KD-1 lot 2 (e-mails internes, type « Communications internes ») : `annonce_email` (réglée, un e-mail
 * plus récent annonce clairement un changement), `annonce_a_confirmer` (à répondre, un e-mail plus
 * récent donne une autre valeur sans l'annoncer), `message_cite` (à répondre, l'information n'est que
 * dans un message cité ou transféré), `dernier_message` (réglée, le dernier message d'un fil l'emporte
 * sur ceux qu'il cite).
 */
export type RuleKind =
  | 'priorite_type' | 'plus_recent' | 'demander' | 'date_manquante' | 'meme_date'
  | 'annonce_email' | 'annonce_a_confirmer' | 'message_cite' | 'dernier_message';

export interface QuestionQuote {
  documentId:   string;
  documentName: string;
  location:     string | null;
  excerpt:      string;
  imageId:      string | null;
  /** KD-20, lot 3a (parcours 3) : un passage de la base importée ; `documentName` nomme l'article. */
  fromBase?:    boolean;
}

export interface QuestionValue {
  id:           string;
  label:        string;
  documentId:   string;
  documentName: string;
  documentType: string | null;
  /** « AAAA-MM-JJ » : la date du document, celle de l'utilisateur sinon celle trouvée. */
  date:         string | null;
  quotes:       QuestionQuote[];
  /**
   * KD-20, lot 3a (parcours 3) : la valeur vient de la base importée ; `documentName` nomme son
   * article (« article « Tarifs 2026 » de votre base »), jamais un fichier, et elle n'a pas de date.
   */
  fromBase?:    boolean;
}

/** KD-1 lot 2 : l'annonce d'un changement par un e-mail interne (règle `annonce_email`). */
export interface RuleAnnouncement {
  documentId:  string;
  /** « AAAA-MM-JJ » : date d'envoi de l'e-mail ; null quand l'e-mail l'emporte par son rang sans date (finitions de KD-1). */
  sentOn:      string | null;
  /** La phrase de l'annonce, mot pour mot. */
  quote:       string;
  /** « AAAA-MM-JJ » : date d'effet à venir ; null, le changement vaut dès l'envoi. */
  effectiveOn: string | null;
}

export interface QuestionRule {
  kind:                  RuleKind;
  documentType:          string;
  documentTypeName:      string;
  otherDocumentType:     string | null;
  otherDocumentTypeName: string | null;
  /** KD-1 lot 2 : seulement pour `annonce_email` ; null ailleurs, absent d'un back plus ancien. */
  announcement?:         RuleAnnouncement | null;
}

export type QuestionAnswer = { kind: 'value'; valueId: string } | { kind: 'text'; text: string };

export interface Question {
  id:            string;
  key:           string;
  cardId:        string;
  type:          QuestionType;
  category:      QuestionCategory;
  status:        QuestionStatus;
  initialStatus: 'a_repondre' | 'reglee_auto';
  required:      boolean;
  title:         string;
  question:      string;
  example:       string | null;
  /**
   * Les réponses à cliquer : les valeurs en désaccord d'une contradiction ; pour une information
   * incomplète, la valeur que les documents donnent (même forme, réponse `{ kind: 'value' }`), proposée
   * en plus du champ libre. Vide : seulement le champ (et `contextQuotes`).
   */
  values:        QuestionValue[];
  contextQuotes: QuestionQuote[];
  freeTextAction: 'other_answer' | 'complete';
  rule:          QuestionRule | null;
  resolution:    { retainedValueId: string; discardedValueIds: string[] } | null;
  sameRuleQuestionIds: string[];
  answer:        QuestionAnswer | null;
  answerOrigin:  'knowdesk' | 'utilisateur' | null;
  answeredAt:    string | null;
  documentIds:   string[];
  /**
   * Lot « contrat d'analyse commun » : une réponse qui ne faisait que désigner un document que
   * KnowDesk n'a pas reconnu avec certitude ; la question est revenue en attente. Son texte est
   * remis dans le champ libre, avec le message du back. Absent d'un back plus ancien.
   */
  unclearAnswer?: { text: string; message: string } | null;
}

export interface QuestionsSummary {
  settled:      number;
  waiting:      number;
  answered:     number;
  requiredLeft: number;
  userAnswers:  number;
}

export interface QuestionsState {
  analysisId:    string;
  schemaVersion: string;
  arbitrable:    boolean;
  summary:       QuestionsSummary;
  questions:     Question[];
}

// ── Catégories (US 3.1) ──────────────────────────────────────

export const WAITING_CATEGORIES: ReadonlyArray<{ id: QuestionType; label: string; tag: string }> = [
  { id: 'contradiction',   label: 'Contradictions',            tag: 'Contradiction' },
  { id: 'sans_date',       label: 'Documents sans date',       tag: 'Document sans date' },
  { id: 'erreur_probable', label: 'Erreurs probables',         tag: 'Erreur probable' },
  { id: 'incomplet',       label: 'Informations incomplètes',  tag: 'Information incomplète' },
];
export const SETTLED_CATEGORIES: ReadonlyArray<{ id: SettledCategory; label: string }> = [
  { id: 'remplace_plus_recent', label: 'Remplacé par une information plus récente' },
  { id: 'remplace_prioritaire', label: 'Remplacé par une information prioritaire' },
];
export const SETTLED_LABEL: Record<SettledCategory, string> =
  Object.fromEntries(SETTLED_CATEGORIES.map(c => [c.id, c.label])) as Record<SettledCategory, string>;
export const TYPE_TAG: Record<QuestionType, string> =
  Object.fromEntries(WAITING_CATEGORIES.map(c => [c.id, c.tag])) as Record<QuestionType, string>;

/** Une question qui attendait une réponse (statut d'origine) ; les autres sont réglées par KnowDesk. */
export const isWaiting = (q: Question) => q.initialStatus === 'a_repondre';
export const isAnswered = (q: Question) => q.status === 'repondue';

export interface CategoryGroup {
  id:        QuestionCategory;
  label:     string;
  questions: Question[];
  /** « 1 / 7 » pour une catégorie à répondre ; le nombre seul pour une catégorie réglée. */
  meta:      string;
}

export function waitingGroups(questions: Question[]): CategoryGroup[] {
  return WAITING_CATEGORIES
    .map(c => {
      const list = questions.filter(q => isWaiting(q) && q.category === c.id);
      return { id: c.id, label: c.label, questions: list, meta: `${list.filter(isAnswered).length} / ${list.length}` };
    })
    .filter(g => g.questions.length > 0);
}

export function settledGroups(questions: Question[]): CategoryGroup[] {
  return SETTLED_CATEGORIES
    .map(c => {
      const list = questions.filter(q => !isWaiting(q) && q.category === c.id);
      return { id: c.id, label: c.label, questions: list, meta: String(list.length) };
    })
    .filter(g => g.questions.length > 0);
}

/** L'ordre de lecture : les questions à répondre par catégorie, puis les réglées. */
export function orderedQuestions(questions: Question[]): Question[] {
  return [...waitingGroups(questions), ...settledGroups(questions)].flatMap(g => g.questions);
}

/** La question à ouvrir d'abord : la première sans réponse, sinon la première. */
export function firstQuestion(questions: Question[]): Question | null {
  const ordered = orderedQuestions(questions);
  return ordered.find(q => isWaiting(q) && !isAnswered(q)) ?? ordered[0] ?? null;
}

// ── Phrases (US 3.1 à 3.4) ───────────────────────────────────

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** En-tête de l'étape (US 3.1). */
export function questionsLead(s: Pick<QuestionsSummary, 'settled' | 'waiting'>): string {
  const settled = `Vos règles ont réglé ${plural(s.settled, 'question', 'questions')} automatiquement.`;
  const waiting = s.waiting === 0
    ? 'Aucune n\'attend votre réponse.'
    : `${s.waiting} ${s.waiting > 1 ? 'attendent' : 'attend'} votre réponse.`;
  return `${settled} ${waiting}`;
}

/** « N réponses sur M » (US 3.1) : seulement les questions qui attendaient une réponse. */
export function progressLabel(s: Pick<QuestionsSummary, 'answered' | 'waiting'>): string {
  return `${s.answered} ${s.answered > 1 ? 'réponses' : 'réponse'} sur ${s.waiting}`;
}

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** « mars 2026 » : la date d'un document, comme la maquette la montre. */
export function documentDate(iso: string | null): string | null {
  if (!iso) return null;
  const [y, m] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** Le nom d'un document en tête de ligne : « Article « Tarifs 2026 » de votre base ». */
export const sourceName = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1);

/** La légende d'un extrait : son document (l'article, pour la base) et son emplacement. */
export function quoteCaption(q: Pick<QuestionQuote, 'documentName' | 'location' | 'fromBase'>): string {
  const name = q.fromBase ? sourceName(q.documentName) : q.documentName;
  return q.location ? `${name} · ${q.location}` : name;
}

/** Le nom d'un document dans une phrase : « l'article « Tarifs 2026 » de votre base ». */
const inSentence = (v: Pick<QuestionValue, 'documentName' | 'fromBase'>): string =>
  v.fromBase && v.documentName.startsWith('article') ? `l'${v.documentName}` : v.documentName;

/** « Procédure réclamations · mars 2026 » sous une valeur ; une valeur de la base n'a que son article. */
export function valueSource(v: Pick<QuestionValue, 'documentName' | 'date' | 'fromBase'>): string {
  if (v.fromBase) return sourceName(v.documentName);
  const when = documentDate(v.date);
  return when ? `${v.documentName} · ${when}` : `${v.documentName} · sans date`;
}

/**
 * Finitions de KD-1 : un e-mail interne est-il plus récent que les autres documents de la question ?
 * Seulement si toutes les dates sont connues et que celle d'un e-mail interne dépasse les autres.
 */
function emailIsMoreRecent(values: Pick<QuestionValue, 'documentType' | 'date'>[]): boolean {
  const emails = values.filter(v => v.documentType === 'communications_internes');
  const others = values.filter(v => v.documentType !== 'communications_internes');
  if (emails.length === 0 || values.some(v => !v.date)) return false;
  if (others.length === 0) return true; // deux e-mails internes : le plus récent est nommé tel
  const newest = emails.map(v => v.date!).sort().reverse()[0];
  return others.every(v => v.date! < newest);
}

/** La ligne qui rappelle la règle de l'étape 2 qui a conduit à la question (US 3.2). */
export function ruleLine(q: Pick<Question, 'rule' | 'status'> & { values?: Pick<QuestionValue, 'documentType' | 'date'>[] }): string | null {
  const r = q.rule;
  if (!r) return null;
  switch (r.kind) {
    case 'demander':
      return `${r.documentTypeName} · pour ce type de document, vous avez choisi « Me demander à chaque fois »`;
    case 'date_manquante':
      return `${r.documentTypeName} · pour ce type de document, vous avez choisi « Le plus récent fait foi », mais un des documents n'a pas de date`;
    case 'meme_date':
      return `${r.documentTypeName} · pour ce type de document, vous avez choisi « Le plus récent fait foi », mais les documents portent la même date`;
    case 'annonce_a_confirmer':
      // Finitions de KD-1 : « plus récent » seulement quand c'est vrai (une date peut manquer, la base
      // n'en a pas, et l'e-mail peut être plus ancien qu'un document classé après lui).
      return emailIsMoreRecent(q.values ?? [])
        ? 'Un e-mail plus récent donne une autre information, sans annoncer clairement un changement.'
        : 'Un e-mail interne donne une autre information, sans annoncer clairement un changement.';
    case 'message_cite':
      return 'Cette information n\'est que dans un message cité ou transféré d\'un e-mail : elle ne remplace rien d\'office.';
    default:
      return null;
  }
}

/** Le nom du type de la base importée dans un projet du parcours 3 (back, `BASE_TYPE_NAME`). */
export const BASE_TYPE_NAME = 'Votre base existante';

/** « Règle appliquée : … » d'une question réglée (US 3.3). */
export function ruleApplied(q: Question): string | null {
  const r = q.rule;
  if (!r) return null;
  if (r.kind === 'priorite_type') {
    // KD-20, lot 3a (parcours 3) : « Votre base existante » est un seul document, pas une catégorie.
    if (r.documentType === 'base_faq' && r.documentTypeName === BASE_TYPE_NAME) {
      return `votre base existante est prioritaire sur les ${r.otherDocumentTypeName}.`;
    }
    if (r.otherDocumentType === 'base_faq' && r.otherDocumentTypeName === BASE_TYPE_NAME) {
      return `les ${r.documentTypeName} sont prioritaires sur votre base existante.`;
    }
    return `les ${r.documentTypeName} sont prioritaires sur les ${r.otherDocumentTypeName}.`;
  }
  if (r.kind === 'plus_recent') return `pour les ${r.documentTypeName}, vous avez choisi « Le plus récent fait foi ».`;
  if (r.kind === 'annonce_email') return 'un e-mail interne qui annonce clairement un changement l\'emporte s\'il est plus récent.';
  if (r.kind === 'dernier_message') return 'dans un même fil d\'e-mails, le dernier message l\'emporte sur les messages qu\'il cite.';
  return null;
}

/**
 * KD-1 : l'annonce d'une question réglée par un e-mail interne (`annonce_email`, ou `priorite_type`
 * quand l'e-mail l'emporte par son rang en annonçant clairement le changement), telle que la fiche la
 * montre : la date d'envoi si elle est connue, la phrase mot pour mot, et la date d'effet si elle est à
 * venir. null sans `announcement`.
 */
export function announcementLines(q: Pick<Question, 'rule'>): { sent: string; quote: string; effective: string | null } | null {
  const a = q.rule && (q.rule.kind === 'annonce_email' || q.rule.kind === 'priorite_type') ? q.rule.announcement : null;
  if (!a) return null;
  return {
    sent:      a.sentOn ? `Changement annoncé par e-mail le ${formatDocumentDate(a.sentOn)}` : 'Changement annoncé par e-mail',
    quote:     `« ${a.quote} »`,
    effective: a.effectiveOn
      ? `S'applique à partir du ${formatDocumentDate(a.effectiveOn)} ; la valeur actuelle reste écrite jusque-là.`
      : null,
  };
}

export const retainedValue = (q: Question): QuestionValue | null =>
  q.values.find(v => v.id === q.resolution?.retainedValueId) ?? null;
export const discardedValues = (q: Question): QuestionValue[] =>
  q.values.filter(v => q.resolution?.discardedValueIds.includes(v.id));

/** Le rappel de la décision, sur « Changer la réponse » (US 3.3). */
export function decisionReminder(q: Question): string {
  const kept = retainedValue(q);
  const set = discardedValues(q);
  const others = set.map(inSentence).join(', ');
  const recent = q.rule?.kind === 'plus_recent' || q.rule?.kind === 'annonce_email' || q.rule?.kind === 'dernier_message';
  const why = recent ? 'plus récent que' : 'prioritaire sur';
  return `KnowDesk a retenu ${kept ? inSentence(kept) : 'un document'}, ${why} ${others || 'les autres documents'}. `
    + 'Choisissez une autre réponse si cette règle ne s\'applique pas ici.';
}

export const OTHER_ANSWER_LABEL = 'Autre réponse, ou réponses différentes selon les cas';
export const OTHER_ANSWER_HELP = 'Indiquez la réponse à retenir. Si elle dépend de la situation, précisez chaque cas et la réponse qui s\'y applique.';

/** La confirmation de US 3.4, mot pour mot. */
export function rulesConfirmText(n: number): string {
  return `Vous avez déjà répondu à ${plural(n, 'question', 'questions')}. Si vous modifiez votre contexte métier, `
    + 'l\'analyse sera relancée et ces réponses seront effacées.';
}

/** Le texte d'une réponse, tel que la fiche le rappelle. */
export function answerText(q: Question): string | null {
  if (!q.answer) return null;
  if (q.answer.kind === 'text') return q.answer.text;
  const id = q.answer.valueId;
  return q.values.find(v => v.id === id)?.label ?? null;
}

/**
 * Ce qui est « traité de la même façon » (US 3.3) : les documents écartés des questions sœurs qui ne
 * sont pas déjà ceux de cette question ; à défaut (même document), les questions sœurs par leur titre.
 */
export function sameRuleDocuments(q: Question, all: Question[]): string[] {
  const siblings = all.filter(o => q.sameRuleQuestionIds.includes(o.id));
  const mine = new Set(discardedValues(q).map(v => v.documentName));
  const names = [...new Set(siblings.flatMap(o => discardedValues(o).map(v => v.documentName)))].filter(n => !mine.has(n));
  return names.length > 0 ? names : siblings.map(o => `« ${o.title} »`);
}

export const requiredLeftLabel = (n: number): string =>
  n === 1 ? '1 question obligatoire attend votre réponse.' : `${n} questions obligatoires attendent votre réponse.`;
