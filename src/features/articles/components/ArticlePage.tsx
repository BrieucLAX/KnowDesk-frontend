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
import { ArrowLeft, Copy } from 'lucide-react';
import { Alert } from '../../../shared/components/ui/Alert';
import { InternalCard } from '../../../shared/components/ui/Origin';
import { Button } from '../../../shared/components/ui/Button';
import { Input } from '../../../shared/components/ui/Input';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { RichTextEditor } from '../../editor/components/RichTextEditor';
import { reviewApi } from '../api/reviewApi';
import { ArticleStatusBadge, ReviewState } from './ReviewMarks';
import { McpDraftNote } from './McpDraftMarks';
import { ArticleComments } from './ArticleComments';
import { ReportDialog } from '../../reports/components/ReportDialog';
import { ArticleEssentiel } from './ArticleEssentiel';

interface ArticlePageProps {
  articleId: string;
  onBack?:   () => void;
  onEdit?:   (articleId: string) => void;
  /** Un lien du texte vers un autre article de la base. */
  onOpenArticle?: (articleId: string) => void;
}

export function ArticlePage({ articleId, onBack, onEdit, onOpenArticle }: ArticlePageProps) {
  const role    = useAuthStore(selectUserRole);
  const isAdmin = role === 'admin' || role === 'manager';
  const { state, reload } = useArticle(articleId);
  // Administrateurs et responsables : eux seuls restaurent.
  const versions = useArticleHistory(articleId, state.status === 'success' ? state.data.version : null, isAdmin);
  const [toRestore, setToRestore] = useState<number | null>(null);
  const [restoring, setRestoring] = useState(false);
  const toast = useToast();
  /** Lot 5b : un relecteur modifie sur place le titre et le texte d'un article en relecture. */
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

  const handleCopyLink = useCallback(() => {
    navigator.clipboard?.writeText(window.location.href);
  }, []);

  if (state.status === 'idle' || state.status === 'loading') {
    return (
      <div className="article-page article-page--loading" aria-busy="true">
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
  const canReviewEdit = role === 'reviewer' && article.review?.inReview === true;

  const saveDraft = async () => {
    if (!draft) return;
    if (!draft.title.trim()) { toast.error('Le titre est requis.'); return; }
    setSaving(true);
    try {
      await reviewApi.saveText(article.id, draft.title.trim(), draft.html);
      setDraft(null);
      toast.success('Article enregistré.');
      reload();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <article className="article-page" aria-labelledby="article-title">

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
          <ArticleStatusBadge status={article.status} review={article.review} />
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
        <ReviewState review={article.review} />
        <McpDraftNote trace={article.mcpDraft} status={article.status} onOpenArticle={onOpenArticle} />
        {/* KD-49 : « L'essentiel », en haut de l'article publié. */}
        {article.status === 'published' && draft === null && (
          <ArticleEssentiel articleId={article.id} essentiel={article.essentiel ?? null} canEdit={isAdmin} />
        )}
        {isOlderThan(article.updatedAt, 90) && !article.review?.inReview && (
          <Alert tone="warning" role="note" className="article-page__stale-warning">
            Cet article n'a pas été mis à jour depuis plus de 90 jours. Vérifiez les informations avant de les communiquer.
          </Alert>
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

      {/* Lot 5b : commentaires d'un article publié pour relecture */}
      {article.review && <ArticleComments articleId={article.id} />}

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

    </article>
  );
}

function isOlderThan(isoString: string, days: number): boolean {
  if (!isoString) return false;
  const ms = Date.now() - new Date(isoString).getTime();
  return ms > days * 86_400_000;
}

