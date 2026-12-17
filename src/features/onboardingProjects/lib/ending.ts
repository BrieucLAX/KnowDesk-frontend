import { createContext } from 'react';

/**
 * Fin de l'onboarding (KD-79, maquettes 10 et 10a) : « Que voulez-vous en faire ? », la confirmation avant
 * de publier et le résultat. Le back compte tout (`choice`, `summary.tally`, `result`) ; ici, seulement les
 * phrases, accordées avec le type et le nombre.
 */

/** Les nombres d'un type ; `incomplete` et `clients` ne comptent que ce qui peut être publié. */
export interface EndingTally {
  total: number; verified: number; toVerify: number;
  /** Parcours 3 : articles de la base qu'aucun document ne change, repris tels quels. */
  kept: number;
  empty: number; publishable: number; incomplete: number; clients: number;
}
export interface EndingTallies { articles: EndingTally; faqs: EndingTally }
export interface EndingChoice extends EndingTallies { canPublish: boolean; stamp: string }
export type NextStep = 'review' | 'publish';
export interface PublicationResult {
  articles: number; faqs: number;
  failed: Array<{ kind: 'article' | 'faq'; id: string; title: string; message: string }>;
}

export const PUBLICATION_CHANGED = 'PUBLICATION_CHANGED';
export const ROLE_REFUSED = 'Votre rôle ne permet pas de publier.';
export const NOTHING_WARNING = 'Rien n\'est publié tant que vous n\'avez pas continué.';

type Kind = 'article' | 'faq';
const s = (n: number) => (n > 1 ? 's' : '');
/** « 3 articles », « 1 FAQ ». */
export const count = (kind: Kind, n: number) => (kind === 'faq' ? `${n} FAQ` : `${n} article${s(n)}`);
/** Un adjectif ou un participe accordé : « vérifiés », « vérifiée ». */
const agree = (kind: Kind, word: string, n: number) => `${word}${kind === 'faq' ? 'e' : ''}${s(n)}`;

/** « 38 articles et 12 FAQ » ; un type absent n'est pas dit. */
export function both(articles: number, faqs: number): string {
  const parts = [...(articles > 0 || faqs === 0 ? [count('article', articles)] : []), ...(faqs > 0 ? [count('faq', faqs)] : [])];
  return parts.join(' et ');
}
/** « les 38 articles et les 12 FAQ », « l'article et la FAQ ». */
export function the(articles: number, faqs: number): string {
  const one = (kind: Kind, n: number) => (n > 1 ? `les ${count(kind, n)}` : kind === 'faq' ? 'la FAQ' : 'l\'article');
  return [...(articles > 0 ? [one('article', articles)] : []), ...(faqs > 0 ? [one('faq', faqs)] : [])].join(' et ');
}
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const theBoth = (articles: number, faqs: number) => capital(the(articles, faqs));
/** « vos 39 articles et 12 FAQ », « votre article et vos 12 FAQ ». */
function your(articles: number, faqs: number): string {
  if (articles !== 1 && faqs !== 1) return `vos ${both(articles, faqs)}`;
  const one = (kind: Kind, n: number) => (n > 1 ? `vos ${count(kind, n)}` : kind === 'faq' ? 'votre FAQ' : 'votre article');
  return [...(articles > 0 ? [one('article', articles)] : []), ...(faqs > 0 ? [one('faq', faqs)] : [])].join(' et ');
}

// ── L'écran de choix ─────────────────────────────────────────

/** « Vos 39 articles et 12 FAQ sont prêts. Que voulez-vous en faire ? » */
export function choiceTitle({ articles: a, faqs: f }: EndingTallies): string {
  const n = a.total + f.total;
  const ready = `prêt${a.total === 0 ? 'e' : ''}${s(n)}`;
  return `${capital(your(a.total, f.total))} ${n > 1 ? 'sont' : 'est'} ${ready}. Que voulez-vous en faire ?`;
}

export interface Chip { key: string; tone: 'success' | 'warning' | 'outline'; label: string }

/** « 36 articles vérifiés », « 2 à vérifier », « 1 vide » ; jamais un nombre nul. La première pastille porte le nom. */
export function chips(kind: Kind, t: EndingTally): Chip[] {
  const parts: Array<[string, Chip['tone'], number, string]> = [
    ['verified', 'success', t.verified, agree(kind, 'vérifié', t.verified)],
    ['kept', 'outline', t.kept, kind === 'faq' ? `reprise${s(t.kept)} telle${s(t.kept)} quelle${s(t.kept)}` : `repris tel${s(t.kept)} quel${s(t.kept)}`],
    ['toVerify', 'warning', t.toVerify, 'à vérifier'],
    ['empty', 'warning', t.empty, `vide${s(t.empty)}`],
  ];
  return parts.filter(([, , n]) => n > 0)
    .map(([key, tone, n, label], i) => ({ key, tone, label: `${i === 0 ? count(kind, n) : n} ${label}` }));
}

