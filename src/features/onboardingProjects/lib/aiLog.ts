/**
 * KD-68 (fiabilité des appels à l'IA) : le journal d'une tâche qui appelle l'IA (analyse, plan,
 * rédaction, correction, mises à jour), tel que le back le rend (`GET …/projects/:id/ai-log/:taskId`),
 * dit en français simple, horodaté, sans jargon. Les codes techniques (code HTTP, classe d'erreur,
 * identifiant de la tâche) ne sont rendus par le back qu'au superadmin : l'écran les montre quand ils
 * sont là, sans rien décider.
 */

export type AiLogCause =
  | 'provider_outage' | 'network' | 'rate_limited'
  | 'image_format' | 'image_damaged' | 'image_too_large' | 'image_refused' | 'output_invalid';

export interface AiLogEvent {
  at:           string;
  stage:        string | null;
  step:         string;
  kind:         'retry_scheduled' | 'retry_succeeded' | 'gave_up' | 'image_skipped' | string;
  cause:        AiLogCause | string;
  attempt:      number | null;
  delaySeconds: number | null;
  timeLimit:    boolean;
  document:     string | null;
  image:        string | null;
  location:     string | null;
  /** `passages_not_placed` : les lignes du document placées nulle part. */
  count?:       number | null;
  /** Superadmin seulement. */
  httpStatus?:  number | null;
  errorClass?:  string | null;
}

export interface AiRetry {
  step:         string;
  cause:        AiLogCause | string;
  attempt:      number;
  delaySeconds: number;
  retryAt:      string;
}

export interface AiLog {
  /** Superadmin seulement. */
  taskId:  string | null;
  task:    'analysis' | 'plan' | 'build' | 'correction' | 'updates' | null;
  events:  AiLogEvent[];
  omitted: number;
  retry:   AiRetry | null;
}

export const EMPTY_AI_LOG: AiLog = { taskId: null, task: null, events: [], omitted: 0, retry: null };

/** Relecture du journal pendant une tâche en cours (même rythme que l'état des tâches). */
export const AI_LOG_POLL_MS = 5000;

/** La sous-étape, d'après l'appel (identifiant de la consigne du pipeline). */
const STEP_LABEL: Record<string, string> = {
  describe_image:       'Lecture des images',
  transcribe_table:     'Lecture des tableaux',
  lecture_globale:      'Lecture d\'ensemble des documents',
  extraction_valeurs:   'Relevé des montants et des dates',
  questions_cartes:     'Rédaction des questions',
  plan_sujets:          'Proposition des catégories et des articles',
  plan_complement:      'Placement des passages restants',
  plan_suggestions:     'Suggestions d\'articles',
  redaction_sujet:      'Rédaction des articles',
  redaction_correction: 'Correction de la base',
  redaction_chapitre:   'Rédaction d\'un nouveau chapitre',
  redaction_reponse:    'Rédaction d\'une réponse saisie',
  classify_document:    'Classement des documents',
  prefill_context:      'Préparation du contexte métier',
  base_import_decoupe:  'Découpe de la base',
};

export function stepLabel(step: string): string {
  return STEP_LABEL[step] ?? 'Appel à l\'IA';
}

/** Ce qui s'est passé, dit à l'utilisateur. */
const CAUSE_TEXT: Record<string, string> = {
  provider_outage: 'Mistral n\'a pas répondu (panne de leur côté)',
  network:         'la connexion avec Mistral a été coupée (de leur côté ou sur le réseau)',
  rate_limited:    'Mistral a reçu trop de demandes en même temps',
  output_invalid:  'la réponse de Mistral était inexploitable',
  image_refused:   'Mistral a refusé de lire l\'image',
};

/** KD-68, suite (Q2 du PO) : ce que le code a gardé quand la réponse de Mistral était inexploitable. */
const KEPT_TEXT: Record<string, string> = {
  questions_cartes:     'les questions gardent leur texte par défaut.',
  prefill_context:      'la fiche n\'a pas été pré-remplie : complétez-la vous-même.',
  redaction_correction: 'un article de votre base est resté tel quel, sans la mise à jour prévue.',
  redaction_reponse:    'votre réponse est reprise telle que vous l\'avez saisie.',
};

const IMAGE_REASON: Record<string, string> = {
  image_format:    'format non pris en charge',
  image_damaged:   'fichier abîmé',
  image_too_large: 'image trop lourde',
  image_refused:   'image refusée par Mistral',
  output_invalid:  'la réponse de Mistral pour cette image était inexploitable',
};

/** « 30 s », « 1 min », « 2 min », « 1 min 30 s ». */
export function delayText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return rest === 0 ? `${m} min` : `${m} min ${rest} s`;
}

/** « 20 h 45 », heure de Paris. */
export function clockText(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })
    .formatToParts(date);
  const hour = parts.find(p => p.type === 'hour')?.value ?? '';
  const minute = parts.find(p => p.type === 'minute')?.value ?? '';
  return `${hour} h ${minute}`;
}

const nth = (n: number) => (n === 1 ? '1er' : `${n}e`);

