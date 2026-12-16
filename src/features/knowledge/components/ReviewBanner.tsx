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

/** « N articles de la base initiale en relecture · N non relus · N vides · N commentaires » : ceux que « Ouvrir la base » publie. */
export function reviewCountsLine(s: ReviewSummary): string {
  return [
    plural(s.inReview, 'article de la base initiale en relecture', 'articles de la base initiale en relecture'),
    plural(s.notReviewed, 'non relu', 'non relus'),
    `${s.toComplete} vide${s.toComplete > 1 ? 's' : ''}`,
    commentsLabel(s.comments),
  ].join(' · ');
}

/** Le texte de la confirmation de « Ouvrir la base ». */
export function openBaseText(s: ReviewSummary): string {
  const toOpen = s.inReview - s.toComplete;
  const opened = `${plural(toOpen, 'article', 'articles')}, relus ou non, ${toOpen > 1 ? 'seront publiés' : 'sera publié'} et visibles de vos conseillers, et de vos clients selon leur usage.`;
  const kept = s.toComplete > 0
    ? ` ${plural(s.toComplete, 'article vide reste', 'articles vides restent')} en relecture.`
    : '';
  return `${opened}${kept}`;
}

export const openedLine = (n: number) => `Base ouverte : ${plural(n, 'article publié', 'articles publiés')}.`;

interface ReviewBannerProps {
  summary:  ReviewSummary;
  /** Administrateur seulement : « Ouvrir la base ». */
  canOpen:  boolean;
  filtered: boolean;
  onFilter: () => void;
  onOpened: (opened: number) => void;
}

/**
 * Bandeau de la base en relecture (lot 5b, US 6.2) : les nombres, le filtre « En relecture » et
 * « Ouvrir la base » (administrateur, après confirmation).
 */
export function ReviewBanner({ summary, canOpen, filtered, onFilter, onOpened }: ReviewBannerProps) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [opening, setOpening] = useState(false);

  const open = async () => {
    setOpening(true);
    try {
      const res = await reviewApi.openBase();
      setConfirming(false);
      onOpened(res.opened);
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
        {!filtered && <Button variant="secondary" size="md" onClick={onFilter}>Voir les articles en relecture</Button>}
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
export function OpenedNotice({ opened }: { opened: number }) {
  return <Alert tone="success" className="review-banner__done">{openedLine(opened)}</Alert>;
}