/** Les contenus que la personne n'a pas vérifiés, vides compris. */
export const leftOf = (t: EndingTally) => t.toVerify + t.empty;
/** « Revoir les 3 articles restants » ; null quand il n'en reste aucun. */
export function reviewLeftLabel({ articles, faqs }: EndingTallies): string | null {
  const [a, f] = [leftOf(articles), leftOf(faqs)];
  if (a + f === 0) return null;
  const what = a === 1 || f === 1 ? the(a, f) : `les ${both(a, f)}`;
  return `Revoir ${what} restant${a === 0 ? 'e' : ''}${s(a + f)}`;
}

const list = (parts: string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} et ${parts[parts.length - 1]}`);

/** Ce que fait « Les faire relire par mon équipe », une phrase par ligne. */
export function reviewLines({ articles: a, faqs: f }: EndingTallies): string[] {
  const n = a.total + f.total;
  const flagged = [
    ...(a.toVerify > 0 ? [`${count('article', a.toVerify)} non ${agree('article', 'vérifié', a.toVerify)}`] : []),
    ...(f.toVerify > 0 ? [`${count('faq', f.toVerify)} non ${agree('faq', 'vérifié', f.toVerify)}`] : []),
    ...(a.empty > 0 ? [`${count('article', a.empty)} vide${s(a.empty)}`] : []),
    ...(f.empty > 0 ? [`${count('faq', f.empty)} vide${s(f.empty)}`] : []),
  ];
  const flaggedCount = leftOf(a) + leftOf(f);
  const feminine = a.total === 0 || (leftOf(a) === 0 && leftOf(f) > 0);
  return [
    `${theBoth(a.total, f.total)} ${n > 1 ? 'passent' : 'passe'} « En relecture ».`,
    `Ni vos conseillers ni vos clients ne ${n > 1 ? 'les' : a.total === 0 ? 'la' : 'le'} voient pour l'instant.`,
    ...(flagged.length > 0 ? [`${list(flagged)} ${flaggedCount > 1 ? 'sont' : 'est'} ${feminine ? `signalée${s(flaggedCount)}` : `signalé${s(flaggedCount)}`} à vos relecteurs.`] : []),
    'Vous publiez ensuite à votre rythme, un par un ou en lot.',
  ];
}

/** Ce que fait « Les publier maintenant ». */
export function publishLines({ articles: a, faqs: f }: EndingTallies): string[] {
  const n = a.publishable + f.publishable;
  if (n === 0) return ['Tous vos contenus sont vides : il n\'y a rien à publier.'];
  const clients = a.clients + f.clients;
  const unverified = [...(a.toVerify > 0 ? [count('article', a.toVerify)] : []), ...(f.toVerify > 0 ? [count('faq', f.toVerify)] : [])];
  const incomplete = [...(a.incomplete > 0 ? [count('article', a.incomplete)] : []), ...(f.incomplete > 0 ? [count('faq', f.incomplete)] : [])];
  const empty = a.empty + f.empty;
  return [
    `${both(a.publishable, f.publishable)} ${n > 1 ? 'sont visibles' : 'est visible'} par vos conseillers${
      clients === 0 ? '' : clients === n ? `, et aussi par vos clients` : `, dont ${f.publishable > 0 ? both(a.clients, f.clients) : a.clients} aussi par vos clients`}.`,
    ...(unverified.length > 0 ? [`${list(unverified)} ${a.toVerify + f.toVerify > 1 ? 'n\'ont pas été' : 'n\'a pas été'} ${
      a.toVerify === 0 ? agree('faq', 'vérifié', f.toVerify) : agree('article', 'vérifié', a.toVerify + f.toVerify)}.`] : []),
    ...(incomplete.length > 0 ? [`${list(incomplete)} ${a.incomplete + f.incomplete > 1 ? 'ont' : 'a'} une information à compléter.`] : []),
    ...(empty > 0 ? [`${theBoth(a.empty, f.empty)} vide${s(empty)} ${empty > 1 ? 'restent' : 'reste'} en relecture.`] : []),
  ];
}

// ── La confirmation ──────────────────────────────────────────

export const publishLabel = (t: EndingTallies) => `Publier ${both(t.articles.publishable, t.faqs.publishable)}`;

export interface ConfirmLine { key: string; tone: 'success' | 'warning' | 'primary'; icon: 'check' | 'alert' | 'pen' | 'eye'; strong: string; rest: string }

