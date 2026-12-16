import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../../shared/components/ui/Button';
import { useAuthStore, selectUserRole } from '../../../store/authStore';
import { reviewApi, type KindProgress, type ReviewSummary } from '../../articles/api/reviewApi';
import type { ContentKind } from '../../articles/lib/contentKinds';
import { remainingLabel } from '../../articles/lib/bulkPublish';
import { canPublishArticles, canReviewArticles } from '../../articles/lib/states';
import { PublishRemainingDialog } from '../../articles/components/BulkPublishDialogs';
import '../../articles/components/review.css';

const s = (n: number) => (n > 1 ? 's' : '');
const articlesLabel = (n: number) => `${n} article${s(n)}`;
const faqsLabel = (n: number) => `${n} FAQ`;

// ── L'avancement (KD-76) ─────────────────────────────────────

/** « 31 articles restent à publier », « 12 validés sur 31 », « 19 en relecture » ; null : rien à publier. */
export function progressLine(kind: ContentKind, p: KindProgress) {
  const total = p.inReview + p.validated;
  if (total === 0) return null;
  return {
    total,
    left:      `${kind === 'faq' ? faqsLabel(total) : articlesLabel(total)} ${total > 1 ? 'restent' : 'reste'} à publier`,
    validated: `${p.validated} validé${kind === 'faq' ? 'e' : ''}${s(p.validated)} sur ${total}`,
    inReview:  `${p.inReview} en relecture`,
  };
}

/** « À regarder avant de publier : 1 article avec une information à compléter, 2 articles vides, 1 FAQ vide. » */
export function toWatchLine({ articles, faqs }: { articles: KindProgress; faqs: KindProgress }): string | null {
  const parts = [
    ...(articles.incomplete > 0 ? [`${articlesLabel(articles.incomplete)} avec une information à compléter`] : []),
    ...(articles.empty > 0 ? [`${articlesLabel(articles.empty)} vide${s(articles.empty)}`] : []),
    ...(faqs.incomplete > 0 ? [`${faqsLabel(faqs.incomplete)} avec une information à compléter`] : []),
    ...(faqs.empty > 0 ? [`${faqsLabel(faqs.empty)} vide${s(faqs.empty)}`] : []),
  ];
  return parts.length > 0 ? `À regarder avant de publier : ${parts.join(', ')}.` : null;
}

const showLabel = (kind: ContentKind, n: number) => (kind === 'faq'
  ? n > 1 ? `Voir les ${faqsLabel(n)} en relecture` : 'Voir la FAQ en relecture'
  : n > 1 ? `Voir les ${articlesLabel(n)} en relecture` : 'Voir l\'article en relecture');

// ── Le bandeau ───────────────────────────────────────────────

function ProgressRow({ kind, progress, onShow, onPublish }: {
  kind: ContentKind; progress: KindProgress; onShow: () => void;
  /** Absent pour un relecteur. */
  onPublish?: () => void;
}) {
  const line = progressLine(kind, progress);
  if (!line) return null;
  return (
    <div className="review-banner__row">
      <div className="review-banner__head">
        <p className="review-banner__line"><strong>{line.left}</strong> · {line.validated} · {line.inReview}</p>
        <div className="review-banner__actions">
          {progress.inReview > 0 && <Button variant="secondary" size="md" onClick={onShow}>{showLabel(kind, progress.inReview)}</Button>}
          {onPublish && <Button variant="primary" size="md" onClick={onPublish}>{remainingLabel(kind)}</Button>}
        </div>
      </div>
      <div
        className="review-banner__bar" role="progressbar" aria-label={kind === 'faq' ? 'FAQ validées' : 'Articles validés'}
        aria-valuemin={0} aria-valuemax={line.total} aria-valuenow={progress.validated} aria-valuetext={line.validated}
      >
        <span style={{ width: `${(progress.validated / line.total) * 100}%` }} />
      </div>
    </div>
  );
}

/** La page de chaque type, onglet « En relecture ». */
const REVIEW_URL: Readonly<Record<ContentKind, string>> = { article: '/knowledge?relecture=1', faq: '/faqs?relecture=1' };

interface ReviewBannerProps {
  /** La page qui porte le bandeau : il est le même sur les deux. */
  page:        ContentKind;
  /** Relu à chaque changement de cette valeur (publication, archivage, annulation…). */
  version:     number;
  /** L'onglet « En relecture » de cette page, sans autre filtre. */
  onShow:      () => void;
  /** Après « Publier les … restants » : la page relit sa liste et change `version`. */
  onPublished: () => void;
}

/**
 * L'avancement de la relecture (KD-76), en haut des pages Articles et FAQ, pour ceux qui relisent : une
 * ligne et une barre par type, avec « Publier les articles restants » ou « Publier les FAQ restantes »
 * (KD-78, administrateur et responsable), puis ce qui est à regarder avant de publier. Rien n'est calculé
 * ici : les nombres, et le fait de le montrer (`visible`), viennent de `GET /articles/review`.
 */
export function ReviewBanner({ page, version, onShow, onPublished }: ReviewBannerProps) {
  const role = useAuthStore(selectUserRole);
  const navigate = useNavigate();
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [publishing, setPublishing] = useState<ContentKind | null>(null);
  const reads = canReviewArticles(role);

  // Un échec garde ce qui est affiché : le bandeau n'est pas critique.
  useEffect(() => {
    if (!reads) return;
    let alive = true;
    reviewApi.getReviewSummary().then(r => { if (alive) setSummary(r); }).catch(() => {});
    return () => { alive = false; };
  }, [reads, version]);

  const progress = reads ? summary?.progress : undefined;
  const watch = progress && toWatchLine(progress);
  const show = (kind: ContentKind) => (kind === page ? onShow() : navigate(REVIEW_URL[kind]));
  const row = (kind: ContentKind, p: KindProgress) => (
    <ProgressRow kind={kind} progress={p} onShow={() => show(kind)} onPublish={canPublishArticles(role) ? () => setPublishing(kind) : undefined} />
  );

  return (
    <>
      {progress?.visible && (progressLine('article', progress.articles) || progressLine('faq', progress.faqs)) && (
        <section className="review-banner" aria-label="Avancement de la relecture">
          {row('article', progress.articles)}
          {row('faq', progress.faqs)}
          {watch && <p className="review-banner__watch">{watch}</p>}
        </section>
      )}
      {/* Hors du bandeau : il peut disparaître avant que le résultat soit lu. */}
      {publishing && <PublishRemainingDialog kind={publishing} onClose={() => setPublishing(null)} onDone={onPublished} />}
    </>
  );
}
