import type { BulkItem, IgnoredReason } from '../api/bulkPublishApi';
import type { ContentKind } from './contentKinds';

/** Les phrases de la publication en lot (KD-73, lot 4), accordées avec le type et le nombre. */
const s = (n: number) => (n > 1 ? 's' : '');
/** « 1 article », « 4 articles », « 4 FAQ ». */
export const countLabel = (kind: ContentKind, n: number): string => (kind === 'faq' ? `${n} FAQ` : `${n} article${s(n)}`);
/** Un participe ou un adjectif : « publiés », « publiée ». */
export const agree = (kind: ContentKind, word: string, n: number): string => `${word}${kind === 'faq' ? 'e' : ''}${s(n)}`;

export const selectedLabel = (kind: ContentKind, n: number) => `${countLabel(kind, n)} ${agree(kind, 'sélectionné', n)}`;
export const publishLabel = (kind: ContentKind, n: number) => (n === 0 ? 'Publier' : `Publier ${countLabel(kind, n)}`);
export const publishedLabel = (kind: ContentKind, n: number) => `${countLabel(kind, n)} ${agree(kind, 'publié', n)}`;
export const remainingLabel = (kind: ContentKind) => (kind === 'faq' ? 'Publier les FAQ restantes' : 'Publier les articles restants');
export const nothingLabel = (kind: ContentKind) => (kind === 'faq' ? 'Aucune FAQ à publier' : 'Aucun article à publier');
export const selectFilterLabel = (kind: ContentKind) => (kind === 'faq' ? 'Sélectionner toutes les FAQ de ce filtre' : 'Sélectionner tous les articles de ce filtre');

// ── Ce qui est ignoré ────────────────────────────────────────

const IGNORED: ReadonlyArray<[IgnoredReason, (kind: ContentKind, n: number) => string]> = [
  ['published',  (_, n) => (n > 1 ? 'sont déjà en ligne' : 'est déjà en ligne')],
  ['draft',      (_, n) => (n > 1 ? 'sont des brouillons' : 'est un brouillon')],
  ['correction', (_, n) => (n > 1 ? 'sont des brouillons de correction' : 'est un brouillon de correction')],
  ['empty',      (_, n) => (n > 1 ? 'sont vides' : 'est vide')],
  ['archived',   (k, n) => `${n > 1 ? 'sont' : 'est'} ${agree(k, 'archivé', n)}`],
  ['missing',    (_, n) => (n > 1 ? 'n\'existent plus' : 'n\'existe plus')],
];

/** « 3 articles seront publiés, 1 est déjà en ligne. » ; null quand rien n'est ignoré. */
export function ignoredSentence(kind: ContentKind, publishable: number, ignored: Record<IgnoredReason, number>): string | null {
  const reasons = IGNORED.filter(([r]) => ignored[r] > 0);
  if (reasons.length === 0) return null;
  const parts = reasons.map(([r, verb], i) =>
    // Sans rien à publier, le premier nombre porte le nom : « 2 articles sont des brouillons, 1 est vide. »
    `${publishable === 0 && i === 0 ? countLabel(kind, ignored[r]) : ignored[r]} ${verb(kind, ignored[r])}`);
  const going = publishable === 0 ? [] : [`${countLabel(kind, publishable)} ${publishable > 1 ? 'seront' : 'sera'} ${agree(kind, 'publié', publishable)}`];
  return `${[...going, ...parts].join(', ')}.`;
}

/** « 1 article vide ne sera pas publié. » */
export const emptySentence = (kind: ContentKind, n: number): string | null =>
  (n === 0 ? null : `${countLabel(kind, n)} vide${s(n)} ne ${n > 1 ? 'seront' : 'sera'} pas ${agree(kind, 'publié', n)}.`);

/** « Les 3 brouillons ne sont pas concernés. » */
export const draftsSentence = (n: number): string | null =>
  (n === 0 ? null : n === 1 ? 'Le brouillon n\'est pas concerné.' : `Les ${n} brouillons ne sont pas concernés.`);

// ── Ce qui part ──────────────────────────────────────────────

export const tally = (items: readonly BulkItem[]) => ({
  total:      items.length,
  validated:  items.filter(i => i.status === 'validated').length,
  inReview:   items.filter(i => i.status === 'in_review').length,
  toComplete: items.filter(i => i.toComplete).length,
  isPublic:   items.filter(i => i.isPublic).length,
});

/** « 5 seront visibles par vos clients. » ; null si aucun. */
export const clientsSentence = (kind: ContentKind, total: number, n: number): string | null => {
  if (n === 0) return null;
  const who = n < total ? String(n) : total === 1 ? (kind === 'faq' ? 'Elle' : 'Il') : kind === 'faq' ? 'Toutes' : 'Tous';
  return `${who} ${n > 1 ? 'seront visibles' : 'sera visible'} par vos clients.`;
};

/** « Les 19 autres articles restent en relecture. » */
export const othersSentence = (kind: ContentKind, n: number): string =>
  (n === 1 ? `L'autre ${kind === 'faq' ? 'FAQ' : 'article'} reste en relecture.` : `Les ${n} autres ${kind === 'faq' ? 'FAQ' : 'articles'} restent en relecture.`);

/** « Dont 19 encore en relecture et 1 avec une information à compléter » ; null si rien n'est à signaler. */
export function warningSentence(t: { inReview: number; toComplete: number }): string | null {
  const parts = [
    ...(t.inReview > 0 ? [`${t.inReview} encore en relecture`] : []),
    ...(t.toComplete > 0 ? [`${t.toComplete} avec une information à compléter`] : []),
  ];
  return parts.length > 0 ? `Dont ${parts.join(' et ')}` : null;
}

/** « 3 articles publiés, 1 non publié » : le titre du résultat quand tout n'est pas parti. */
export function outcomeTitle(kind: ContentKind, published: number, failed: number): string {
  if (published === 0) return kind === 'faq' ? 'Aucune FAQ publiée' : 'Aucun article publié';
  return `${publishedLabel(kind, published)}, ${failed} non ${agree(kind, 'publié', failed)}`;
}