/** Les lignes de « Publier 38 articles maintenant ? » pour un type ; tout est vérifié et complet : aucune alerte. */
export function confirmLines(kind: Kind, t: EndingTally): ConfirmLine[] {
  const faq = kind === 'faq';
  const lines: Array<ConfirmLine & { n: number }> = [
    { n: t.verified, key: 'verified', tone: 'success', icon: 'check', strong: `${count(kind, t.verified)} ${agree(kind, 'vérifié', t.verified)}`, rest: '' },
    { n: t.kept, key: 'kept', tone: 'success', icon: 'check', strong: `${count(kind, t.kept)} ${faq ? `reprise${s(t.kept)} telle${s(t.kept)} quelle${s(t.kept)}` : `repris tel${s(t.kept)} quel${s(t.kept)}`}`, rest: ' de votre base' },
    { n: t.toVerify, key: 'toVerify', tone: 'warning', icon: 'alert', strong: `${count(kind, t.toVerify)} non ${agree(kind, 'vérifié', t.toVerify)}`,
      rest: ` ${t.toVerify > 1 ? 'seront' : 'sera'} ${agree(kind, 'publié', t.toVerify)} ${faq ? `telle${s(t.toVerify)} quelle${s(t.toVerify)}` : `tel${s(t.toVerify)} quel${s(t.toVerify)}`}` },
    { n: t.incomplete, key: 'incomplete', tone: 'warning', icon: 'pen', strong: `${count(kind, t.incomplete)} avec une information à compléter`, rest: '' },
    { n: t.empty, key: 'empty', tone: 'warning', icon: 'pen', strong: `${count(kind, t.empty)} vide${s(t.empty)}`,
      rest: ` ne ${t.empty > 1 ? 'seront' : 'sera'} pas ${agree(kind, 'publié', t.empty)} et ${t.empty > 1 ? 'resteront' : 'restera'} en relecture` },
    { n: t.clients, key: 'clients', tone: 'primary', icon: 'eye', strong: `${count(kind, t.clients)} ${t.clients > 1 ? 'seront visibles' : 'sera visible'} par vos clients`,
      rest: t.clients === t.publishable ? '' : t.publishable - t.clients === 1 ? ', l\'autre seulement par vos conseillers' : ', les autres seulement par vos conseillers' },
  ];
  return lines.filter(l => l.n > 0).map(({ n: _, ...l }) => l);
}

// ── Le résultat ──────────────────────────────────────────────

/** « 38 articles et 12 FAQ publiés. 1 article vide reste en relecture. » */
export function resultText(r: PublicationResult, tally: EndingTallies | null): string {
  const n = r.articles + r.faqs;
  const empty = tally ? tally.articles.empty + tally.faqs.empty : 0;
  const done = n === 0 ? 'Aucun contenu publié' : `${both(r.articles, r.faqs)} ${r.articles === 0 ? agree('faq', 'publié', n) : agree('article', 'publié', n)}`;
  return `${done}.${empty === 0 ? '' : ` ${both(tally!.articles.empty, tally!.faqs.empty)} vide${s(empty)} ${empty > 1 ? 'restent' : 'reste'} en relecture.`}`;
}
export const failedTitle = (n: number) => `${n} ${n > 1 ? 'contenus n\'ont pas été publiés' : 'contenu n\'a pas été publié'}`;
export const failedHint = (n: number) => (n > 1
  ? 'Ils restent en relecture. Corrigez-les si besoin, puis publiez-les depuis leur liste.'
  : 'Il reste en relecture. Corrigez-le si besoin, puis publiez-le depuis sa liste.');

// ── Où la personne s'est arrêtée ─────────────────────────────

/**
 * Qui quitte l'écran de choix sans choisir le retrouve en revenant. Gardé dans ce navigateur : rien n'est
 * décidé, il n'y a rien à garder côté serveur ; sur un autre poste, le projet s'ouvre sur la relecture.
 */
const key = (projectId: string) => `knowdesk.onboarding.choice.${projectId}`;
export const choiceMemory = {
  read(projectId: string): boolean {
    try { return localStorage.getItem(key(projectId)) === '1'; } catch { return false; }
  },
  write(projectId: string, open: boolean): void {
    try { if (open) localStorage.setItem(key(projectId), '1'); else localStorage.removeItem(key(projectId)); } catch { /* stockage refusé : l'écran s'ouvre d'un clic */ }
  },
};

/** L'écran de choix est ouvert, et comment l'ouvrir ou revenir aux articles : la page le sait (étape, adresse). */
export const ChoiceContext = createContext<{ open: boolean; setOpen: (open: boolean) => void } | null>(null);
