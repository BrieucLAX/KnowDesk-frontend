import type { BadgeTone } from '../../../shared/components/ui/StatusBadge';
import type { UserRole } from '../../../shared/types';
import type { Assignee, CloseReason, QueueTab, RequestDetail, RequestEvent, RequestItem, RequestOrigin, RequestStatus, RequestType } from '../types';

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

/** Titre d'une demande : l'article, ou « Réponse manquante : <recherche> ». */
export function requestTitle(r: { type: RequestType; article: { title: string } | null; articleDeleted: boolean; searchQuery: string | null; customerQuestion: string | null }): string {
  if (r.type === 'reponse_manquante') return `Réponse manquante : ${r.searchQuery ?? r.customerQuestion ?? ''}`.trim();
  if (r.article) return r.article.title;
  if (r.articleDeleted) return 'Article supprimé';
  return TYPE_LABEL[r.type];
}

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

/** Une ligne de l'historique, sans la date : « Prise en charge par Sophie Martin (« Je m'en occupe ») ». */
export function eventText(e: RequestEvent): string {
  const who = e.actor?.name ?? 'un membre de l\'équipe';
  const to = e.target?.name ?? 'un membre de l\'équipe';
  const base = {
    creee:               `Créée par ${who}`,
    prise_en_charge:     `Prise en charge par ${who} (« Je m'en occupe »)`,
    remise_dans_la_file: `Remise dans la file par ${who}`,
    attribuee:           `Attribuée à ${to} par ${who}`,
    reattribuee:         `Réattribuée de ${e.source?.name ?? 'un membre de l\'équipe'} à ${to} par ${who}`,
    traitee:             `Traitée par ${who}`,
    classee:             `Classée sans suite par ${who}`,
  }[e.type];
  // KD-61 : « Clôturée par Y : Déjà corrigé » ; le message à part (`eventMessage`).
  if (e.reason) return `Clôturée par ${who} : ${REASON_LABEL[e.reason]}`;
  return e.comment ? `${base} : ${e.comment}` : base;
}

/** « L'article a été modifié depuis ce signalement (version 4 signalée, version 5 en ligne). » ; null sinon. */
export function versionNotice(d: Pick<RequestDetail, 'articleVersion' | 'article'>): string | null {
  if (!d.article || d.articleVersion === null || d.article.version <= d.articleVersion) return null;
  return `L'article a été modifié depuis ce signalement (version ${d.articleVersion} signalée, version ${d.article.version} en ligne).`;
}

/** Le message d'une clôture du lot 2, montré sous sa ligne d'historique ; null sinon. */
export const eventMessage = (e: RequestEvent) => (e.reason && e.comment ? e.comment : null);
