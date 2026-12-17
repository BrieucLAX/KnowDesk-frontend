import React from 'react';
import { MessageSquare } from 'lucide-react';
import { Badge, type BadgeTone } from '../../../shared/components/ui/StatusBadge';
import type { ArticleReview, ArticleStatus } from '../types';
import { missingSentence, STATE_LABEL, stateMarkLabel, toCompleteLabel, type MissingPart, type StateMark } from '../lib/states';
import './review.css';

export const UNVERIFIED_SENTENCE = 'Cet article n\'a pas été vérifié pendant l\'onboarding.';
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
  /** Une FAQ non vérifiée pendant l'onboarding ; pour un article, `review.signal` le dit. */
  unverified?:     boolean;
  /** Absent : sans le nombre de commentaires (page de lecture, qui les montre). */
  comments?:       boolean;
}

/** En relecture, et pas vérifié pendant l'onboarding ; un contenu vide a déjà son repère. */
const isUnverified = ({ status, review, missing, unverified }: Pick<MarksProps, 'status' | 'review' | 'missing' | 'unverified'>) =>
  status === 'in_review' && missing.length === 0 && (unverified === true || review?.signal === 'non_relu');

/** Les repères d'un contenu : « Vide », « N infos à compléter », « Non vérifié » (KD-79), commentaires. */
export function ArticleMarks({ status, review, missing, toCompleteCount, unverified, comments = true }: MarksProps) {
  const empty = missing.length > 0;
  const notVerified = isUnverified({ status, review, missing, unverified });
  const count = comments && status !== 'published' ? review?.comments ?? 0 : 0;
  if (!empty && toCompleteCount === 0 && !notVerified && count === 0) return null;
  return (
    <span className="review-badges">
      {empty && <Badge tone="warning" title={missingSentence(missing)}>Vide</Badge>}
      {toCompleteCount > 0 && <Badge tone="warning">{toCompleteLabel(toCompleteCount)}</Badge>}
      {notVerified && <Badge tone="warning">Non vérifié</Badge>}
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
  const notVerified = isUnverified({ status, review, missing });
  return (
    <div className="review-state" role="note">
      <ArticleMarks status={status} review={review} missing={missing} toCompleteCount={toCompleteCount} comments={false} />
      <p className="review-state__text">
        {missing.length > 0 ? `Cet article est vide. ${missingSentence(missing)}` : notVerified ? UNVERIFIED_SENTENCE : HIDDEN_SENTENCE}
      </p>
    </div>
  );
}
