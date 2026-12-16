import React, { useState } from 'react';
import { Button } from '../../../shared/components/ui/Button';
import { ConfirmDialog } from '../../../shared/components/ui/ConfirmDialog';
import { Alert } from '../../../shared/components/ui/Alert';
import { useToast } from '../../../shared/lib/useToast';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { reviewApi, type ReviewSummary } from '../../articles/api/reviewApi';
import { commentsLabel } from '../../articles/components/ReviewMarks';
import '../../articles/components/review.css';

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

const faqsOf = (s: ReviewSummary) => s.faqs ?? { inReview: 0, toComplete: 0 };
/** « 30 articles et 12 FAQ », ou le seul type qui reste. */
const bothCounts = (articles: number, faqs: number): string =>
  [...(articles > 0 || faqs === 0 ? [plural(articles, 'article', 'articles')] : []), ...(faqs > 0 ? [`${faqs} FAQ`] : [])].join(' et ');
/** L'accord d'un participe : féminin s'il n'y a que des FAQ. */
const agree = (word: string, articles: number, faqs: number) => `${word}${articles === 0 && faqs > 0 ? 'e' : ''}${articles + faqs > 1 ? 's' : ''}`;

/** Le bandeau reste tant qu'un article ou une FAQ de la base initiale est à publier. */
export const hasBaseToPublish = (s: ReviewSummary): boolean => s.inReview > 0 || faqsOf(s).inReview > 0;

/**
 * Ce que « Ouvrir la base » publie. Articles seuls : « 9 articles de la base initiale en relecture ·
 * N non relus · N vides · N commentaires », comme avant les FAQ. Avec des FAQ : « 30 articles et
 * 12 FAQ restent à publier · … » ; les non relus et les commentaires n'existent que pour un article.
 */
export function reviewCountsLine(s: ReviewSummary): string {
  const faqs = faqsOf(s);
  const empty = s.toComplete + faqs.toComplete;
  const emptyPart = `${empty} vide${empty > 1 ? 's' : ''}`;
  const aboutArticles = [plural(s.notReviewed, 'non relu', 'non relus'), emptyPart, commentsLabel(s.comments)];
  if (faqs.inReview === 0) {
    return [plural(s.inReview, 'article de la base initiale en relecture', 'articles de la base initiale en relecture'), ...aboutArticles].join(' · ');
  }
  return [
    `${bothCounts(s.inReview, faqs.inReview)} ${s.inReview + faqs.inReview > 1 ? 'restent' : 'reste'} à publier`,
    ...(s.inReview > 0 ? aboutArticles : empty > 0 ? [emptyPart] : []),
  ].join(' · ');
}

/** Le texte de la confirmation de « Ouvrir la base ». */
export function openBaseText(s: ReviewSummary): string {
  const faqs = faqsOf(s);
  const a = s.inReview - s.toComplete;
  const f = faqs.inReview - faqs.toComplete;
  const word = (w: string) => agree(w, a, f);
  const opened = a + f === 0 ? 'Aucun contenu à publier pour le moment.' : `${bothCounts(a, f)}, ${word('relu')} ou non, ${a + f > 1 ? 'seront' : 'sera'} ${word('publié')} et visible${a + f > 1 ? 's' : ''} de vos conseillers, et de vos clients selon leur usage.`;
  const kept = [
    ...(s.toComplete > 0 ? [plural(s.toComplete, 'article vide', 'articles vides')] : []),
    ...(faqs.toComplete > 0 ? [plural(faqs.toComplete, 'FAQ vide', 'FAQ vides')] : []),
  ];
  return kept.length > 0 ? `${opened} ${kept.join(' et ')} ${s.toComplete + faqs.toComplete > 1 ? 'restent' : 'reste'} en relecture.` : opened;
}

/** Ce que « Ouvrir la base » a publié. */
export interface Opened { articles: number; faqs: number }
export const openedLine = ({ articles, faqs }: Opened) => `Base ouverte : ${bothCounts(articles, faqs)} ${agree('publié', articles, faqs)}.`;

interface ReviewBannerProps {
  summary:  ReviewSummary;
  /** Administrateur seulement : « Ouvrir la base ». */
  canOpen:  boolean;
  filtered: boolean;
  onFilter: () => void;
  /** Vers la liste des FAQ, onglet « En relecture ». */
  onShowFaqs: () => void;
  onOpened: (opened: Opened) => void;
}

/**
 * Bandeau de la base en relecture (lot 5b, US 6.2) : les nombres, le filtre « En relecture » et
 * « Ouvrir la base » (administrateur, après confirmation). Articles et FAQ y sont comptés séparément.
 */
export function ReviewBanner({ summary, canOpen, filtered, onFilter, onShowFaqs, onOpened }: ReviewBannerProps) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [opening, setOpening] = useState(false);

  const open = async () => {
    setOpening(true);
    try {
      const res = await reviewApi.openBase();
      setConfirming(false);
      onOpened({ articles: res.opened, faqs: res.faqs?.opened ?? 0 });
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setOpening(false);
    }
  };

  return (
    <section className="review-banner" aria-labelledby="review-banner-title">
      <div className="review-banner__text">
        <h2 id="review-banner-title" className="review-banner__title">Votre base est en relecture</h2>
        <p className="review-banner__counts">{reviewCountsLine(summary)}</p>
      </div>
      <div className="review-banner__actions">
        {!filtered && summary.inReview > 0 && <Button variant="secondary" size="md" onClick={onFilter}>Voir les articles en relecture</Button>}
        {faqsOf(summary).inReview > 0 && <Button variant="secondary" size="md" onClick={onShowFaqs}>Voir les FAQ en relecture</Button>}
        {canOpen && <Button variant="primary" size="md" onClick={() => setConfirming(true)}>Ouvrir la base</Button>}
      </div>
      {confirming && (
        <ConfirmDialog
          title="Ouvrir la base à vos conseillers ?"
          description={openBaseText(summary)}
          confirmLabel="Ouvrir la base"
          variant="primary"
          loading={opening}
          onConfirm={() => { void open(); }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </section>
  );
}

/** Le message qui suit « Ouvrir la base ». */
export function OpenedNotice({ opened }: { opened: Opened }) {
  return <Alert tone="success" className="review-banner__done">{openedLine(opened)}</Alert>;
}
