import React from 'react';
import { MessageSquare } from 'lucide-react';
import { Badge, type BadgeTone } from '../../../shared/components/ui/StatusBadge';
import type { ArticleReview, ArticleStatus } from '../types';
import { missingSentence, STATE_LABEL, stateMarkLabel, toCompleteLabel, type MissingPart, type StateMark } from '../lib/states';
import './review.css';

export const NOT_REVIEWED_SENTENCE = 'Signalé aux relecteurs : pas encore relu par le chargé qualité.';
export const HIDDEN_SENTENCE = 'Vos conseillers et vos clients ne voient pas encore cet article.';

export const commentsLabel = (n: number) => `${n} commentaire${n > 1 ? 's' : ''}`;

/** Validé porte la coche verte ; Publié, la teinte de l'app (maquette 11). */
const TONE: Readonly<Record<ArticleStatus, BadgeTone>> = {
  draft: 'neutral', in_review: 'info', validated: 'success', published: 'primary', archived: 'neutral',
};

/** L'état d'un article (KD-80) : un seul, toujours écrit. */
export function ArticleStatusBadge({ status }: { status: ArticleStatus }) {
  return <Badge tone={TONE[status]}>{STATE_LABEL[status]}</Badge>;
}

/** « Camille R., le 15 déc. » : qui a validé ou publié ; rien si on ne le sait pas. */
export function StateMarkText({ mark }: { mark: StateMark | null | undefined }) {
  return mark ? <span className="state-mark">{stateMarkLabel(mark)}</span> : null;
}

interface MarksProps {
  status:          ArticleStatus;
  review?:         ArticleReview | null;
  missing:         readonly MissingPart[];
  toCompleteCount: number;
  /** Absent : sans le nombre de commentaires (page de lecture, qui les montre). */
  comments?:       boolean;
}

/** Les repères d'un article : « Vide », « N infos à compléter », « Non relu », commentaires. */
export function ArticleMarks({ status, review, missing, toCompleteCount, comments = true }: MarksProps) {
  const empty = missing.length > 0;
  const notReviewed = status === 'in_review' && !empty && review?.signal === 'non_relu';
  const count = comments && status !== 'published' ? review?.comments ?? 0 : 0;
  if (!empty && toCompleteCount === 0 && !notReviewed && count === 0) return null;
  return (
    <span className="review-badges">
      {empty && <Badge tone="warning" title={missingSentence(missing)}>Vide</Badge>}
      {toCompleteCount > 0 && <Badge tone="warning">{toCompleteLabel(toCompleteCount)}</Badge>}
      {notReviewed && <Badge tone="warning">Non relu</Badge>}
      {count > 0 && (
        <span className="review-badges__comments" aria-label={commentsLabel(count)}>
          <MessageSquare size={14} aria-hidden="true" />{count}
        </span>
      )}
    </span>
  );
}

/** En haut d'un article en relecture ou validé : qui ne le voit pas encore, et ce qui est signalé. */
export function ReviewState({ status, review, missing, toCompleteCount }: MarksProps) {
  if (status !== 'in_review' && status !== 'validated') return null;
  const notReviewed = status === 'in_review' && missing.length === 0 && review?.signal === 'non_relu';
  return (
    <div className="review-state" role="note">
      <ArticleMarks status={status} review={review} missing={missing} toCompleteCount={toCompleteCount} comments={false} />
      <p className="review-state__text">
        {missing.length > 0 ? `Cet article est vide. ${missingSentence(missing)}` : notReviewed ? NOT_REVIEWED_SENTENCE : HIDDEN_SENTENCE}
      </p>
    </div>
  );
}
