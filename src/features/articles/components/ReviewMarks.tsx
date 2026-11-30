import React from 'react';
import { MessageSquare } from 'lucide-react';
import { Badge, StatusBadge } from '../../../shared/components/ui/StatusBadge';
import type { ArticleReview, ArticleReviewSignal, ArticleStatus } from '../types';
import './review.css';

/** Libellés de la base en relecture (lot 5b, US 6.1 et 6.2). */
export const IN_REVIEW_LABEL = 'En relecture';
export const SIGNAL_LABEL: Readonly<Record<ArticleReviewSignal, string>> = {
  non_relu:    'Non relu',
  a_completer: 'À compléter',
};
export const SIGNAL_SENTENCE: Readonly<Record<ArticleReviewSignal, string>> = {
  non_relu:    'Signalé aux relecteurs : pas encore relu par le chargé qualité.',
  a_completer: 'À compléter : cet article est vide.',
};
export const IN_REVIEW_SENTENCE = 'Cet article est en relecture : vos conseillers et vos clients ne le voient pas encore.';

export const commentsLabel = (n: number) => `${n} commentaire${n > 1 ? 's' : ''}`;

/**
 * Le statut d'un article (« Publié », « Brouillon », « Archivé »), sauf en relecture : l'article y
 * est un brouillon, mais seuls « En relecture » et son signalement (`ReviewBadges`) sont montrés.
 */
export function ArticleStatusBadge({ status, review }: { status: ArticleStatus; review?: ArticleReview | null }) {
  if (review?.inReview) return null;
  return <StatusBadge status={status} />;
}

/** Les marques d'un article en relecture sur une ligne de la liste ; rien hors relecture. */
export function ReviewBadges({ review }: { review?: ArticleReview | null }) {
  if (!review?.inReview) return null;
  return (
    <span className="review-badges">
      <Badge tone="info">{IN_REVIEW_LABEL}</Badge>
      {review.signal && <Badge tone="warning">{SIGNAL_LABEL[review.signal]}</Badge>}
      {review.comments > 0 && (
        <span className="review-badges__comments" aria-label={commentsLabel(review.comments)}>
          <MessageSquare size={14} aria-hidden="true" />{review.comments}
        </span>
      )}
    </span>
  );
}

/** L'état de relecture en haut d'un article : « En relecture » et, s'il y en a un, le signalement. */
export function ReviewState({ review }: { review?: ArticleReview | null }) {
  if (!review?.inReview) return null;
  return (
    <div className="review-state" role="note">
      <ReviewBadges review={{ ...review, comments: 0 }} />
      <p className="review-state__text">{review.signal ? SIGNAL_SENTENCE[review.signal] : IN_REVIEW_SENTENCE}</p>
    </div>
  );
}
