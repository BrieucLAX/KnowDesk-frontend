import React, { useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Info, Loader2 } from 'lucide-react';
import { Button } from '../../../../shared/components/ui/Button';
import { Input } from '../../../../shared/components/ui/Input';
import { Select } from '../../../../shared/components/ui/Select';
import { Skeleton } from '../../../../shared/components/ui/Skeleton';
import { ConfirmDialog } from '../../../../shared/components/ui/ConfirmDialog';
import { ActionMenu, type ActionMenuItem } from '../../../../shared/components/ui/ActionMenu';
import { ByYouBadge, KnowDeskMention } from '../../../../shared/components/ui/Origin';
import { useToast } from '../../../../shared/lib/useToast';
import { usePolling } from '../../../../shared/lib/usePolling';
import { getErrorMessage } from '../../../../shared/lib/apiErrors';
import { ApiError } from '../../../../shared/lib/apiClient';
import { cn } from '../../../../shared/lib/cn';
import { RichTextEditor } from '../../../editor/components/RichTextEditor';
import { onboardingApi } from '../../api/onboardingApi';
import { ProjectRefreshContext } from '../../lib/steps';
import { ALL_AUDIENCES, ARTICLE_HAS_ANSWERS, TITLE_REQUIRED } from '../../lib/planBoard';
import { unplacedAnswersTitle } from '../../lib/build';
import {
  articleTag, categoryOf, EMPTY_TEXT_REQUIRED, firstArticle, isEmptyHtml, LEFT_EMPTY_NOTICE, NO_SOURCE_NOTICE, progressLabel,
  REOPEN_NOTICE, REOPEN_NOTICE_IMPORTED, REVIEW_NOT_FOUND, REVIEW_POLL_MS, REVIEW_UNAVAILABLE, REVIEW_UNAVAILABLE_MESSAGE, REVIEW_WOULD_BE_ERASED, sourcePlace, sourcesLine, statusBadge, USAGE_HELP,
  USAGE_LABEL, WRITE_PLACEHOLDER, writtenBy, importedMention, ADDED_EMPTY_NOTICE,
  type ArticleUsage, type ReviewArticle, type ReviewPhrase, type ReviewState,
} from '../../lib/review';
import { TextArea } from '../TextArea';
import { ActionBarContent } from '../../../../shared/components/ui/ActionBar';
import { FIN_TITLE, finLead, PUBLICATION_UNAVAILABLE, PUBLICATION_UNAVAILABLE_MESSAGE, type PublicationState } from '../../lib/publication';
import { PublicationBar, PublishedScreen } from './Publication';
import { ArticleText, unplacedPhrases } from './ArticleText';
import './review.css';

interface ReviewViewProps {
  projectId:  string;
  planId:     string;
  /** Sans relecture (404 `REVIEW_NOT_FOUND`, 503 `REVIEW_UNAVAILABLE`) : l'affichage d'avant. */
  fallback:   React.ReactNode;
  knowledgeEnabled?: boolean;
  onOpenKnowledge?:  () => void;
  onGoToClarify:     (cardId?: string) => void;
  /** « Ajouter un document à la place » : l'étape 1. */
  onGoToDocuments?:  () => void;
  /** « Revenir au plan » réussi : l'étape 4. */
  onOpenPlan:        () => void;
  /** Lot 5b : l'en-tête de la page une fois la base publiée (écran de fin) ; null : celui de l'étape. */
  onHead?:           (head: { title: string; lead: string } | null) => void;
}

type Work = () => Promise<ReviewState>;
type Run = (work: Work, onError?: (err: unknown) => void) => Promise<boolean>;

/** Le message d'un refus : celui du back pour un 422 (sans le nom du champ), sinon celui de `apiErrors`. */
export function reviewErrorMessage(err: unknown): string {
  if (err instanceof ApiError && err.code === 'VALIDATION_ERROR' && err.message) return err.message.replace(/^[a-zA-Z]+ : /, '');
  return getErrorMessage(err);
}