/** Une ligne du journal, sans l'heure. */
export function eventText(e: AiLogEvent): string {
  // Un appel qui porte sur un endroit d'un document (un tableau d'un PDF) le dit.
  const where = e.kind !== 'image_skipped' && e.document
    ? ` (${[e.document, e.location].filter(Boolean).join(', ')})` : '';
  const label = `${stepLabel(e.step)}${where}`;
  const cause = CAUSE_TEXT[e.cause] ?? 'Mistral n\'a pas répondu';
  switch (e.kind) {
    case 'retry_scheduled':
      return `${label} : ${cause}. Nouvel essai dans ${delayText(e.delaySeconds ?? 0)}.`;
    case 'retry_succeeded':
      return `${label} : réussi au ${nth(e.attempt ?? 2)} essai.`;
    case 'gave_up':
      return e.timeLimit
        ? `${label} : ${cause}. Arrêt après ${e.attempt ?? 1} essai${(e.attempt ?? 1) > 1 ? 's' : ''} : la durée maximale de la tâche ne laissait pas le temps d'un nouvel essai.`
        : `${label} : ${cause}. Échec après ${e.attempt ?? 1} essai${(e.attempt ?? 1) > 1 ? 's' : ''}.`;
    case 'kept_original': {
      const essais = (e.attempt ?? 1) > 1 ? ` (${e.attempt} essais)` : '';
      return `${stepLabel(e.step)} : la réponse de Mistral était inexploitable${essais}. Rien n'est perdu : ${KEPT_TEXT[e.step] ?? 'le contenu d\'origine est gardé.'}`;
    }
    case 'passages_not_placed': {
      const n = e.count ?? 0;
      const passages = n > 1 ? `${n} passages` : '1 passage';
      return `${stepLabel(e.step)} : ${passages} de « ${e.document ?? 'un document'} » ${n > 1 ? 'n\'ont été placés' : 'n\'a été placé'} dans aucun article (Mistral ne ${n > 1 ? 'les a' : 'l\'a'} pas repris). ${n > 1 ? 'Ils ne figurent' : 'Il ne figure'} pas dans les mises à jour.`;
    }
    case 'image_skipped': {
      const where = [e.document, e.location].filter(Boolean).join(', ');
      const name = e.image ?? 'Une image';
      return `${name}${where ? ` (${where})` : ''} n'a pas pu être lue : ${IMAGE_REASON[e.cause] ?? 'image illisible'}. Elle a été ignorée, la suite a continué.`;
    }
    default:
      return `${label} : incident lors d'un appel à l'IA.`;
  }
}

/** Codes techniques d'une ligne : rendus par le back au superadmin seulement. */
export function technicalText(e: AiLogEvent): string | null {
  const parts = [
    e.httpStatus != null ? `HTTP ${e.httpStatus}` : null,
    e.errorClass ? e.errorClass : null,
  ].filter((p): p is string => p !== null);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** La fin d'une tâche en échec à cause de l'IA, dite en clair. */
const FAILURE_TEXT: Record<string, string> = {
  provider_error:       'Mistral est resté indisponible après tous les essais (panne de leur côté).',
  rate_limited:         'Mistral a refusé trop de demandes, même après plusieurs essais.',
  model_output_invalid: 'la réponse de Mistral était inexploitable.',
  time_limit_exceeded:  'la durée maximale de la tâche a été atteinte.',
  call_limit_exceeded:  'le nombre maximal d\'appels à l\'IA a été atteint.',
};

export interface AiLogLine {
  key:        string;
  time:       string;
  text:       string;
  technical:  string | null;
  tone:       'info' | 'success' | 'warning' | 'danger';
}

/**
 * Les lignes du journal, dans l'ordre. En échec, une dernière ligne dit l'arrêt (son code, et
 * l'heure de fin quand elle est connue).
 */
export function aiLogLines(log: AiLog, end?: { errorCode: string | null; finishedAt: string | null } | null): AiLogLine[] {
  const lines: AiLogLine[] = log.events.map((e, i) => ({
    key:       `${i}`,
    time:      clockText(e.at),
    text:      eventText(e),
    technical: technicalText(e),
    tone:      e.kind === 'retry_succeeded' ? 'success'
      : e.kind === 'gave_up' ? 'danger'
      : e.kind === 'image_skipped' || e.kind === 'kept_original' || e.kind === 'passages_not_placed' ? 'warning' : 'info',
  }));
  if (end?.errorCode) {
    lines.push({
      key:       'end',
      time:      end.finishedAt ? clockText(end.finishedAt) : '',
      text:      `Arrêt : ${FAILURE_TEXT[end.errorCode] ?? 'la tâche n\'a pas abouti.'}`,
      technical: log.taskId ? end.errorCode : null,
      tone:      'danger',
    });
  }
  return lines;
}

/**
 * « Voir le détail » : en échec toujours ; en cours ou réussie, s'il s'est passé quelque chose
 * (un essai de plus, une image ignorée). Rien s'il ne s'est rien passé.
 */
export function showsDetail(log: AiLog, status: string): boolean {
  return status === 'failed' || log.events.length > 0;
}

/** Le bandeau d'attente : « Mistral ne répond pas, nouvel essai dans 30 s ». Null sans attente. */
export function retryText(retry: AiRetry | null, now: number): string | null {
  if (!retry) return null;
  const left = Math.max(0, Math.ceil((new Date(retry.retryAt).getTime() - now) / 1000));
  const when = left === 0 ? 'nouvel essai en cours' : `nouvel essai dans ${delayText(left)}`;
  const head = retry.cause === 'rate_limited' ? 'Mistral est très sollicité'
    : retry.cause === 'network' ? 'La connexion avec Mistral a été coupée'
    : 'Mistral ne répond pas';
  return `${head}, ${when} (${stepLabel(retry.step).toLowerCase()}, ${nth(retry.attempt)} essai).`;
}
