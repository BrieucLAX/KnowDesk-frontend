import type { BadgeTone } from '../../../shared/components/ui/StatusBadge';
import type { UserRole } from '../../../shared/types';
import type { Assignee, CloseReason, QueueFilters, QueueTab, RequestDetail, RequestEvent, RequestItem, RequestOrigin, RequestStatus, RequestType, RequeueReason } from '../types';

/**
 * Droits (KD-56, décision 1), copie de `reports.rights.ts` du back, qui les vérifie : « peut modifier
 * un article » (les rôles de `PATCH /articles/:id`) voit la file ; administrateur et responsable
 * attribuent.
 */
export const REQUEST_HANDLER_ROLES: readonly UserRole[] = ['admin', 'manager', 'reviewer'];
export const canHandleRequests = (role: UserRole | null | undefined) => !!role && REQUEST_HANDLER_ROLES.includes(role);
export const canAssignRequests = (role: UserRole | null | undefined) => role === 'admin' || role === 'manager';

export const PAGE_TITLE = 'Demandes de mise à jour';
export const NO_ACCESS = 'Vous n\'avez pas accès à cette page.';

/** Onglets : nom à l'écran et dans l'adresse (`?onglet=`). */
export const TABS: ReadonlyArray<{ id: QueueTab; label: string; slug: string }> = [
  { id: 'non_attribuees', label: 'Non attribuées', slug: 'non-attribuees' },
  { id: 'mes_demandes',   label: 'Mes demandes',   slug: 'mes-demandes' },
  { id: 'toutes',         label: 'Toutes',         slug: 'toutes' },
];
export const tabLabel = (tab: QueueTab) => TABS.find(t => t.id === tab)!.label;
export const tabOfSlug = (slug: string | null): QueueTab | null => TABS.find(t => t.slug === slug)?.id ?? null;
export const slugOf = (tab: QueueTab) => TABS.find(t => t.id === tab)!.slug;
/** Onglet par défaut : « Non attribuées » pour qui attribue, « Mes demandes » pour les autres. */
export const defaultTab = (role: UserRole | null | undefined): QueueTab => (canAssignRequests(role) ? 'non_attribuees' : 'mes_demandes');

/** Adresse de la file à un onglet et une page ; `?onglet=&page=` aussi sur le détail, pour le retour. */
export function queueSearch(tab: QueueTab, page: number): string {
  return `?onglet=${slugOf(tab)}${page > 1 ? `&page=${page}` : ''}`;
}

/** Libellés du back-office (KD-56, lot 2) ; l'extension et le formulaire du conseiller gardent les leurs. */
export const TYPE_LABEL: Record<RequestType, string> = {
  info_fausse: 'Info fausse', info_manquante: 'Il manque une info', difficile: 'Difficile à comprendre',
  reponse_manquante: 'Réponse manquante', nouvelle_procedure: 'Nouvelle procédure',
};

/** KD-61 : les trois motifs de « Clôturer sans modification », dans l'ordre de la fenêtre. */
export const CLOSE_REASONS: ReadonlyArray<{ id: CloseReason; label: string; help: string }> = [
  { id: 'deja_corrige',   label: 'Déjà corrigé',                 help: 'L\'article a été mis à jour entre-temps. Compte comme signalement traité.' },
  { id: 'article_juste',  label: 'L\'article est juste',         help: 'L\'information en ligne est correcte. Classée sans suite.' },
  { id: 'hors_perimetre', label: 'Hors du périmètre de la base', help: 'Le sujet ne relève pas de la base. Classée sans suite.' },
];
export const REASON_LABEL = Object.fromEntries(CLOSE_REASONS.map(r => [r.id, r.label])) as Record<CloseReason, string>;
export const MESSAGE_REQUIRED = 'Écrivez un message pour le conseiller.';
export const CLOSE_MESSAGE_MAX = 500;