/**
 * Étape 5 « Relisez vos articles » (lot 5a, US 5.1 à 5.5, maquette Relecture.dc.html), sur une
 * rédaction 0.4.0 : la liste des articles par catégorie à gauche, l'article à droite ; vérifier une
 * phrase, modifier l'article, rédiger un article sans source, public et usage, déplacer, supprimer,
 * ajouter un article, revenir au plan. Le back rend la relecture après chaque écriture ; rien n'est
 * calculé ici. « Créer la base de connaissance » reste dans la barre d'action.
 */
export function ReviewView({ projectId, planId, fallback, knowledgeEnabled = false, onOpenKnowledge, onGoToClarify, onGoToDocuments, onOpenPlan, onHead }: ReviewViewProps) {
  const toast = useToast();
  const refreshProject = useContext(ProjectRefreshContext);
  const [review, setReview] = useState<ReviewState | null>(null);
  const [absent, setAbsent] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  /** « Revenir au plan » : toujours une confirmation ; `erase`, le message du back quand du travail de relecture sera effacé. */
  const [reopening, setReopening] = useState<{ erase: string | null } | null>(null);

  /** Lot 5b : la publication (bandeau, lancement, bilan) ; `unavailable` : back d'avant la migration 71. */
  const [publication, setPublication] = useState<PublicationState | 'unavailable' | null>(null);
  /** Hauteur du bandeau de publication collé en bas : marge réservée sous la liste et l'article. */
  const [barHeight, setBarHeight] = useState(0);

  const loadPublication = useCallback(async () => {
    try {
      setPublication(await onboardingApi.getPublication(projectId, planId));
    } catch (err) {
      if (err instanceof ApiError && err.code === PUBLICATION_UNAVAILABLE) setPublication('unavailable');
      else if (err instanceof ApiError && err.code === REVIEW_NOT_FOUND) setPublication(null);
      else throw err;
    }
  }, [projectId, planId]);

  useEffect(() => {
    loadPublication().catch(err => toast.error(getErrorMessage(err)));
  }, [loadPublication, toast]);

  const published = publication !== null && publication !== 'unavailable' && publication.creation?.status === 'succeeded' && publication.summary !== null
    ? publication.summary : null;
  useEffect(() => {
    onHead?.(published ? { title: FIN_TITLE, lead: finLead(published.total) } : null);
  }, [onHead, published]);
  useEffect(() => () => onHead?.(null), [onHead]);

  const load = useCallback(async () => {
    try {
      setReview(await onboardingApi.getReview(projectId, planId));
      setAbsent(null);
    } catch (err) {
      if (err instanceof ApiError && (err.code === REVIEW_NOT_FOUND || err.code === REVIEW_UNAVAILABLE)) setAbsent(err.code);
      else throw err;
    }
  }, [projectId, planId]);

  useEffect(() => {
    setReview(null);
    load().catch(err => toast.error(getErrorMessage(err)));
  }, [load, toast]);
  usePolling(load, REVIEW_POLL_MS, review?.writing === true);

  const run: Run = async (work, onError) => {
    setBusy(true);
    try {
      setReview(await work());
      void loadPublication().catch(() => {});
      return true;
    } catch (err) {
      if (onError) onError(err);
      else toast.error(reviewErrorMessage(err));
      void load().catch(() => {});
      return false;
    } finally {
      setBusy(false);
    }
  };

  const reopen = async (reset: boolean) => {
    setBusy(true);
    try {
      await onboardingApi.reopenPlan(projectId, planId, reset);
      setReopening(null);
      refreshProject?.();
      onOpenPlan();
    } catch (err) {
      if (err instanceof ApiError && err.code === REVIEW_WOULD_BE_ERASED && !reset) setReopening({ erase: err.message });
      else { setReopening(null); toast.error(getErrorMessage(err)); }
    } finally {
      setBusy(false);
    }
  };

  if (absent !== null) {
    return (
      <>
        {absent === REVIEW_UNAVAILABLE && <p className="obp-muted" role="status">{REVIEW_UNAVAILABLE_MESSAGE}</p>}
        {fallback}
      </>
    );
  }
  if (published) {
    return <PublishedScreen projectId={projectId} summary={published} knowledgeEnabled={knowledgeEnabled} onOpenKnowledge={onOpenKnowledge} />;
  }
  if (review === null) return <Skeleton className="obp-skeleton-block" />;

  const shownId = selected !== null && review.articles[selected] ? selected : firstArticle(review);
  const article = shownId ? review.articles[shownId] ?? null : null;
  const currentCat = shownId ? categoryOf(review, shownId) : null;
  // KD-20 : les FAQ d'une base importée se relisent dans une section « FAQ » de la liste.
  const isFaq = (item: { kind?: string }) => review.imported === true && item.kind === 'faq';
  const faqItems = review.categories.flatMap(c => c.articles.filter(isFaq));
  const sections = [
    ...review.categories.map(c => {
      const items = c.articles.filter(item => !isFaq(item));
      return { key: c.id, name: c.name, articles: items, total: items.length, reviewed: items.filter(i => i.status === 'relu').length };
    }).filter(c => c.total > 0 || !review.imported),
    ...(faqItems.length > 0 ? [{
      key: 'faq', name: 'FAQ', articles: faqItems, total: faqItems.length, reviewed: faqItems.filter(i => i.status === 'relu').length,
    }] : []),
  ];
  const { reviewed, total } = review.summary;
  const unplaced = review.unplacedAnswers ?? [];

  return (
    <div className="rv" style={barHeight > 0 ? { '--rv-bar-h': `${barHeight}px` } as React.CSSProperties : undefined}>
      <div className="rv-top">
        <button type="button" className="rv-back" disabled={busy} onClick={() => setReopening({ erase: null })}>Revenir au plan</button>
        <div className="rv-progress">
          <div role="progressbar" aria-valuenow={reviewed} aria-valuemin={0} aria-valuemax={total} aria-label="Articles relus" className="rv-progress__bar">
            <div className="rv-progress__fill" style={{ width: `${total === 0 ? 0 : Math.round((reviewed / total) * 100)}%` }} />
          </div>
          <span className="rv-progress__label">{progressLabel(review.summary)}</span>
        </div>
      </div>

      {unplaced.length > 0 && (
        <section className="obp-build-unplaced" aria-labelledby="rv-unplaced-title">
          <h3 id="rv-unplaced-title" className="obp-build-unplaced__title">{unplacedAnswersTitle(unplaced.length)}</h3>
          <p className="obp-muted">Aucun article ne reprend ces réponses de l'étape Questions.</p>
          <ul className="obp-build-unplaced__list">
            {unplaced.map(a => (
              <li key={a.cardId}><button type="button" className="obp-link" onClick={() => onGoToClarify(a.cardId)}>{a.title ?? 'Une question'}</button></li>
            ))}
          </ul>
        </section>
      )}

      <div className="rv-layout">
        <aside className="rv-list" aria-label="Articles">
          {/* Catégories toujours ouvertes, sans repli (retours du test du 29/11). */}
          {sections.map(c => {
            const headId = `rv-cat-${c.key}`;
            return (
              <div key={c.key} className="rv-cat" role="group" aria-labelledby={headId}>
                <h3 id={headId} className="rv-cat__head">
                  <span className="rv-cat__name">{c.name}</span>
                  <span className="rv-cat__meta">
                    <span aria-label={`${c.reviewed} relus sur ${c.total}`}>{c.reviewed} / {c.total}</span>
                  </span>
                </h3>
                <ul className="rv-cat__items">
                  {c.articles.length === 0 && <li className="rv-muted">Aucun article dans cette catégorie.</li>}
                  {c.articles.map(item => {
                    const badge = statusBadge(item);
                    const current = !adding && item.id === shownId;
                    return (
                      <li key={item.id}>
                        <button
                          type="button" className={cn('rv-item', current && 'rv-item--current')} aria-current={current ? 'true' : undefined}
                          onClick={() => { setSelected(item.id); setAdding(false); }}
                        >
                          <span className="rv-item__title">{item.title}</span>
                          <span className={cn('rv-badge', `rv-badge--${badge.tone}`)}>{badge.label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
          <button type="button" className="rv-add" onClick={() => setAdding(true)}>+ Ajouter un article</button>
        </aside>

        <div className="rv-detail">
          {adding ? (
            <AddArticle
              review={review} busy={busy} defaultCategory={currentCat?.id ?? review.categories[0]?.id ?? ''}
              onCancel={() => setAdding(false)}
              onAdd={async body => {
                const before = new Set(Object.keys(review.articles));
                let created: string | null = null;
                const ok = await run(async () => {
                  const next = await onboardingApi.addReviewArticle(projectId, planId, body);
                  created = Object.keys(next.articles).find(id => !before.has(id)) ?? null;
                  return next;
                });
                if (ok) { setAdding(false); if (created) setSelected(created); }
              }}
            />
          ) : article ? (
            <ArticlePane
              key={article.id} article={article} review={review} categoryName={categoryOf(review, article.id)?.name ?? ''}
              projectId={projectId} planId={planId} busy={busy} run={run} onGoToDocuments={onGoToDocuments}
              onOpenArticle={id => { setSelected(id); setAdding(false); }}
            />
          ) : (
            <p className="rv-muted">Aucun article à relire.</p>
          )}
        </div>
      </div>

      {publication === 'unavailable' ? (
        <ActionBarContent note={<span role="status">{PUBLICATION_UNAVAILABLE_MESSAGE}</span>}>
          <Button variant="primary" size="md" disabled>Publier pour relecture</Button>
        </ActionBarContent>
      ) : publication !== null && (
        <PublicationBar
          projectId={projectId} planId={planId} state={publication} onState={setPublication}
          signals={review.publication ?? publication.signals} onHeight={setBarHeight}
        />
      )}

      {reopening !== null && (reopening.erase === null ? (
        // Consigne du porteur : toujours confirmer, même sans travail à effacer (pas une suppression : pas de rouge).
        <ConfirmDialog
          title="Revenir au plan ?"
          description={review.imported ? REOPEN_NOTICE_IMPORTED : REOPEN_NOTICE}
          confirmLabel="Revenir au plan"
          cancelLabel="Annuler"
          variant="primary"
          loading={busy}
          onConfirm={() => { void reopen(false); }}
          onCancel={() => setReopening(null)}
        />
      ) : (
        // Le back dit ce qui sera effacé : ce travail est perdu, d'où le rouge (sans corbeille : aucun objet supprimé).
        <ConfirmDialog
          title="Effacer votre travail de relecture ?"
          description={reopening.erase}
          confirmLabel="Effacer et revenir au plan"
          cancelLabel="Annuler"
          variant="danger"
          loading={busy}
          onConfirm={() => { void reopen(true); }}
          onCancel={() => setReopening(null)}
        />
      ))}
    </div>
  );
}

// ── Un article ────────────────────────────────────────────────

interface PaneProps {
  article:      ReviewArticle;
  review:       ReviewState;
  categoryName: string;
  projectId:    string;
  planId:       string;
  busy:         boolean;
  run:          Run;
  onGoToDocuments?: () => void;
  /** KD-20 : un lien vers une autre page de la base importée ouvre son article. */
  onOpenArticle?: (articleId: string) => void;
}

function ArticlePane({ article: a, review, categoryName, projectId, planId, busy, run, onGoToDocuments, onOpenArticle }: PaneProps) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [panel, setPanel] = useState<'usage' | 'move' | null>(null);
  const [removing, setRemoving] = useState<{ message: string | null } | null>(null);
  const titleId = useId();
  const mention = review.imported ? importedMention(a) : writtenBy(a);
  const toWrite = a.status === 'a_rediger' && a.html === '';
  const writing = a.status === 'en_redaction';
  const sources = sourcesLine(a);
  const stray = unplacedPhrases(a.html, a.phrases);
  const canMark = a.status === 'a_relire' || a.status === 'a_verifier';

  const remove = async (confirm: boolean) => {
    const ok = await run(() => onboardingApi.deleteReviewArticle(projectId, planId, a.id, confirm), err => {
      // L'article porte seul une réponse de l'étape 3 : le back dit laquelle, puis `?confirm=1`.
      if (err instanceof ApiError && err.code === ARTICLE_HAS_ANSWERS && !confirm) { setRemoving({ message: err.message }); return; }
      setRemoving(null);
      toast.error(reviewErrorMessage(err));
    });
    if (ok) setRemoving(null);
  };

  const items: ActionMenuItem[] = [
    { label: 'Déplacer vers une catégorie…', onClick: () => setPanel('move'), hidden: review.categories.length < 2, disabled: writing },
    { type: 'separator', hidden: review.categories.length < 2 },
    { label: 'Supprimer l\'article', variant: 'danger', onClick: () => setRemoving({ message: null }) },
  ];

  return (
    <article className="rv-article" aria-labelledby={titleId}>
      <div className="rv-article__head">
        <div className="rv-article__titles">
          <div className="rv-article__line">
            <span className="rv-article__cat">{categoryName}</span>
            <button
              type="button" className="rv-tag" aria-expanded={panel === 'usage'} aria-label={`Modifier le public et l'usage de l'article : ${articleTag(a)}`}
              onClick={() => setPanel(p => (p === 'usage' ? null : 'usage'))}
            >
              {articleTag(a)}<ChevronDown size={14} aria-hidden="true" />
            </button>
          </div>
          <h2 className="rv-article__title" id={titleId}>{a.title}</h2>
          {(mention || a.origin === 'utilisateur') && (
            <span className="rv-article__origin">
              {mention && <KnowDeskMention>{mention}</KnowDeskMention>}
              {a.origin === 'utilisateur' && <ByYouBadge />}
            </span>
          )}
        </div>
        <div className="rv-article__actions">
          {a.status === 'relu' && <span className="rv-badge rv-badge--success rv-badge--lg"><Check size={14} aria-hidden="true" />Relu</span>}
          {toWrite && <span className="rv-badge rv-badge--warning rv-badge--lg">À rédiger par vous</span>}
          {!toWrite && !writing && !editing && (
            <Button variant="secondary" size="md" onClick={() => setEditing(true)}>Modifier l'article</Button>
          )}
          <ActionMenu items={items} ariaLabel="Autres actions sur l'article" />
        </div>
      </div>

      {panel === 'usage' && (
        <UsagePanel article={a} audiences={review.audiences} free={review.imported === true} busy={busy} onClose={() => setPanel(null)}
          onSave={(body, onError) => run(() => onboardingApi.updateReviewArticle(projectId, planId, a.id, body), onError)} />
      )}
      {panel === 'move' && (
        <MovePanel
          options={review.categories.filter(c => c.id !== a.categoryId).map(c => ({ value: c.id, label: c.name }))}
          busy={busy} onClose={() => setPanel(null)}
          onMove={categoryId => run(() => onboardingApi.moveReviewArticle(projectId, planId, a.id, { categoryId }))}
        />
      )}

      {writing ? (
        <section className="rv-writing" aria-live="polite">
          <Loader2 size={32} aria-hidden="true" className="rv-writing__icon" />
          <h3 className="rv-writing__title">Rédaction en cours</h3>
          <p className="rv-muted">Nous cherchons les sources et rédigeons « {a.title} ». Vous pouvez continuer à relire les autres articles.</p>
        </section>
      ) : toWrite ? (
        <WriteArticle article={a} busy={busy} onGoToDocuments={onGoToDocuments}
          onSave={(html, onError) => run(() => onboardingApi.saveReviewText(projectId, planId, a.id, html), onError)} />
      ) : editing ? (
        <EditArticle article={a} busy={busy} onCancel={() => setEditing(false)}
          onSave={async (html, onError) => {
            if (await run(() => onboardingApi.saveReviewText(projectId, planId, a.id, html), onError)) setEditing(false);
          }} />
      ) : (
        <>
          <ArticleText
            html={a.html} phrases={a.phrases}
            onPageLink={review.imported ? key => {
              const target = Object.values(review.articles).find(x => x.id !== a.id && (x.pageKeys ?? []).includes(key));
              if (target) onOpenArticle?.(target.id);
            } : undefined}
            renderPhrase={p => <PhraseBubble phrase={p} busy={busy} projectId={projectId} planId={planId} run={run} />}
          />
          {stray.map(p => (
            <div key={p.id} className="rv-stray">
              <p><mark className="rv-verify">{p.text}</mark></p>
              <PhraseBubble phrase={p} busy={busy} projectId={projectId} planId={planId} run={run} />
            </div>
          ))}
          {(sources || canMark) && (
            <div className="rv-article__foot">
              {sources ? <p className="rv-sources">{sources}</p> : <span />}
              {canMark && (
                <Button variant="secondary" size="md" disabled={busy} onClick={() => { void run(() => onboardingApi.markReviewed(projectId, planId, a.id)); }}>
                  Marquer comme relu
                </Button>
              )}
            </div>
          )}
        </>
      )}

      {removing && (
        <ConfirmDialog
          title="Supprimer l'article ?"
          description={removing.message ?? `L'article « ${a.title} » et son texte seront supprimés.`}
          confirmLabel="Supprimer l'article"
          cancelLabel="Annuler"
          variant="danger"
          loading={busy}
          onConfirm={() => { void remove(removing.message !== null); }}
          onCancel={() => setRemoving(null)}
        />
      )}
    </article>
  );
}

// ── Une phrase à vérifier (US 5.2) ────────────────────────────

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function PhraseBubble({ phrase: p, busy, projectId, planId, run }: { phrase: ReviewPhrase; busy: boolean; projectId: string; planId: string; run: Run }) {
  const [showSources, setShowSources] = useState(false);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(p.text);
  const [error, setError] = useState<string | null>(null);
  const fieldId = useId();
  const sourcesId = useId();

  return (
    <div className="rv-bubble" role="group" aria-label={`Phrase à vérifier : ${p.text}`}>
      <p className="rv-bubble__why"><strong>À vérifier :</strong> {lowerFirst(p.motive)}</p>
      {editing ? (
        <form className="rv-bubble__form" onSubmit={e => {
          e.preventDefault();
          if (text.trim() === '') { setError('La phrase corrigée est vide.'); return; }
          void run(() => onboardingApi.correctPhrase(projectId, planId, p.id, text.trim()), err => setError(reviewErrorMessage(err)));
        }}>
          <TextArea id={fieldId} label="Phrase à corriger" value={text} rows={3} maxLength={2000} autoFocus error={error ?? undefined}
            onChange={e => { setText(e.target.value); setError(null); }} />
          <div className="rv-row">
            <Button type="submit" variant="primary" size="md" loading={busy}>Enregistrer</Button>
            <Button type="button" variant="ghost" size="md" onClick={() => { setEditing(false); setText(p.text); setError(null); }}>Annuler</Button>
          </div>
        </form>
      ) : (
        <div className="rv-row">
          <Button variant="primary" size="md" disabled={busy} onClick={() => { void run(() => onboardingApi.validatePhrase(projectId, planId, p.id)); }}>C'est juste</Button>
          <Button variant="secondary" size="md" onClick={() => setEditing(true)}>Modifier</Button>
          <button type="button" className="rv-link" aria-expanded={showSources} aria-controls={sourcesId} onClick={() => setShowSources(v => !v)}>
            <ChevronRight size={14} aria-hidden="true" className={cn('rv-chev', showSources && 'rv-chev--open')} />Voir les sources
          </button>
        </div>
      )}
      {showSources && (
        <div className="rv-bubble__sources" id={sourcesId}>
          {p.sources.length === 0 && <p className="rv-muted">Aucun extrait n'est rattaché à cette phrase.</p>}
          {p.sources.map((s, i) => (
            <div key={i} className="rv-source">
              « {s.quote} »<br /><span className="rv-muted">{sourcePlace(s)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Modifier l'article (US 5.3) et rédiger un article sans source (US 5.4) ──

type Save = (html: string, onError: (err: unknown) => void) => void | Promise<unknown>;

function EditArticle({ article, busy, onSave, onCancel }: { article: ReviewArticle; busy: boolean; onSave: Save; onCancel: () => void }) {
  const [html, setHtml] = useState(article.html);
  const [error, setError] = useState<string | null>(null);
  const labelId = useId();
  return (
    <div className="rv-editor">
      <span id={labelId} className="sr-only">Texte de l'article</span>
      {/* KD-20 : une question de FAQ n'a pas d'encadré « Réservé aux conseillers ». */}
      <RichTextEditor value={html} onChange={v => { setHtml(v); setError(null); }} toolbar={article.kind === 'faq' ? 'faq' : 'review'} labelledBy={labelId} />
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="rv-row rv-row--end">
        <Button variant="ghost" size="md" onClick={onCancel}>Annuler</Button>
        <Button variant="primary" size="md" loading={busy} onClick={() => { void onSave(html, err => setError(reviewErrorMessage(err))); }}>Enregistrer</Button>
      </div>
    </div>
  );
}

function WriteArticle({ article, busy, onSave, onGoToDocuments }: { article: ReviewArticle; busy: boolean; onSave: Save; onGoToDocuments?: () => void }) {
  const [html, setHtml] = useState('');
  const [error, setError] = useState<string | null>(null);
  const labelId = useId();
  return (
    <>
      <div className="rv-notice">
        <Info size={20} aria-hidden="true" className="rv-notice__icon" />
        <div className="rv-notice__text">
          <span>{article.emptyReason === 'added_by_user' ? ADDED_EMPTY_NOTICE : NO_SOURCE_NOTICE}</span>
          {article.covers && <span className="rv-small"><strong>Cet article doit couvrir :</strong> {article.covers}</span>}
        </div>
      </div>
      <div className="rv-editor">
        <span id={labelId} className="sr-only">Texte de l'article</span>
        <RichTextEditor value={html} onChange={v => { setHtml(v); setError(null); }} toolbar={article.kind === 'faq' ? 'faq' : 'review'} labelledBy={labelId} placeholder={WRITE_PLACEHOLDER} />
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
      <div className="rv-row rv-row--between">
        {onGoToDocuments
          ? <button type="button" className="rv-link" onClick={onGoToDocuments}>Ajouter un document à la place</button>
          : <span />}
        <Button variant="primary" size="md" loading={busy} onClick={() => {
          if (isEmptyHtml(html)) { setError(EMPTY_TEXT_REQUIRED); return; }
          void onSave(html, err => setError(reviewErrorMessage(err)));
        }}>Enregistrer l'article</Button>
      </div>
      <p className="rv-small rv-muted">{LEFT_EMPTY_NOTICE}</p>
    </>
  );
}

// ── Panneaux sur place ────────────────────────────────────────

const NEW_TAG = '__nouvelle__';

export function UsagePanel({ article, audiences, free = false, busy, onSave, onClose }: {
  article: Pick<ReviewArticle, 'audience' | 'usage'>; audiences: string[]; busy: boolean; onClose: () => void;
  /** KD-20 : le public est une étiquette de l'organisation, existante ou nouvelle. */
  free?: boolean;
  onSave: (body: { audience?: string | null; usage?: ArticleUsage }, onError: (err: unknown) => void) => Promise<boolean>;
}) {
  const base = useId();
  const [audience, setAudience] = useState(article.audience ?? '');
  const [creating, setCreating] = useState(false);
  const [usage, setUsage] = useState<ArticleUsage>(article.usage);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLSelectElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  const save = async () => {
    const body: { audience?: string | null; usage?: ArticleUsage } = {};
    if ((audience || null) !== article.audience) body.audience = audience || null;
    if (usage !== article.usage) body.usage = usage;
    if (Object.keys(body).length === 0) { onClose(); return; }
    if (await onSave(body, err => setError(reviewErrorMessage(err)))) onClose();
  };
  return (
    <div className="rv-panel" role="dialog" aria-label="Public et usage de l'article">
      <div className="field">
        <label htmlFor={`${base}-p`} className="field-label">Public</label>
        <Select id={`${base}-p`} ref={first} block value={creating ? NEW_TAG : audience}
          onChange={e => { setError(null); if (e.target.value === NEW_TAG) { setCreating(true); setAudience(''); } else { setCreating(false); setAudience(e.target.value); } }}>
          <option value="">{ALL_AUDIENCES}</option>
          {audiences.map(p => <option key={p} value={p}>{p}</option>)}
          {free && <option value={NEW_TAG}>Nouvelle étiquette…</option>}
        </Select>
      </div>
      {creating && (
        <Input id={`${base}-n`} label="Nom de la nouvelle étiquette" value={audience} maxLength={80} autoFocus
          onChange={e => { setAudience(e.target.value); setError(null); }} />
      )}
      <div className="field">
        <label htmlFor={`${base}-u`} className="field-label">Usage</label>
        <Select id={`${base}-u`} block value={usage} onChange={e => { setUsage(e.target.value as ArticleUsage); setError(null); }}>
          {(Object.keys(USAGE_LABEL) as ArticleUsage[]).map(u => <option key={u} value={u}>{USAGE_LABEL[u]}</option>)}
        </Select>
        <span className="rv-small rv-muted">{USAGE_HELP}</span>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="rv-row rv-row--end">
        <Button variant="ghost" size="md" onClick={onClose}>Annuler</Button>
        <Button variant="primary" size="md" loading={busy} onClick={() => { void save(); }}>Enregistrer</Button>
      </div>
    </div>
  );
}

function MovePanel({ options, busy, onMove, onClose }: {
  options: Array<{ value: string; label: string }>; busy: boolean; onClose: () => void; onMove: (categoryId: string) => Promise<boolean>;
}) {
  const id = useId();
  const [value, setValue] = useState(options[0]?.value ?? '');
  return (
    <form className="rv-panel rv-panel--inline" onSubmit={async e => { e.preventDefault(); if (await onMove(value)) onClose(); }}>
      <div className="field">
        <label htmlFor={id} className="field-label">Déplacer vers la catégorie</label>
        <Select id={id} block value={value} onChange={e => setValue(e.target.value)}>
          {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      </div>
      <div className="rv-row rv-row--end">
        <Button type="button" variant="ghost" size="md" onClick={onClose}>Annuler</Button>
        <Button type="submit" variant="primary" size="md" loading={busy}>Déplacer</Button>
      </div>
    </form>
  );
}

// ── Ajouter un article (US 5.5) ───────────────────────────────

function AddArticle({ review, busy, defaultCategory, onAdd, onCancel }: {
  review: ReviewState; busy: boolean; defaultCategory: string; onCancel: () => void;
  onAdd: (body: { title: string; covers: string | null; categoryId: string; audience: string | null }) => void | Promise<void>;
}) {
  const base = useId();
  const [title, setTitle] = useState('');
  const [covers, setCovers] = useState('');
  const [categoryId, setCategoryId] = useState(defaultCategory);
  const [audience, setAudience] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <form className="rv-new" aria-labelledby={`${base}-h`} onSubmit={e => {
      e.preventDefault();
      if (title.trim() === '') { setError(TITLE_REQUIRED); return; }
      void onAdd({ title: title.trim(), covers: covers.trim() || null, categoryId, audience: audience || null });
    }}>
      <h2 id={`${base}-h`} className="rv-article__title">Nouvel article</h2>
      <Input id={`${base}-titre`} label="Titre, formulé comme la question du client" value={title} maxLength={200} autoFocus
        placeholder="Par exemple : Comment résilier mon contrat ?" error={error ?? undefined}
        onChange={e => { setTitle(e.target.value); setError(null); }} />
      {!review.imported && (
        <TextArea id={`${base}-couvrir`} label="Ce que l'article doit couvrir (facultatif)" value={covers} maxLength={2000}
          onChange={e => setCovers(e.target.value)} />
      )}
      <div className="rv-grid">
        <div className="field">
          <label htmlFor={`${base}-cat`} className="field-label">Catégorie</label>
          <Select id={`${base}-cat`} size="lg" block value={categoryId} onChange={e => setCategoryId(e.target.value)}>
            {review.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
        <div className="field">
          <label htmlFor={`${base}-pub`} className="field-label">Public</label>
          <Select id={`${base}-pub`} size="lg" block value={audience} onChange={e => setAudience(e.target.value)}>
            <option value="">{ALL_AUDIENCES}</option>
            {review.audiences.map(p => <option key={p} value={p}>{p}</option>)}
          </Select>
        </div>
      </div>
      <p className="rv-small rv-muted">{review.imported
        ? 'L\'article est créé vide : vous rédigerez son texte ici.'
        : 'Nous cherchons les passages de vos documents qui y répondent, puis nous rédigeons cet article. Cela prend quelques secondes.'}</p>
      <div className="rv-row rv-row--end">
        <Button type="button" variant="ghost" size="md" onClick={onCancel}>Annuler</Button>
        <Button type="submit" variant="primary" size="md" loading={busy}>{review.imported ? 'Ajouter l\'article' : 'Ajouter et rédiger'}</Button>
      </div>
    </form>
  );
}
