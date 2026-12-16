import React, { useCallback, useEffect, useState } from 'react';
import { ArticleVersionHistory } from './ArticleVersionHistory';
import '../articles.css';
import { ArticleFaqSection }    from './ArticleFaqSection';
import { Skeleton }       from '../../../shared/components/ui/Skeleton';
import { NotFoundPage } from '../../../shared/components/ui/NotFoundPage';
import { useArticle }           from '../hooks/useArticle';
import { useArticleHistory }    from '../hooks/useArticleHistory';
import { ConfirmDialog }        from '../../../shared/components/ui/ConfirmDialog';
import { apiClient }           from '../../../shared/lib/apiClient';
import { useToast }            from '../../../shared/lib/useToast';
import { trackEvent }           from '../../../shared/lib/trackEvent';
import { linkedArticleId, sanitizeArticleHtml } from '../../../shared/lib/sanitize';
import { useAuthStore, selectUserRole } from '../../../store/authStore';
import { formatRelative }       from '../../../shared/lib/formatDate';
import { ArrowLeft, ChevronLeft, ChevronRight, Copy } from 'lucide-react';
import { InternalCard } from '../../../shared/components/ui/Origin';
import { Button } from '../../../shared/components/ui/Button';
import { Input } from '../../../shared/components/ui/Input';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { RichTextEditor } from '../../editor/components/RichTextEditor';
import { reviewApi } from '../api/reviewApi';
import { ArticleMarks, ArticleStatusBadge, ReviewState, StateMarkText } from './ReviewMarks';
import { PublicationNotice } from './PublicationNotice';
import { ArticleTimeline } from './ArticleTimeline';
import { ActionBar } from '../../../shared/components/ui/ActionBar';
import { usePublish, useSendToReview } from '../hooks/usePublish';
import { useValidation } from '../hooks/useValidation';
import { KIND, type Goal } from '../lib/contentKinds';
import type { PublishedArticle } from '../api/publicationApi';
import { nextToPublish } from '../lib/nextToPublish';
import { usePublicationNotice } from '../lib/publicationNotice';
import { ensureSequence, positionOf, type Position } from '../lib/sequence';
import { canPublishArticles, canReviewArticles, isEmptyHtml, isMissingTitle, isUnpublished, mayPublish, mayReturnToReview, maySendToReview, mayValidate, missingSentence } from '../lib/states';
import { McpDraftNote } from './McpDraftMarks';
import { ArticleComments } from './ArticleComments';
import { ReportDialog } from '../../reports/components/ReportDialog';
import { ArticleEssentiel } from './ArticleEssentiel';
import type { ArticleStatus } from '../types';

interface ArticlePageProps {
  articleId: string;
  onBack?:   () => void;
  onEdit?:   (articleId: string) => void;
  /** Un lien du texte vers un autre article de la base. */
  onOpenArticle?: (articleId: string) => void;
  /** Retour à la liste des articles, une fois le dernier publié (KD-74). */
  onBackToList?: () => void;
}