const TEAM_NAME = { qualite: 'Qualité', formation: 'Formation', service_client: 'Service client' } as const;
/** « Camille Roux · Formation · 1 en cours » (équipe omise si vide). */
export const assigneeLabel = (a: Assignee) => [a.name, a.team && TEAM_NAME[a.team], `${a.open} en cours`].filter(Boolean).join(' · ');
/** On tape les premières lettres : du prénom, du nom ou de l'adresse, sans accents ni majuscules. */
const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
export const assigneeMatches = (a: Assignee, query: string) => {
  const q = fold(query.trim());
  return !q || fold(a.name).split(/[\s.@-]+/).some(w => w.startsWith(q)) || fold(a.name).startsWith(q);
};
export const TYPE_TONE: Record<RequestType, BadgeTone> = {
  info_fausse: 'danger', info_manquante: 'warning', difficile: 'info', reponse_manquante: 'neutral', nouvelle_procedure: 'primary',
};
export const ORIGIN_LABEL: Record<RequestOrigin, string> = { conseiller: 'Conseiller', qualite: 'Qualité', formation: 'Formation' };

export const STATUS_TONE: Record<RequestStatus, BadgeTone> = {
  non_attribuee: 'warning', prise_en_charge: 'info', traitee: 'success', classee_sans_suite: 'neutral',
};

/** Statut seul, pour le badge de « Toutes » (la personne est dans sa colonne). */
export const SHORT_STATUS: Record<RequestStatus, string> = {
  non_attribuee: 'Non attribuée', prise_en_charge: 'Prise en charge', traitee: 'Traitée', classee_sans_suite: 'Classée sans suite',
};

/** « Prise en charge par vous », « … par Sophie Martin », « Non attribuée », « Traitée », « Classée sans suite ». */
export function statusLabel(r: Pick<RequestItem, 'status' | 'assignee'>, meId: string | undefined): string {
  if (r.status === 'non_attribuee') return 'Non attribuée';
  if (r.status === 'traitee') return 'Traitée';
  if (r.status === 'classee_sans_suite') return 'Classée sans suite';
  if (!r.assignee) return 'Prise en charge';
  return r.assignee.id === meId ? 'Prise en charge par vous' : `Prise en charge par ${r.assignee.name}`;
}

/** Longueur du titre tiré de la description (KD-62). */
export const TITLE_MAX = 80;

/**
 * Le début d'un texte, coupé proprement vers `max` caractères : à la fin d'un mot, sans ponctuation
 * pendante, suivi de « … ». Le texte entier s'il tient.
 */
export function excerpt(text: string, max = TITLE_MAX): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(' ');
  const head = space >= max * 0.6 ? cut.slice(0, space) : cut;
  return `${head.replace(/[\s,;:.!?…'’«(-]+$/u, '')}…`;
}

type Titled = { type: RequestType; article: { title: string } | null; articleDeleted: boolean; searchQuery: string | null; customerQuestion: string | null; comment?: string | null };

/**
 * Titre d'une demande : l'article, « Réponse manquante : <recherche> », ou, sans article, le début de
 * la description (KD-62, corrige d04 « titre = badge »).
 */
export function requestTitle(r: Titled): string {
  if (r.type === 'reponse_manquante') return `Réponse manquante : ${r.searchQuery ?? r.customerQuestion ?? ''}`.trim();
  if (r.article) return r.article.title;
  if (r.articleDeleted) return 'Article supprimé';
  if (r.comment?.trim()) return excerpt(r.comment);
  return TYPE_LABEL[r.type];
}

/** Le titre est-il le début de la description ? (la ligne ne la répète pas alors). */
export const titleIsDescription = (r: Titled) => r.type !== 'reponse_manquante' && !r.article && !r.articleDeleted && !!r.comment?.trim();

const DAY = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' });
const DAY_YEAR = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Paris' });
const TIME = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
const hours = (d: Date) => TIME.format(d).replace(':', ' h ');

/** « 27 nov. » (l'année seulement si ce n'est pas celle de `now`). */
export function shortDate(iso: string, now = new Date()): string {
  const d = new Date(iso);
  return (d.getFullYear() === now.getFullYear() ? DAY : DAY_YEAR).format(d);
}
/** « 27 nov., 11 h 40 » (historique). */
export const dayAndTime = (iso: string, now = new Date()) => `${shortDate(iso, now)}, ${hours(new Date(iso))}`;
/** « 27 nov. 2026 à 11 h 37 » (en-tête du détail). */
export const fullDateTime = (iso: string) => `${DAY_YEAR.format(new Date(iso))} à ${hours(new Date(iso))}`;

