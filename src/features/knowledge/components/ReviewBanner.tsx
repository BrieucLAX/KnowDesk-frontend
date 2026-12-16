import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../../shared/components/ui/Button';
import { ConfirmDialog } from '../../../shared/components/ui/ConfirmDialog';
import { Alert } from '../../../shared/components/ui/Alert';
import { useToast } from '../../../shared/lib/useToast';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { useAuthStore, selectUserRole } from '../../../store/authStore';
import { reviewApi, type KindProgress, type ReviewSummary } from '../../articles/api/reviewApi';
import type { ContentKind } from '../../articles/lib/contentKinds';
import { canPublishArticles, canReviewArticles } from '../../articles/lib/states';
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

// ── « Ouvrir la base » ───────────────────────────────────────

/** « 30 articles et 12 FAQ », ou le seul type qui reste. */
const bothCounts = (articles: number, faqs: number): string =>
  [...(articles > 0 || faqs === 0 ? [articlesLabel(articles)] : []), ...(faqs > 0 ? [faqsLabel(faqs)] : [])].join(' et ');
/** L'accord d'un participe : féminin s'il n'y a que des FAQ. */
const agree = (word: string, articles: number, faqs: number) => `${word}${articles === 0 && faqs > 0 ? 'e' : ''}${s(articles + faqs)}`;

/**
 * Ce que « Ouvrir la base » publie : la base initiale seulement, contenus vides exceptés. Le bandeau
 * compte aussi ce qui a été ajouté ensuite, d'où la dernière phrase quand les nombres diffèrent.
 */
export function openBaseText(summary: ReviewSummary): string {
  const faqs = summary.faqs ?? { inReview: 0, toComplete: 0 };
  const a = summary.inReview - summary.toComplete;
  const f = faqs.inReview - faqs.toComplete;
  const many = a + f > 1;
  const opened = a + f === 0 ? 'Aucun contenu à publier pour le moment.'
    : `${bothCounts(a, f)} de votre base initiale, ${agree('validé', a, f)} ou non, ${many ? 'seront' : 'sera'} ${agree('publié', a, f)} et visible${s(a + f)} de vos conseillers, et de vos clients selon leur usage.`;
  const empty = summary.toComplete + faqs.toComplete;
  const kept = [
    ...(summary.toComplete > 0 ? [`${articlesLabel(summary.toComplete)} vide${s(summary.toComplete)}`] : []),
    ...(faqs.toComplete > 0 ? [`${faqsLabel(faqs.toComplete)} vide${s(faqs.toComplete)}`] : []),
  ];
  const p = summary.progress;
  const others = p ? p.articles.inReview + p.articles.validated + p.faqs.inReview + p.faqs.validated - summary.inReview - faqs.inReview : 0;
  return [
    opened,
    ...(kept.length > 0 ? [`${kept.join(' et ')} ${empty > 1 ? 'ne seront pas publiés' : 'ne sera pas publié'}.`] : []),
    ...(others > 0 ? ['Les contenus ajoutés ensuite ne sont pas concernés.'] : []),
  ].join(' ');
}

/** Ce que « Ouvrir la base » a publié. */
export interface Opened { articles: number; faqs: number }
export const openedLine = ({ articles, faqs }: Opened) => `Base ouverte : ${bothCounts(articles, faqs)} ${agree('publié', articles, faqs)}.`;

// ── Le bandeau ───────────────────────────────────────────────

function ProgressRow({ kind, progress }: { kind: ContentKind; progress: KindProgress }) {
  const line = progressLine(kind, progress);
  if (!line) return null;
  return (
    <div className="review-banner__row">
      <p className="review-banner__line"><strong>{line.left}</strong> · {line.validated} · {line.inReview}</p>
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
  page:     ContentKind;
  /** Relu à chaque changement de cette valeur (publication, archivage, annulation…). */
  version:  number;
  /** L'onglet « En relecture » de cette page, sans autre filtre. */
  onShow:   () => void;
  /** Après « Ouvrir la base » : la page relit sa liste. */
  onOpened: () => void;
}

/**
 * L'avancement de la relecture (KD-76), en haut des pages Articles et FAQ, pour ceux qui relisent :
 * une ligne et une barre par type, ce qui est à regarder avant de publier, et « Ouvrir la base »
 * (administrateur et responsable, après confirmation). Rien n'est calculé ici : les nombres, et le fait
 * de le montrer (`visible`), viennent de `GET /articles/review`.
 */
export function ReviewBanner({ page, version, onShow, onOpened }: ReviewBannerProps) {
  const role = useAuthStore(selectUserRole);
  const toast = useToast();
  const navigate = useNavigate();
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [opening, setOpening] = useState(false);
  const [opened, setOpened] = useState<Opened | null>(null);
  const reads = canReviewArticles(role);

  // Un échec garde ce qui est affiché : le bandeau n'est pas critique.
  useEffect(() => {
    if (!reads) return;
    let alive = true;
    reviewApi.getReviewSummary().then(r => { if (alive) setSummary(r); }).catch(() => {});
    return () => { alive = false; };
  }, [reads, version]);

  const open = async () => {
    setOpening(true);
    try {
      const res = await reviewApi.openBase();
      setConfirming(false);
      setSummary(res.summary);
      setOpened({ articles: res.opened, faqs: res.faqs?.opened ?? 0 });
      onOpened();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setOpening(false);
    }
  };

  const progress = reads ? summary?.progress : undefined;
  const watch = progress && toWatchLine(progress);
  const show = (kind: ContentKind) => (kind === page ? onShow() : navigate(REVIEW_URL[kind]));

  return (
    <>
      {opened && <Alert tone="success" className="review-banner__done">{openedLine(opened)}</Alert>}
      {summary && progress?.visible && (
        <section className="review-banner" aria-label="Avancement de la relecture">
          <ProgressRow kind="article" progress={progress.articles} />
          <ProgressRow kind="faq" progress={progress.faqs} />
          {watch && <p className="review-banner__watch">{watch}</p>}
          <div className="review-banner__actions">
            {progress.articles.inReview > 0 && <Button variant="secondary" size="md" onClick={() => show('article')}>{showLabel('article', progress.articles.inReview)}</Button>}
            {progress.faqs.inReview > 0 && <Button variant="secondary" size="md" onClick={() => show('faq')}>{showLabel('faq', progress.faqs.inReview)}</Button>}
            {canPublishArticles(role) && <Button variant="primary" size="md" onClick={() => setConfirming(true)}>Ouvrir la base</Button>}
          </div>
          {confirming && (
            <ConfirmDialog
              title="Ouvrir la base à vos conseillers ?" description={openBaseText(summary)}
              confirmLabel="Ouvrir la base" variant="primary" loading={opening}
              onConfirm={() => { void open(); }} onCancel={() => setConfirming(false)}
            />
          )}
        </section>
      )}
    </>
  );
}
