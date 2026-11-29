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
 * Le bandeau de l'étape 5 (US 6.1) : « 5 articles ne sont pas encore relus et 1 article est à
 * compléter : ils seront signalés aux relecteurs. Vous pourrez continuer à tout modifier après la
 * publication. » ; « Tous les articles sont relus » quand rien n'est signalé.
 */
export function bannerText(s: Pick<PublicationSignals, 'notReviewed' | 'toComplete'>): string {
  const after = 'Vous pourrez continuer à tout modifier après la publication.';
  const parts: string[] = [];
  if (s.notReviewed > 0) parts.push(s.notReviewed > 1 ? `${s.notReviewed} articles ne sont pas encore relus` : '1 article n\'est pas encore relu');
  if (s.toComplete > 0) parts.push(s.toComplete > 1 ? `${s.toComplete} articles sont à compléter` : '1 article est à compléter');
  if (parts.length === 0) return `Tous les articles sont relus. ${after}`;
  const pronoun = s.notReviewed + s.toComplete > 1 ? 'ils seront signalés' : 'il sera signalé';
  return `${parts.join(' et ')} : ${pronoun} aux relecteurs. ${after}`;
}

/** Le titre du bandeau : la maquette. */
export const BANNER_TITLE = 'Prêt à partager avec vos équipes ?';
export const allReviewed = (s: Pick<PublicationSignals, 'notReviewed' | 'toComplete'>) => s.notReviewed === 0 && s.toComplete === 0;

/** Les trois pastilles du bilan (US 6.2). */
export function summaryChips(s: Pick<PublicationSummary, 'reviewed' | 'notReviewed' | 'toComplete'>) {
  return [
    { key: 'reviewed', tone: 'success' as const, label: `${s.reviewed} relu${s.reviewed > 1 ? 's' : ''} par vous` },
    { key: 'notReviewed', tone: 'warning' as const, label: `${s.notReviewed} non relu${s.notReviewed > 1 ? 's' : ''} · signalé${s.notReviewed > 1 ? 's' : ''}` },
    { key: 'toComplete', tone: 'warning' as const, label: `${s.toComplete} à compléter · signalé${s.toComplete > 1 ? 's' : ''}` },
  ];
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