/**
 * Une ligne de l'historique, sans la date : « Prise en charge par Sophie Martin (« Je m'en occupe ») ».
 * KD-62 : une demande du back-office dit son origine (« Créée par Camille Roux (Formation) ») ;
 * attribuée à la création, « Attribuée à Sophie Martin » (par l'auteur), ou « … à Julien Petit » s'il
 * se l'est attribuée lui-même.
 */
export function eventText(e: RequestEvent, origin: RequestOrigin = 'conseiller'): string {
  const who = e.actor?.name ?? 'un membre de l\'équipe';
  const to = e.target?.name ?? 'un membre de l\'équipe';
  const self = e.type === 'attribuee' && !!e.actor && e.actor.id === e.target?.id;
  const base = {
    creee:               origin === 'conseiller' ? `Créée par ${who}` : `Créée par ${who} (${ORIGIN_LABEL[origin]})`,
    prise_en_charge:     `Prise en charge par ${who} (« Je m'en occupe »)`,
    remise_dans_la_file: `Remise dans la file par ${who}`,
    attribuee:           self ? `Attribuée à ${to}` : `Attribuée à ${to} par ${who}`,
    reattribuee:         `Réattribuée de ${e.source?.name ?? 'un membre de l\'équipe'} à ${to} par ${who}`,
    traitee:             `Traitée par ${who}`,
    classee:             `Classée sans suite par ${who}`,
  }[e.type];
  // KD-61 : « Clôturée par Y : Déjà corrigé » ; le message à part (`eventMessage`).
  if (e.reason) return `Clôturée par ${who} : ${REASON_LABEL[e.reason]}`;
  // KD-63 : revenue seule dans la file ; le nom est celui de la personne d'avant (e-mail sans nom).
  if (e.type === 'remise_dans_la_file' && e.requeueReason) return requeueText(e.requeueReason, e.source?.name ?? 'un membre de l\'équipe');
  return e.comment ? `${base} : ${e.comment}` : base;
}

/** KD-63 : « Remise dans la file : compte de Thomas Girard désactivé », etc. */
export function requeueText(reason: RequeueReason, name: string): string {
  return `Remise dans la file : ${{
    desactive: `compte de ${name} désactivé`,
    retire:    `${name} retiré de l'organisation`,
    droits:    `${name} n'a plus le droit de modifier les articles`,
    supprime:  'compte supprimé',
  }[reason]}`;
}

/** « L'article a été modifié depuis ce signalement (version 4 signalée, version 5 en ligne). » ; null sinon. */
export function versionNotice(d: Pick<RequestDetail, 'articleVersion' | 'article'>): string | null {
  if (!d.article || d.articleVersion === null || d.article.version <= d.articleVersion) return null;
  return `L'article a été modifié depuis ce signalement (version ${d.articleVersion} signalée, version ${d.article.version} en ligne).`;
}

/** Le message d'une clôture du lot 2, montré sous sa ligne d'historique ; null sinon. */
export const eventMessage = (e: RequestEvent) => (e.reason && e.comment ? e.comment : null);

/* ── KD-62 : « Nouvelle demande » ─────────────────────────────────────────────────────────────── */

/** Les 4 types qu'on choisit dans le back-office, dans l'ordre du formulaire (« Réponse manquante » : conseillers seulement). */
export const NEW_REQUEST_TYPES: ReadonlyArray<Exclude<RequestType, 'reponse_manquante'>> = ['nouvelle_procedure', 'info_fausse', 'info_manquante', 'difficile'];
export const DESCRIPTION_MAX = 2000;
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_EXTENSIONS = ['pdf', 'doc', 'docx'] as const;
export const ATTACHMENT_ACCEPT = '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Messages sous les champs (les mêmes que le back). */
export const FORM_ERRORS = {
  type:        'Choisissez un type.',
  description: 'Décrivez la demande.',
  origin:      'Choisissez une origine.',
  file:        'Fichier refusé : PDF ou Word, 10 Mo au maximum.',
} as const;
export const ARTICLE_HELP = 'Laissez vide si la demande touche plusieurs articles ou un nouveau sujet.';
export const FILE_HELP = 'Un fichier PDF ou Word, 10 Mo au maximum.';

