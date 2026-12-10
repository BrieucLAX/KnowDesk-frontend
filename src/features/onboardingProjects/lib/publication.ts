/**
 * Publication pour relecture et écran de fin (lot 5b, US 6.1 et 6.2 ; maquettes Relecture.dc.html
 * et Fin.dc.html). Le back décide de tout (ce qui sera signalé, le lancement, le bilan) ; ici,
 * seulement les phrases.
 */

export interface PublicationSignals {
  notReviewed: number;
  toComplete:  number;
  reviewed:    number;
  writing:     number;
  total:       number;
}

export interface PublicationSummary {
  reviewed: number; notReviewed: number; toComplete: number; total: number; replaced: number; tagsSkipped: boolean;
  /** KD-20, base importée : les questions de FAQ publiées avec la base, comptées à part (`total` : les articles). */
  faqs?: number;
}

export interface PublicationCreation {
  creationId: string;
  status:     'previewed' | 'queued' | 'running' | 'succeeded' | 'failed';
  progress:   { articles?: number; categories?: number } | null;
  errorCode:  string | null;
  createdAt:  string;
  startedAt:  string | null;
  finishedAt: string | null;
}

export interface PublicationState {
  planId:  string;
  buildId: string;
  signals: PublicationSignals;
  launch:  { allowed: boolean; code?: string; message?: string };
  creation: PublicationCreation | null;
  summary:  PublicationSummary | null;
}

export interface ReviewerInvitation { id: string; email: string; sentAt: string; status: 'envoyee' | 'acceptee' | 'expiree' }

export interface InvitationsResult {
  sent: string[]; invalid: string[]; alreadyMembers: string[]; failed: string[]; invitations: ReviewerInvitation[];
}

export const PUBLICATION_POLL_MS = 1500;
export const PUBLICATION_UNAVAILABLE = 'PUBLICATION_UNAVAILABLE';
export const PUBLICATION_UNAVAILABLE_MESSAGE = 'La publication pour relecture n\'est pas encore disponible. Réessayez dans quelques minutes.';

/** Le lien de relecture : la base, filtrée sur les articles en relecture ; réservé aux membres de l'organisation. */
export const reviewLink = (origin: string) => `${origin}/knowledge?relecture=1`;
export const REVIEW_LINK_NOTICE = 'Seules les personnes de votre organisation peuvent ouvrir ce lien.';

const n = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/**
 * Le texte court du bandeau de l'étape 5 (US 6.1, réduit à une ligne après le test du 29/11) :
 * « 5 articles non relus et 1 à compléter seront signalés aux relecteurs. », « Tous les articles
 * sont relus. » quand rien n'est signalé.
 */
export function bannerText(s: Pick<PublicationSignals, 'notReviewed' | 'toComplete'>): string {
  const { notReviewed: nr, toComplete: tc } = s;
  if (nr === 0 && tc === 0) return 'Tous les articles sont relus.';
  const signalled = nr + tc > 1 ? 'seront signalés aux relecteurs.' : 'sera signalé aux relecteurs.';
  if (nr > 0 && tc > 0) return `${n(nr, 'article non relu', 'articles non relus')} et ${tc} à compléter ${signalled}`;
  if (nr > 0) return `${n(nr, 'article non relu', 'articles non relus')} ${signalled}`;
  return `${n(tc, 'article à compléter', 'articles à compléter')} ${signalled}`;
}

/** Le titre du bandeau : la maquette. */
export const BANNER_TITLE = 'Prêt à partager avec vos équipes ?';
export const allReviewed = (s: Pick<PublicationSignals, 'notReviewed' | 'toComplete'>) => s.notReviewed === 0 && s.toComplete === 0;

/** Les pastilles du bilan (US 6.2) ; une pastille qui vaut 0 n'est pas montrée (retours du test du 29/11). */
export function summaryChips(s: Pick<PublicationSummary, 'reviewed' | 'notReviewed' | 'toComplete'>) {
  const counts = { reviewed: s.reviewed, notReviewed: s.notReviewed, toComplete: s.toComplete };
  return [
    { key: 'reviewed', tone: 'success' as const, label: `${s.reviewed} relu${s.reviewed > 1 ? 's' : ''} par vous` },
    { key: 'notReviewed', tone: 'warning' as const, label: `${s.notReviewed} non relu${s.notReviewed > 1 ? 's' : ''} · signalé${s.notReviewed > 1 ? 's' : ''}` },
    { key: 'toComplete', tone: 'warning' as const, label: `${s.toComplete} à compléter · signalé${s.toComplete > 1 ? 's' : ''}` },
  ].filter(c => counts[c.key as keyof typeof counts] > 0);
}

export const FIN_TITLE = 'Votre base est publiée pour relecture';
export const finLead = (total: number) =>
  `${n(total, 'article est prêt', 'articles sont prêts')} à être relu${total > 1 ? 's' : ''} par vos équipes. `
  + 'Ils peuvent les lire, les commenter et les modifier ; vous êtes prévenu à chaque commentaire.';

export const NEXT_STEPS = [
  { title: 'Vos équipes relisent', text: 'Elles commentent les articles, en priorité ceux qui sont signalés.' },
  { title: 'Vous corrigez', text: 'Vous traitez les commentaires et complétez ce qui manque.' },
  { title: 'Vous ouvrez la base', text: 'Quand la relecture est terminée, vos conseillers y ont accès.' },
] as const;

/** Le message d'une adresse à corriger (US 6.2, scénario « adresse invalide »). */
export function invalidMessage(invalid: readonly string[]): string | null {
  if (invalid.length === 0) return null;
  return invalid.length === 1
    ? `Corrigez l'adresse « ${invalid[0]} » : aucune invitation n'a été envoyée à cette adresse.`
    : `Corrigez les adresses ${invalid.map(a => `« ${a} »`).join(', ')} : aucune invitation n'a été envoyée à ces adresses.`;
}

export function alreadyMembersMessage(emails: readonly string[]): string | null {
  if (emails.length === 0) return null;
  return `${emails.join(', ')} ${emails.length > 1 ? 'font' : 'fait'} déjà partie de votre organisation : partagez-${emails.length > 1 ? 'leur' : 'lui'} le lien de relecture.`;
}

export const isPublicationActive = (c: PublicationCreation | null) => c?.status === 'queued' || c?.status === 'running';