export function ArticlePage({ articleId, onBack, onEdit, onOpenArticle, onBackToList }: ArticlePageProps) {
  const role    = useAuthStore(selectUserRole);
  const isAdmin = role === 'admin' || role === 'manager';
  const { state, reload, refresh } = useArticle(articleId);
  // Administrateurs et responsables : eux seuls restaurent.
  const versions = useArticleHistory(articleId, state.status === 'success' ? state.data.version : null, isAdmin);
  const [toRestore, setToRestore] = useState<number | null>(null);
  const [restoring, setRestoring] = useState(false);
  const toast = useToast();
  /** Un relecteur modifie sur place le titre et le texte d'un article pas encore publié. */
  const [draft, setDraft] = useState<{ title: string; html: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [reporting, setReporting] = useState(false);

  // Tracking analytics : on consigne une vue dès qu'un article est ouvert.
  useEffect(() => {
    if (articleId) trackEvent('article.view', { targetType: 'article', targetId: articleId });
  }, [articleId]);
  const handleRestore = useCallback(async (version: number) => {
    setRestoring(true);
    try {
      await apiClient.post(`/articles/${articleId}/versions/${version}/restore`, {});
      toast.success(`Version ${version} restaurée.`);
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Restauration impossible. Réessayez dans un instant.');
    } finally {
      setRestoring(false);
      setToRestore(null);
    }
  }, [articleId, reload, toast]);

  // ── États et publication (KD-80, KD-74) ───────────────────────
  const status = state.status === 'success' ? state.data.status : null;
  const [position, setPosition] = useState<Position | null>(null);
  const undone = usePublicationNotice(s => s.undone);
  /** Un relecteur valide : sa suite est celle des articles en relecture ; qui publie, celle des articles à publier. */
  const goal: Goal = canPublishArticles(role) ? 'publish' : 'review';

  // « Article 13 sur 31 » : la suite posée par la liste, sinon celle du back (lien direct).
  useEffect(() => {
    if (!status || !canReviewArticles(role)) return;
    let alive = true;
    setPosition(positionOf(articleId, 'article', goal));
    ensureSequence({ id: articleId, status }).then(() => { if (alive) setPosition(positionOf(articleId, 'article', goal)); }).catch(() => {});
    return () => { alive = false; };
  }, [articleId, status, role, goal, undone]);

  // « Annuler » : l'article montré reprend son état d'avant.
  const undoneHere = undone?.articleId === articleId ? undone.at : null;
  useEffect(() => { if (undoneHere) refresh(); }, [undoneHere, refresh]);

  const goToNext = useCallback(async () => {
    const id = await nextToPublish(articleId, 'article', goal);
    if (id) {
      window.scrollTo(0, 0);
      onOpenArticle?.(id);
      return;
    }
    usePublicationNotice.getState().setNothingLeft('article', goal);
    (onBackToList ?? onBack)?.();
  }, [articleId, goal, onOpenArticle, onBackToList, onBack]);

  const handlePublished = useCallback((_: PublishedArticle, next: boolean) => {
    if (next) void goToNext(); else refresh();
  }, [goToNext, refresh]);
  const { publish, publishing, alertDialog } = usePublish({ onPublished: handlePublished, onStale: refresh });
  const { send, sending } = useSendToReview();
  const handleValidated = useCallback((_: string, next: boolean) => { if (next) void goToNext(); else refresh(); }, [goToNext, refresh]);
  const { validate, returnToReview, working, alertDialog: validateDialog } = useValidation({ onValidated: handleValidated, onChanged: refresh });

  const handleCopyLink = useCallback(() => {
    navigator.clipboard?.writeText(window.location.href);
  }, []);

  if (state.status === 'idle' || state.status === 'loading') {
    return (
      <div className="article-page article-page--loading" aria-busy="true">
        <PublicationNotice currentArticleId={articleId} />
        <div className="article-page__back-row">
          <Skeleton className="sk-back" />
        </div>
        <div className="article-page__header">
          <Skeleton className="sk-title" />
          <Skeleton className="sk-meta" />
        </div>
        <div className="article-page__body">
          <Skeleton className="sk-p" />
          <Skeleton className="sk-p sk-p--short" />
          <Skeleton className="sk-p" />
        </div>
      </div>
    );
  }

if (state.status === 'error') {
  return (
    <NotFoundPage
      title="Article introuvable"
      description={state.message}
      onBack={onBack}
      backLabel="Retour"
    />
  );
}


  const article = state.data;
  const canReviewEdit = role === 'reviewer' && isUnpublished(article.status);
  const empty = article.missing.length > 0;
  const canPublish = mayPublish(role, article);
  const canSend = maySendToReview(role, article);
  const canValidate = mayValidate(role, article);
  const canReturn = mayReturnToReview(role, article);
  const busy = sending || publishing !== null || working !== null;
  const target = { id: article.id, title: article.title, status: article.status };
  const marks = { status: article.status, review: article.review, missing: article.missing, toCompleteCount: article.toComplete.length };

  const saveDraft = async (thenSend = false) => {
    if (!draft) return;
    if (!draft.title.trim()) { toast.error('Le titre est requis.'); return; }
    if (thenSend && (isMissingTitle(draft.title) || isEmptyHtml(draft.html))) {
      toast.error(missingSentence([...(isMissingTitle(draft.title) ? ['title' as const] : []), ...(isEmptyHtml(draft.html) ? ['content' as const] : [])]));
      return;
    }
    setSaving(true);
    try {
      const saved = await reviewApi.saveText(article.id, draft.title.trim(), draft.html);
      setDraft(null);
      if (!thenSend) toast.success(article.status === 'validated' && saved?.status === 'in_review' ? KIND.article.backInReview : 'Article enregistré.');
      else await send(article.id);
      reload();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <article className="article-page" aria-labelledby="article-title">
      {alertDialog}
      {validateDialog}
      <PublicationNotice currentArticleId={article.id} />

      {/* Breadcrumb + actions */}
      <div className="article-page__topbar">
        <nav className="article-page__breadcrumb" aria-label="Fil d'Ariane">
          {onBack && (
            <button className="article-page__back-btn icon-label" onClick={onBack}>
              <ArrowLeft size={16} />Base de connaissance
            </button>
          )}
          <span className="article-page__breadcrumb-sep" aria-hidden="true">/</span>
          <span className="article-page__breadcrumb-cat">{article.categoryName}</span>
        </nav>

        <div className="article-page__actions">
          {position && onOpenArticle && (
            <div className="article-position" role="group" aria-label="Position dans la liste">
              <button type="button" aria-label="Article précédent" disabled={!position.previous} onClick={() => onOpenArticle(position.previous!)}><ChevronLeft size={20} /></button>
              <span>{position.label}</span>
              <button type="button" aria-label="Article suivant" disabled={!position.next} onClick={() => onOpenArticle(position.next!)}><ChevronRight size={20} /></button>
            </div>
          )}
          <button
            className="article-page__action-btn"
            onClick={handleCopyLink}
            aria-label="Copier le lien"
            title="Copier le lien"
          >
            <Copy size={16} />
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => onEdit?.(article.id)}
              className="article-page__edit-btn"
              aria-label="Modifier cet article"
            >
              Modifier
            </button>
          )}
          {canReviewEdit && draft === null && (
            <button
              type="button"
              onClick={() => setDraft({ title: article.title, html: article.content })}
              className="article-page__edit-btn"
              aria-label="Modifier cet article"
            >
              Modifier
            </button>
          )}
        </div>
      </div>

      {/* Header */}
      <header className="article-page__header">
        <div className="article-page__header-meta">
          <ArticleStatusBadge status={article.status} />
          <StateMarkText mark={article.stateMark} />
          {article.status === 'draft' && <ArticleMarks {...marks} comments={false} />}
          <span className="article-page__version">v{article.version}</span>
        </div>
        <h1 id="article-title" className="article-page__title">
          {article.title}
        </h1>
        <p className="article-page__meta">
          <span>Par {article.authorName}</span>
          <span aria-hidden="true"> · </span>
          <time dateTime={article.updatedAt}>
            Mis à jour {formatRelative(article.updatedAt)}
          </time>
        </p>
        {article.tags && article.tags.length > 0 && (
          <div className="article-page__tags" aria-label="Tags de l'article">
            {article.tags.map(tag => (
              <span key={tag} className="chip chip--readonly">{tag}</span>
            ))}
          </div>
        )}
        {article.visibility === 'internal' && (
          <InternalCard className="article-page__internal">
            <p className="article-page__internal-text">Cet article n'est visible que par votre équipe.</p>
          </InternalCard>
        )}
        <ReviewState {...marks} />
        <McpDraftNote trace={article.mcpDraft} status={article.status} onOpenArticle={onOpenArticle} />
        {/* KD-49 : « L'essentiel », en haut de l'article publié. */}
        {article.status === 'published' && draft === null && (
          <ArticleEssentiel articleId={article.id} essentiel={article.essentiel ?? null} canEdit={isAdmin} />
        )}
      </header>

      {/* Article body */}
      {draft !== null ? (
        <div className="article-review-edit">
          <Input
            id="article-review-title" label="Titre" value={draft.title}
            onChange={e => setDraft(d => d && { ...d, title: e.target.value })}
          />
          <RichTextEditor value={draft.html} onChange={html => setDraft(d => d && { ...d, html })} toolbar="review" />
          <div className="article-review-edit__actions">
            <Button variant="secondary" size="md" onClick={() => setDraft(null)} disabled={saving}>Annuler</Button>
            {canSend && <Button variant="secondary" size="md" onClick={() => { void saveDraft(true); }} disabled={saving}>Enregistrer et envoyer en relecture</Button>}
            <Button variant="primary" size="md" onClick={() => { void saveDraft(); }} loading={saving}>Enregistrer</Button>
          </div>
        </div>
      ) : (
<div
  className="article-page__body article-content"
  dangerouslySetInnerHTML={{ __html: sanitizeArticleHtml(article.content) }}
  onClick={e => {
    // Ouvert dans l'app, sans recharger la page ; Ctrl ou Cmd + clic garde le nouvel onglet.
    if (!onOpenArticle || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const linked = linkedArticleId((e.target as HTMLElement).closest('a')?.getAttribute('href'));
    if (!linked) return;
    e.preventDefault();
    onOpenArticle(linked);
  }}
/>
      )}

      {/* Commentaires : tout article à relire, et ceux qui en ont déjà. */}
      {(article.review || isUnpublished(article.status)) && <ArticleComments articleId={article.id} count={article.review?.comments ?? 0} />}

      {canReviewArticles(role) && <ArticleTimeline articleId={article.id} version={`${article.status}-${article.version}`} />}

      {/* FAQ section */}
      <ArticleFaqSection faqs={article.faqs ?? []} />

      {/* Version history */}
      <ArticleVersionHistory
        versions={versions}
        currentVersion={article.version}
        canRestore={isAdmin}
        onRestore={isAdmin
          ? setToRestore
          : undefined
        }
      />
      {toRestore !== null && (
        <ConfirmDialog
          title={`Restaurer la version ${toRestore} ?`}
          description="L'article reprend le contenu de cette version et repasse en brouillon : vos conseillers ne le voient plus tant que vous ne l'avez pas publié."
          confirmLabel="Restaurer" variant="primary" loading={restoring}
          onConfirm={() => { void handleRestore(toRestore); }} onCancel={() => setToRestore(null)}
        />
      )}

      {/* Report button */}
      {article.status === 'published' && (
        <div className="article-page__footer">
          <button type="button" className="article-page__report" onClick={() => setReporting(true)}>
            Signaler une information incorrecte
          </button>
        </div>
      )}
      {reporting && <ReportDialog article={article} onClose={() => setReporting(false)} />}

      {/* KD-74, KD-75 : publier ou valider sans passer par l'éditeur. Un article vide ne se publie ni ne se valide : la barre dit ce qui manque. */}
      {draft === null && (canPublish || canSend || canValidate || (article.status === 'validated' && canReviewArticles(role))) && (
        <ActionBar note={empty ? `${missingSentence(article.missing)} Complétez l'article avant de ${canPublish ? 'le publier' : canValidate ? 'le valider' : 'l\'envoyer en relecture'}.` : canPublish || article.status === 'validated' ? PUBLISH_NOTE[article.status] : canValidate ? KIND.article.reviewerNote : undefined}>
          {canReturn && (
            <Button
              variant={canPublish ? 'ghost' : 'secondary'} size="md" disabled={busy && working !== 'return'} loading={working === 'return'}
              onClick={() => { void returnToReview(article.id); }}
            >Remettre en relecture</Button>
          )}
          {canValidate && (
            <Button
              variant={canPublish ? 'ghost' : 'secondary'} size="md" disabled={empty || (busy && working !== 'validate')} loading={working === 'validate'}
              onClick={() => { void validate(target); }}
            >Valider</Button>
          )}
          {canValidate && !canPublish && (
            <Button
              variant="primary" size="md" disabled={empty || (busy && working !== 'next')} loading={working === 'next'}
              onClick={() => { void validate(target, { next: true }); }}
            >Valider et passer au suivant</Button>
          )}
          {canPublish && (
            <Button
              variant="secondary" size="md" disabled={empty || (busy && publishing !== 'publish')} loading={publishing === 'publish'}
              onClick={() => { void publish(target); }}
            >Publier</Button>
          )}
          {canPublish && article.status !== 'draft' && (
            <Button
              variant="primary" size="md" disabled={empty || (busy && publishing !== 'next')} loading={publishing === 'next'}
              onClick={() => { void publish(target, { next: true }); }}
            >Publier et passer au suivant</Button>
          )}
          {canSend && (
            <Button
              variant="primary" size="md" disabled={empty || (busy && !sending)} loading={sending}
              onClick={() => { void send(article.id).then(sent => { if (sent) refresh(); }); }}
            >Envoyer en relecture</Button>
          )}
        </ActionBar>
      )}

    </article>
  );
}

/** Ce que « Publier » veut dire selon l'état (maquettes 12, 12b et 12d). */
const PUBLISH_NOTE: Partial<Record<ArticleStatus, string>> = {
  draft:     'Publier met l\'article en ligne sans relecture.',
  in_review: 'Publier vaut validation.',
  validated: KIND.article.alreadyValid,
};

