import { both, chips, choiceTitle, type Chip, type EndingChoice, type EndingTallies, type NextStep, type PublicationResult } from './ending';

/**
 * La création de la base à la fin de l'onboarding et l'écran qui suit « Envoyer en relecture » (lot 5b,
 * US 6.2 ; KD-79). Le back décide de tout (nombres, lancement, bilan) ; ici, seulement les phrases.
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
  /** Ce que la personne a choisi. */
  next:  NextStep;
  /** null : base créée avant KD-79. */
  tally: EndingTallies | null;
}

export interface PublicationCreation {
  creationId: string;
  status:     'previewed' | 'queued' | 'running' | 'succeeded' | 'failed';
  progress:   { articles?: number; categories?: number; published?: number } | null;
  errorCode:  string | null;
  createdAt:  string;
  startedAt:  string | null;
  finishedAt: string | null;
}

export interface PublicationState {
  planId:  string;
  buildId: string | null;
  signals: PublicationSignals;
  launch:  { allowed: boolean; code?: string; message?: string };
  /** KD-79 : ce que montre l'écran de choix. */
  choice:  EndingChoice;
  creation: PublicationCreation | null;
  summary:  PublicationSummary | null;
  /** Avec « Les publier maintenant », une fois terminé. */
  result:   PublicationResult | null;
}

export interface ReviewerInvitation { id: string; email: string; sentAt: string; status: 'envoyee' | 'acceptee' | 'expiree' }

export interface InvitationsResult {
  sent: string[]; invalid: string[]; alreadyMembers: string[]; failed: string[]; invitations: ReviewerInvitation[];
}

export const PUBLICATION_POLL_MS = 1500;
export const PUBLICATION_UNAVAILABLE = 'PUBLICATION_UNAVAILABLE';
export const PUBLICATION_UNAVAILABLE_MESSAGE = 'La fin de l\'onboarding n\'est pas encore disponible. Réessayez dans quelques minutes.';

/** Le lien de relecture : la base, filtrée sur les articles en relecture ; réservé aux membres de l'organisation. */
export const reviewLink = (origin: string) => `${origin}/knowledge?relecture=1`;
export const REVIEW_LINK_NOTICE = 'Seules les personnes de votre organisation peuvent ouvrir ce lien.';

const n = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/**
 * Les pastilles du bilan (US 6.2) ; jamais un nombre nul. `tally` absent : une base créée avant KD-79, dont
 * le back n'a gardé que trois nombres.
 */
export function summaryChips(s: PublicationSummary): Chip[] {
  if (s.tally) return [...chips('article', s.tally.articles), ...(s.tally.faqs.total > 0 ? chips('faq', s.tally.faqs) : [])].map(c => ({ ...c, key: `${c.key}-${c.label}` }));
  return [
    { key: 'verified', tone: 'success' as const, n: s.reviewed, label: `${n(s.reviewed, 'article vérifié', 'articles vérifiés')}` },
    { key: 'toVerify', tone: 'warning' as const, n: s.notReviewed, label: `${s.notReviewed} à vérifier` },
    { key: 'empty', tone: 'warning' as const, n: s.toComplete, label: n(s.toComplete, 'vide', 'vides') },
  ].filter(c => c.n > 0).map(({ n: _, ...c }) => c);
}

export const FIN_TITLE = 'Votre base est en relecture';
export const finLead = (s: Pick<PublicationSummary, 'total' | 'faqs'>) => {
  const faqs = s.faqs ?? 0;
  return `Vos relecteurs peuvent lire, commenter et modifier ${s.total + faqs > 1 ? `les ${both(s.total, faqs)}` : 'son contenu'} ; `
    + 'vous êtes prévenu à chaque commentaire. Vos conseillers ne voient encore rien.';
};
const ONLINE = { title: 'Votre base est en ligne', lead: 'Vos conseillers voient les contenus publiés.' };

/** L'en-tête de la page à la fin de l'onboarding : le choix, la création, puis la base créée ; null : celui de l'étape. */
export function endingHead(state: PublicationState | null, choosing: boolean): { title: string; lead: string } | null {
  if (!state) return null;
  const { creation, summary } = state;
  if (!creation) return choosing ? { title: choiceTitle(state.choice), lead: 'Faites-les relire par votre équipe, ou mettez-les en ligne tout de suite.' } : null;
  if (!summary) return null;
  const publish = summary.next === 'publish';
  if (creation.status === 'succeeded') return publish ? ONLINE : { title: FIN_TITLE, lead: finLead(summary) };
  return { title: publish ? 'Publication de votre base' : 'Envoi de votre base en relecture', lead: 'KnowDesk crée les catégories et les contenus de votre base.' };
}

export const NEXT_STEPS = [
  { title: 'Vos équipes relisent', text: 'Elles commentent et valident les contenus, en priorité ceux que vous n\'avez pas vérifiés.' },
  { title: 'Vous corrigez', text: 'Vous traitez les commentaires et complétez ce qui manque.' },
  { title: 'Vous publiez', text: 'Un par un ou en lot, depuis « Articles ». Vos conseillers voient ce que vous publiez.' },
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
