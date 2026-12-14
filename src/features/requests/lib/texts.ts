import { TYPE_LABEL as REPORT_TYPE_LABEL } from '../../reports/lib/texts';
import type { BadgeTone } from '../../../shared/components/ui/StatusBadge';
import type { UserRole } from '../../../shared/types';
import type { QueueTab, RequestDetail, RequestEvent, RequestItem, RequestOrigin, RequestStatus, RequestType } from '../types';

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

export const TYPE_LABEL: Record<RequestType, string> = { ...REPORT_TYPE_LABEL, nouvelle_procedure: 'Nouvelle procédure' };
export const TYPE_TONE: Record<RequestType, BadgeTone> = {
  info_fausse: 'danger', info_manquante: 'warning', difficile: 'info', reponse_manquante: 'neutral', nouvelle_procedure: 'primary',
};
export const ORIGIN_LABEL: Record<RequestOrigin, string> = { conseiller: 'Conseiller', qualite: 'Qualité', formation: 'Formation' };

export const STATUS_TONE: Record<RequestStatus, BadgeTone> = {
  non_attribuee: 'warning', prise_en_charge: 'info', traitee: 'success', classee_sans_suite: 'neutral',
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
    reattribuee:         `Réattribuée à ${to} par ${who}`,
    traitee:             `Traitée par ${who}`,
    classee:             `Classée sans suite par ${who}`,
  }[e.type];
  return e.comment ? `${base} : ${e.comment}` : base;
}

/** « L'article a été modifié depuis ce signalement (version 4 signalée, version 5 en ligne). » ; null sinon. */
export function versionNotice(d: Pick<RequestDetail, 'articleVersion' | 'article'>): string | null {
  if (!d.article || d.articleVersion === null || d.article.version <= d.articleVersion) return null;
  return `L'article a été modifié depuis ce signalement (version ${d.articleVersion} signalée, version ${d.article.version} en ligne).`;
}