/** Le champ du formulaire concerné par un refus du back (code d'erreur → champ). */
export const FIELD_OF_CODE: Record<string, 'type' | 'article' | 'description' | 'file' | 'assignee' | 'origin'> = {
  REQUEST_TYPE_INVALID: 'type', REQUEST_ARTICLE_INVALID: 'article', REQUEST_DESCRIPTION_INVALID: 'description',
  REQUEST_FILE_REFUSED: 'file', REQUEST_ASSIGNEE_INVALID: 'assignee', REQUEST_ORIGIN_INVALID: 'origin',
};

/** Premier contrôle dans le navigateur (le back vérifie en plus le type réel) : extension et taille. */
export function fileAccepted(file: { name: string; size: number }): boolean {
  const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : '';
  return (ATTACHMENT_EXTENSIONS as readonly string[]).includes(ext) && file.size > 0 && file.size <= ATTACHMENT_MAX_BYTES;
}

/** « 245 Ko », « 1,2 Mo ». */
export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
}

const DAY_LONG = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
/** Durée de conservation après la clôture : celle du back (`REQUEST_ATTACHMENT_RETENTION_DAYS`). */
export const ATTACHMENT_RETENTION_DAYS = 90;
export const erasedText = (iso: string) =>
  `Pièce jointe effacée le ${DAY_LONG.format(new Date(iso))} (conservation de ${ATTACHMENT_RETENTION_DAYS} jours après la clôture).`;

/* ── KD-64 : filtres ─────────────────────────────────────────────────────────────────────────── */

export const ORIGIN_FILTERS: ReadonlyArray<{ id: RequestOrigin; label: string }> = [
  { id: 'conseiller', label: 'Conseiller' }, { id: 'qualite', label: 'Qualité' }, { id: 'formation', label: 'Formation' },
];
export const TYPE_FILTERS: ReadonlyArray<RequestType> = ['info_fausse', 'info_manquante', 'difficile', 'reponse_manquante', 'nouvelle_procedure'];
export const NO_CATEGORY = 'none';
export const NO_MATCH = 'Aucune demande ne correspond à ces filtres.';

export const CATEGORY_MAX = 25;
/** 25 caractères au total, « … » compris, comme l'extension (`shortCategory`). */
export const shortCategory = (name: string) => (name.length > CATEGORY_MAX ? `${name.slice(0, CATEGORY_MAX - 1).trimEnd()}…` : name);

export const hasFilters = (f: QueueFilters) => !!(f.origin || f.type || f.category);

/** Les filtres restent pendant la session du navigateur (onglets, détail, retour). */
const FILTERS_KEY = 'knowdesk.requests.filters';
export function readFilters(): QueueFilters {
  try {
    const raw = JSON.parse(sessionStorage.getItem(FILTERS_KEY) ?? '{}') as Record<string, unknown>;
    const out: QueueFilters = {};
    if (ORIGIN_FILTERS.some(o => o.id === raw.origin)) out.origin = raw.origin as RequestOrigin;
    if (TYPE_FILTERS.includes(raw.type as RequestType)) out.type = raw.type as RequestType;
    if (typeof raw.category === 'string' && raw.category) out.category = raw.category;
    return out;
  } catch {
    return {};
  }
}
export function saveFilters(f: QueueFilters): void {
  try {
    if (hasFilters(f)) sessionStorage.setItem(FILTERS_KEY, JSON.stringify(f));
    else sessionStorage.removeItem(FILTERS_KEY);
  } catch { /* stockage indisponible : les filtres valent pour cet écran seulement */ }
}

/** Les catégories en liste, dans l'ordre de l'arbre ; `depth` pour le retrait des sous-catégories. */
export function flattenCategories<C extends { id: string; name: string; children?: C[] }>(tree: readonly C[], depth = 0): Array<{ id: string; name: string; depth: number }> {
  return tree.flatMap(c => [{ id: c.id, name: c.name, depth }, ...flattenCategories(c.children ?? [], depth + 1)]);
}
