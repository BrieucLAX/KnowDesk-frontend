import type { ReviewArticleItem, ReviewState } from './review';

/** Une section de la liste de gauche : les catégories, puis les FAQ d'une base importée. */
export interface ReviewSection { key: string; name: string; articles: ReviewArticleItem[]; total: number; verified: number }

const isFaq = (review: ReviewState, item: ReviewArticleItem) => review.imported === true && item.kind === 'faq';
const verifiedIn = (items: ReviewArticleItem[]) => items.filter(i => i.status === 'relu').length;

/** La liste de gauche, dans l'ordre où elle se lit ; « l'article suivant » suit le même ordre. */
export function reviewSections(review: ReviewState): ReviewSection[] {
  const faqs = review.categories.flatMap(c => c.articles.filter(i => isFaq(review, i)));
  return [
    ...review.categories.map(c => {
      const articles = c.articles.filter(i => !isFaq(review, i));
      return { key: c.id, name: c.name, articles, total: articles.length, verified: verifiedIn(articles) };
    }).filter(c => c.total > 0 || !review.imported),
    ...(faqs.length > 0 ? [{ key: 'faq', name: 'FAQ', articles: faqs, total: faqs.length, verified: verifiedIn(faqs) }] : []),
  ];
}

const toVerify = (i: ReviewArticleItem) => i.status === 'a_relire' || i.status === 'a_verifier';

/**
 * L'article à vérifier qui suit celui-ci dans la liste (KD-69) ; arrivé au bout, ceux qui ont été sautés
 * sont repris depuis le début. null : il n'en reste aucun. Un article vide ou en rédaction n'est pas « à vérifier ».
 */
export function nextToVerify(review: ReviewState, currentId: string): string | null {
  const items = reviewSections(review).flatMap(sec => sec.articles);
  const at = items.findIndex(i => i.id === currentId);
  return [...items.slice(at + 1), ...items.slice(0, Math.max(at, 0))].find(toVerify)?.id ?? null;
}

/** L'article montré à l'ouverture : le premier à vérifier, sinon le premier vide ou en rédaction, sinon le premier. */
export function firstArticle(review: ReviewState): string | null {
  const items = reviewSections(review).flatMap(sec => sec.articles);
  return (items.find(toVerify) ?? items.find(i => i.status !== 'relu') ?? items[0])?.id ?? null;
}

/** Ce qui est dit au dernier article : « Tous les articles sont vérifiés. », ou ce qui reste vide. */
export function allVerifiedText(review: ReviewState): string {
  const items = reviewSections(review).flatMap(sec => sec.articles);
  const faqs = items.some(i => isFaq(review, i));
  const left = items.filter(i => i.status !== 'relu').length;
  if (left === 0) return faqs ? 'Tous les articles et toutes les FAQ sont vérifiés.' : 'Tous les articles sont vérifiés.';
  return `Il ne reste rien à vérifier. ${left > 1 ? `${left} articles sont encore vides ou en rédaction.` : '1 article est encore vide ou en rédaction.'}`;
}
