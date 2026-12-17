import { AiActivity } from '../AiActivity';
import React, { useCallback, useContext, useEffect, useId, useState } from 'react';
import { ArrowRight, Check, ChevronDown, ChevronRight, Loader2, RefreshCw } from 'lucide-react';
import { ActionBarContent } from '../../../../shared/components/ui/ActionBar';
import { Alert } from '../../../../shared/components/ui/Alert';
import { Button } from '../../../../shared/components/ui/Button';
import { ConfirmDialog } from '../../../../shared/components/ui/ConfirmDialog';
import { Select } from '../../../../shared/components/ui/Select';
import { Skeleton } from '../../../../shared/components/ui/Skeleton';
import { ByYouBadge, KnowDeskBadge, KnowDeskMention } from '../../../../shared/components/ui/Origin';
import { useToast } from '../../../../shared/lib/useToast';
import { usePolling } from '../../../../shared/lib/usePolling';
import { getErrorMessage } from '../../../../shared/lib/apiErrors';
import { ApiError } from '../../../../shared/lib/apiClient';
import { cn } from '../../../../shared/lib/cn';
import { RichTextEditor } from '../../../editor/components/RichTextEditor';
import { onboardingApi } from '../../api/onboardingApi';
import { draftStore, phraseDraftKey, RESTORED_NOTICE, textDraftKey, useDraftText } from '../../lib/drafts';
import { ProjectRefreshContext } from '../../lib/steps';
import { ALL_AUDIENCES } from '../../lib/planBoard';
import { USAGE_LABEL, type ReviewPhrase } from '../../lib/review';
import {
  answerLine, answersLeftText, CHANGE_LABEL, NOT_APPLIED, isPreparing, isReady, MODIFICATION_STATUS, NEW_ARTICLE_STATUS, progressLabel, sourceCaption,
  stageLabel, unchangedCount, unchangedGroups, UPDATES_POLL_MS, writtenFrom,
  type ModifiedArticle, type NewArticle, type UnchangedArticle, type UpdateChange, type UpdatePhrase, type UpdatesState,
} from '../../lib/updates';
import { ArticleText } from '../review/ArticleText';
import { UsagePanel } from '../review/ReviewView';
import { TextArea } from '../TextArea';
import '../review/review.css';
import './updates.css';

/*
 * KD-20, lot 3b (KD-30) : l'étape « Mises à jour » du parcours 3. KnowDesk prépare, article par
 * article, ce que les documents et les réponses de l'étape Questions changent dans la base ; liste à
 * gauche en trois blocs (articles modifiés, nouveaux articles proposés, articles inchangés, tous
 * visibles), à droite l'article : texte actuel et texte proposé côte à côte, changements surlignés,
 * chacun avec sa source ; « Accepter », « Refuser », « Modifier ». Un nouvel article : rédigé par
 * KnowDesk, ses phrases à vérifier (comme la relecture), « Ajouter à la base » dans une catégorie,
 * « Écarter ». Le back décide de tout ; chaque écriture rend l'état entier.
 */

interface UpdatesStepProps {
  projectId: string;
  /** « Continuer vers la publication ». */
  onContinue: () => void;
}

type Selected = { kind: 'modified' | 'added' | 'unchanged'; id: string } | null;
type Run = (work: () => Promise<UpdatesState>, onError?: (err: unknown) => void) => Promise<boolean>;

export function UpdatesStep({ projectId, onContinue }: UpdatesStepProps) {
  const toast = useToast();
  const refreshProject = useContext(ProjectRefreshContext);
  const [state, setState] = useState<UpdatesState | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Selected>(null);
  const [erasing, setErasing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await onboardingApi.getUpdates(projectId);
      setState(prev => {
        if (prev && isPreparing(prev) && !isPreparing(next)) refreshProject?.();
        return next;
      });
      setFailed(false);
    } catch (err) {
      setFailed(true);
      toast.error(getErrorMessage(err));
    }
  }, [projectId, toast, refreshProject]);

  useEffect(() => { void load(); }, [load]);
  // Mises à jour préparées de nouveau, phrase traitée autrement : leur saisie ne doit pas bloquer la suite.
  useEffect(() => {
    if (!state || !isReady(state)) return;
    draftStore.prune(projectId, new Set([
      ...state.modified.map(m => textDraftKey(m.reviewArticleId)),
      ...state.added.flatMap(a => a.phrases.filter(p => p.status === 'a_verifier').map(p => phraseDraftKey(p.id))),
    ]));
  }, [state, projectId]);
  usePolling(load, UPDATES_POLL_MS, state !== null && isPreparing(state));

  const run: Run = async (work, onError) => {
    setBusy(true);
    try {
      setState(await work());
      return true;
    } catch (err) {
      if (onError) onError(err); else toast.error(getErrorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const prepare = async (reset: boolean) => {
    const ok = await run(() => onboardingApi.prepareUpdates(projectId, reset), err => {
      if (err instanceof ApiError && err.code === 'UPDATES_WOULD_BE_ERASED') { setErasing(err.message); return; }
      toast.error(getErrorMessage(err));
    });
    if (ok) { draftStore.clearProject(projectId); setErasing(null); setSelected(null); refreshProject?.(); }
  };

  if (failed && !state) return <Alert tone="danger">Les mises à jour n'ont pas pu être chargées. Rechargez la page.</Alert>;
  if (!state) return <Skeleton className="obp-skeleton-block" />;

  const confirmErase = erasing !== null && (
    <ConfirmDialog
      title="Préparer de nouveau les mises à jour ?" description={erasing} confirmLabel="Préparer de nouveau" cancelLabel="Annuler"
      variant="danger" loading={busy} onConfirm={() => { void prepare(true); }} onCancel={() => setErasing(null)}
    />
  );

  if (!state.run || state.run.status === 'failed') {
    return (
      <>
        <section className="up-intro" aria-labelledby="up-intro-title">
          <RefreshCw size={28} aria-hidden="true" className="up-intro__icon" />
          <h2 id="up-intro-title" className="up-intro__title">Préparer les mises à jour de votre base</h2>
          <p className="rv-muted">
            KnowDesk compare votre base à vos documents et à vos réponses de l'étape Questions, puis propose, article par article,
            ce qui doit changer. Vous accepterez, refuserez ou modifierez chaque mise à jour avant de publier.
          </p>
          {state.run?.status === 'failed' && <Alert tone="danger">{state.run.message}</Alert>}
          {state.run && (
            <AiActivity
              projectId={projectId} taskId={state.run.id} status={state.run.status} what="la préparation des mises à jour"
              errorCode={state.run.errorCode} finishedAt={state.run.finishedAt}
            />
          )}
        </section>
        <ActionBarContent note={!state.launch.allowed ? state.launch.message : 'La préparation prend quelques minutes.'}>
          <Button variant="primary" size="md" loading={busy} disabled={!state.launch.allowed} onClick={() => { void prepare(false); }}>
            {state.run?.status === 'failed' ? 'Relancer la préparation' : 'Préparer les mises à jour'}
          </Button>
        </ActionBarContent>
        {confirmErase}
      </>
    );
  }

  if (isPreparing(state)) {
    return (
      <>
        <section className="up-intro" aria-live="polite">
          <Loader2 size={32} aria-hidden="true" className="up-intro__icon up-spin" />
          <h2 className="up-intro__title">{stageLabel(state.run.stage)}</h2>
          <p className="rv-muted">KnowDesk prépare les mises à jour de votre base. Cela prend quelques minutes ; vous pouvez quitter cette page.</p>
          <AiActivity projectId={projectId} taskId={state.run.id} status={state.run.status} what="la préparation des mises à jour" />
        </section>
        <ActionBarContent hidden />
      </>
    );
  }

  const shown = selected ?? first(state);
  const modified = shown?.kind === 'modified' ? state.modified.find(m => m.id === shown.id) : undefined;
  const added = shown?.kind === 'added' ? state.added.find(a => a.id === shown.id) : undefined;
  const unchanged = shown?.kind === 'unchanged' ? state.unchanged.find(u => u.reviewArticleId === shown.id) : undefined;
  const { treated, total } = state.progress;

  return (
    <div className="rv up">
      <div className="rv-top">
        <span />
        <div className="rv-progress">
          <div role="progressbar" aria-valuenow={treated} aria-valuemin={0} aria-valuemax={total} aria-label="Mises à jour traitées" className="rv-progress__bar">
            <div className="rv-progress__fill" style={{ width: `${total === 0 ? 100 : Math.round((treated / total) * 100)}%` }} />
          </div>
          <span className="rv-progress__label">{progressLabel(state.progress)}</span>
        </div>
      </div>
      {/* KD-68 : réussie après un incident (nouvel essai, image ignorée), le journal reste lisible. */}
      {state.run && <AiActivity projectId={projectId} taskId={state.run.id} status={state.run.status} what="la préparation des mises à jour" />}

      {state.answersChanged && !state.published && (
        <Alert tone="warning" className="up-changed">
          {state.staleAnalysis
            ? 'Votre analyse a été relancée depuis la préparation de ces mises à jour : préparez-les de nouveau avant de publier.'
            : 'Vos réponses à l\'étape Questions ont changé depuis la préparation de ces mises à jour.'}{' '}
          <button type="button" className="rv-link" disabled={busy} onClick={() => { void prepare(false); }}>Préparer de nouveau les mises à jour</button>
        </Alert>
      )}

      {(state.answersLeft ?? []).length > 0 && (
        <Alert tone="info" className="up-changed">{answersLeftText(state.answersLeft ?? [])}</Alert>
      )}

      <div className="rv-layout">
        <aside className="rv-list" aria-label="Mises à jour">
          <ListBlock title="Articles modifiés" count={state.modified.length} empty="Aucun article de votre base n'est modifié.">
            {state.modified.map(m => (
              <Item key={m.id} title={m.title} current={shown?.kind === 'modified' && shown.id === m.id}
                badge={modificationBadge(m)} onClick={() => setSelected({ kind: 'modified', id: m.id })} />
            ))}
          </ListBlock>
          <ListBlock title="Nouveaux articles proposés" count={state.added.length} empty="Aucun nouvel article n'est proposé.">
            {state.added.map(a => (
              <Item key={a.id} title={a.title} current={shown?.kind === 'added' && shown.id === a.id}
                badge={newBadge(a)} onClick={() => setSelected({ kind: 'added', id: a.id })} />
            ))}
          </ListBlock>
          {/* Règle du 29/11 : rien n'est caché derrière un repliage. */}
          {/* Point 6 du 11/12 : rangés par catégorie, la FAQ à part, comme à la relecture. */}
          <ListBlock title="Articles inchangés" count={state.unchanged.length} meta={unchangedCount(state.unchanged)} empty="Tous vos articles sont mis à jour.">
            {unchangedGroups(state.unchanged, state.categories).map(g => (
              <li key={g.key} className="up-group">
                <h4 className="up-group__name">{g.name}<span className="rv-cat__meta">{g.items.length}</span></h4>
                <ul className="rv-cat__items">
                  {g.items.map(u => (
                    <Item key={u.reviewArticleId} title={u.title} current={shown?.kind === 'unchanged' && shown.id === u.reviewArticleId}
                      onClick={() => setSelected({ kind: 'unchanged', id: u.reviewArticleId })} />
                  ))}
                </ul>
              </li>
            ))}
          </ListBlock>
        </aside>

        <div className="rv-detail">
          {modified ? (
            <ModifiedPane key={modified.id} article={modified} state={state} projectId={projectId} busy={busy} run={run} />
          ) : added ? (
            <NewPane key={added.id} article={added} state={state} projectId={projectId} busy={busy} run={run} />
          ) : unchanged ? (
            <UnchangedPane article={unchanged} />
          ) : (
            <p className="rv-muted">Votre base est à jour : vos documents n'y changent rien.</p>
          )}
        </div>
      </div>

      <ActionBarContent note={progressLabel(state.progress)}>
        <Button variant="primary" size="md" onClick={onContinue}>Continuer vers la publication<ArrowRight size={16} aria-hidden="true" /></Button>
      </ActionBarContent>
      {confirmErase}
    </div>
  );
}

function first(s: UpdatesState): Selected {
  const pending = s.modified.find(m => m.status === 'a_traiter') ?? s.modified[0];
  if (pending) return { kind: 'modified', id: pending.id };
  if (s.added[0]) return { kind: 'added', id: s.added[0].id };
  return s.unchanged[0] ? { kind: 'unchanged', id: s.unchanged[0].reviewArticleId } : null;
}

const modificationBadge = (m: ModifiedArticle) => ({
  label: m.status === 'acceptee' && m.modifiedByUser ? 'Modifiée par vous' : MODIFICATION_STATUS[m.status],
  tone: m.status === 'a_traiter' ? 'warning' : m.status === 'acceptee' ? 'success' : 'outline',
});
const newBadge = (a: NewArticle) => ({
  label: NEW_ARTICLE_STATUS[a.status], tone: a.status === 'a_traiter' ? 'warning' : a.status === 'ajoutee' ? 'success' : 'outline',
});

function ListBlock({ title, count, meta, empty, children }: { title: string; count: number; meta?: string; empty: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <div className="rv-cat" role="group" aria-labelledby={id}>
      <h3 id={id} className="rv-cat__head">
        <span className="rv-cat__name">{title}</span>
        <span className="rv-cat__meta">{meta ?? count}</span>
      </h3>
      <ul className="rv-cat__items">{count === 0 ? <li className="rv-muted rv-small">{empty}</li> : children}</ul>
    </div>
  );
}

function Item({ title, current, badge, onClick }: { title: string; current: boolean; badge?: { label: string; tone: string }; onClick: () => void }) {
  return (
    <li>
      <button type="button" className={cn('rv-item', current && 'rv-item--current')} aria-current={current ? 'true' : undefined} onClick={onClick}>
        <span className="rv-item__title">{title}</span>
        {badge && <span className={cn('rv-badge', `rv-badge--${badge.tone}`)}>{badge.label}</span>}
      </button>
    </li>
  );
}

// ── Un article modifié ────────────────────────────────────────

interface PaneProps<T> { article: T; state: UpdatesState; projectId: string; busy: boolean; run: Run }

/** Base publiée : les mises à jour se lisent, elles ne se traitent plus. */
const PUBLISHED_NOTE = 'La création de votre base est déjà lancée : ces mises à jour ne se modifient plus.';

function articleTag(a: Pick<ModifiedArticle, 'audience' | 'usage'>) {
  return `${a.audience ?? ALL_AUDIENCES} · ${USAGE_LABEL[a.usage]}`;
}

function TagPanel({ article, state, projectId, busy, run }: { article: ModifiedArticle | NewArticle } & Omit<PaneProps<unknown>, 'article'>) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  return (
    <>
      <button type="button" className="rv-tag" aria-expanded={open} aria-label={`Modifier le public et l'usage de l'article : ${articleTag(article)}`}
        onClick={() => setOpen(o => !o)}>
        {articleTag(article)}<ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && state.planId && (
        <UsagePanel article={article} audiences={[]} free busy={busy} onClose={() => setOpen(false)}
          onSave={async (body, onError) => {
            try {
              await onboardingApi.updateReviewArticle(projectId, state.planId!, article.reviewArticleId, body);
            } catch (err) { onError(err); return false; }
            return run(() => onboardingApi.getUpdates(projectId), err => toast.error(getErrorMessage(err)));
          }} />
      )}
    </>
  );
}

function ModifiedPane({ article: a, state, projectId, busy, run }: PaneProps<ModifiedArticle>) {
  const draftKey = textDraftKey(a.reviewArticleId);
  const [editing, setEditing] = useState(() => draftStore.has(draftKey));
  const { text: html, write, drop, restored } = useDraftText({ key: draftKey, projectId, articleId: a.reviewArticleId, title: a.title }, a.editableHtml);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  const editorLabel = useId();
  const treated = a.status !== 'a_traiter';
  return (
    <article className="rv-article up-article" aria-labelledby={titleId}>
      <div className="rv-article__head">
        <div className="rv-article__titles">
          <div className="rv-article__line">
            <span className="rv-article__cat">{a.category}</span>
            {state.planId && <TagPanelLine article={a} state={state} projectId={projectId} busy={busy} run={run} />}
          </div>
          <h2 className="rv-article__title" id={titleId}>{a.title}</h2>
          <span className="rv-article__origin">
            <KnowDeskMention>Mise à jour proposée par KnowDesk</KnowDeskMention>
            {a.modifiedByUser && <ByYouBadge modified />}
          </span>
        </div>
        <div className="rv-article__actions">
          {treated && <span className={cn('rv-badge rv-badge--lg', a.status === 'acceptee' ? 'rv-badge--success' : 'rv-badge--outline')}>
            {a.status === 'acceptee' && <Check size={14} aria-hidden="true" />}{a.status === 'acceptee' && a.modifiedByUser ? 'Modifiée par vous' : MODIFICATION_STATUS[a.status]}
          </span>}
        </div>
      </div>

      {editing ? (
        <div className="rv-editor">
          <span id={editorLabel} className="sr-only">Texte proposé</span>
          {restored && <p className="rv-small rv-muted" role="status">{RESTORED_NOTICE}</p>}
          <RichTextEditor value={html} onChange={v => { write(v); setError(null); }} toolbar={a.kind === 'faq' ? 'faq' : 'review'} labelledBy={editorLabel} />
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="rv-row rv-row--end">
            <Button variant="ghost" size="md" onClick={() => { drop(); setEditing(false); }}>Annuler</Button>
            <Button variant="primary" size="md" loading={busy} onClick={async () => {
              if (await run(() => onboardingApi.saveUpdateText(projectId, a.id, html), err => setError(getErrorMessage(err)))) { draftStore.clear(draftKey); setEditing(false); }
            }}>Enregistrer et accepter</Button>
          </div>
        </div>
      ) : (
        <div className="up-sides">
          <section className="up-side" aria-label="Texte actuel">
            <h3 className="up-side__title">Texte actuel</h3>
            <div className="rv-text up-side__text"><ArticleText html={a.originalHtml} phrases={[]} renderPhrase={() => null} changeTone="old" /></div>
          </section>
          <section className="up-side up-side--new" aria-label="Texte proposé">
            <h3 className="up-side__title">{a.modifiedByUser ? 'Texte proposé, modifié par vous' : 'Texte proposé'}</h3>
            <div className="rv-text up-side__text"><ArticleText html={a.proposedHtml} phrases={[]} renderPhrase={() => null} changeTone="new" /></div>
          </section>
        </div>
      )}

      <section className="up-changes" aria-label="Changements">
        <h3 className="up-changes__title">{a.changes.length > 1 ? `${a.changes.length} changements` : '1 changement'}</h3>
        <ol className="up-changes__list">
          {a.changes.map(c => <ChangeItem key={c.id} change={c} />)}
        </ol>
      </section>

      {!editing && state.published && <p className="rv-small rv-muted">{PUBLISHED_NOTE}</p>}
      {!editing && !state.published && (
        <div className="rv-article__foot up-actions">
          {treated ? (
            <button type="button" className="rv-link" disabled={busy} onClick={() => { void run(() => onboardingApi.undoUpdate(projectId, a.id)); }}>
              Revenir sur ma décision
            </button>
          ) : <span />}
          <div className="rv-row">
            <Button variant="ghost" size="md" disabled={busy} onClick={() => { drop(); setEditing(true); }}>Modifier</Button>
            {a.status !== 'refusee' && (
              <Button variant="secondary" size="md" disabled={busy} onClick={() => { void run(() => onboardingApi.refuseUpdate(projectId, a.id)); }}>Refuser</Button>
            )}
            {a.status !== 'acceptee' && (
              <Button variant="primary" size="md" disabled={busy} onClick={() => { void run(() => onboardingApi.acceptUpdate(projectId, a.id)); }}>Accepter</Button>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

const TagPanelLine = TagPanel;

function ChangeItem({ change: c }: { change: UpdateChange }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <li className="up-change">
      <div className="up-change__head">
        <span className={cn('rv-badge', c.kind === 'retire' ? 'rv-badge--outline' : 'rv-badge--info')}>{CHANGE_LABEL[c.kind]}</span>
        {c.reserved && <span className="rv-badge rv-badge--outline">Réservé aux conseillers</span>}
      </div>
      {c.before && c.kind !== 'ajoute' && <p className="up-change__line"><span className="up-change__label">Avant :</span> <del>{c.before}</del></p>}
      {c.after && <p className="up-change__line"><span className="up-change__label">{c.kind === 'ajoute' ? 'Ajouté :' : 'Après :'}</span> {c.after}</p>}
      {!c.applied && <p className="up-change__warning" role="note">{NOT_APPLIED[c.reason ?? 'not_found']}</p>}
      <div className="up-change__source">
        {c.answer && (
          <span className="up-change__answer">
            {c.answer.settled ? <KnowDeskBadge>Réglé automatiquement par KnowDesk</KnowDeskBadge> : null}
            {answerLine(c.answer)}
          </span>
        )}
        {c.sources.length > 0 && (
          <button type="button" className="rv-link" aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)}>
            <ChevronRight size={14} aria-hidden="true" className={cn('rv-chev', open && 'rv-chev--open')} />Voir {c.sources.length > 1 ? 'les sources' : 'la source'}
          </button>
        )}
      </div>
      {open && (
        <div id={id} className="rv-bubble__sources">
          {c.sources.map((s, i) => (
            <div key={i} className="rv-source">« {s.excerpt} »<br /><span className="rv-muted">{sourceCaption(s)}</span></div>
          ))}
        </div>
      )}
    </li>
  );
}

// ── Un nouvel article ─────────────────────────────────────────

function NewPane({ article: a, state, projectId, busy, run }: PaneProps<NewArticle>) {
  const categoryId = useId();
  const titleId = useId();
  const known = state.categories.some(c => c.id === a.categoryId);
  const options = known || !a.categoryId ? state.categories : [...state.categories, { id: a.categoryId, name: a.proposedCategory ?? 'Nouvelle catégorie' }];
  const [category, setCategory] = useState(a.categoryId ?? options[0]?.id ?? '');
  const treated = a.status !== 'a_traiter';
  const phrases: ReviewPhrase[] = a.phrases.map(toReviewPhrase);
  return (
    <article className="rv-article up-article" aria-labelledby={titleId}>
      <div className="rv-article__head">
        <div className="rv-article__titles">
          <div className="rv-article__line">
            <span className="rv-article__cat">Nouvel article · catégorie proposée : {a.proposedCategory ?? '—'}</span>
            {state.planId && <TagPanel article={a} state={state} projectId={projectId} busy={busy} run={run} />}
          </div>
          <h2 className="rv-article__title" id={titleId}>{a.title}</h2>
          <span className="rv-article__origin"><KnowDeskMention>{writtenFrom(a.documents)}</KnowDeskMention></span>
        </div>
        <div className="rv-article__actions">
          {treated && <span className={cn('rv-badge rv-badge--lg', a.status === 'ajoutee' ? 'rv-badge--success' : 'rv-badge--outline')}>
            {a.status === 'ajoutee' && <Check size={14} aria-hidden="true" />}{NEW_ARTICLE_STATUS[a.status]}
          </span>}
        </div>
      </div>

      <div className="rv-text">
        <ArticleText html={a.html} phrases={phrases}
          renderPhrase={p => <PhraseBubble phrase={p} of={{ projectId, articleId: a.reviewArticleId, title: a.title }} busy={busy} onCheck={(text) => checkPhrase(projectId, state.planId!, p.id, text, run)} />} />
      </div>
      {a.answers.length > 0 && (
        <p className="rv-small rv-muted">Reprend {a.answers.map(x => answerLine(x)).join(' ; ')}.</p>
      )}
      {a.documents.length > 0 && <p className="rv-sources">Sources : {a.documents.join(', ')}</p>}

      {state.published && <p className="rv-small rv-muted">{PUBLISHED_NOTE}</p>}
      {!state.published && <div className="rv-article__foot up-actions">
        {treated ? (
          <button type="button" className="rv-link" disabled={busy} onClick={() => { void run(() => onboardingApi.undoUpdate(projectId, a.id)); }}>
            Revenir sur ma décision
          </button>
        ) : (
          <div className="field up-category">
            <label htmlFor={categoryId} className="field-label">Catégorie</label>
            <Select id={categoryId} value={category} onChange={e => setCategory(e.target.value)}>
              {options.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
        )}
        {!treated && (
          <div className="rv-row">
            <Button variant="secondary" size="md" disabled={busy} onClick={() => { void run(() => onboardingApi.discardNewArticle(projectId, a.id)); }}>Écarter</Button>
            <Button variant="primary" size="md" disabled={busy || !category} onClick={() => { void run(() => onboardingApi.addNewArticle(projectId, a.id, category)); }}>
              Ajouter à la base
            </Button>
          </div>
        )}
      </div>}
    </article>
  );
}

function toReviewPhrase(p: UpdatePhrase): ReviewPhrase {
  return {
    id: p.id, text: p.text, correctedText: p.correctedText, motive: p.motive, reason: null, status: p.status, cardId: null,
    sources: p.sources.map(s => ({ documentId: '', filename: s.documentName, title: null, location: s.location, page: null, quote: s.excerpt })),
  } as unknown as ReviewPhrase;
}

async function checkPhrase(projectId: string, planId: string, phraseId: string, text: string | null, run: Run): Promise<boolean> {
  return run(async () => {
    if (text === null) await onboardingApi.validatePhrase(projectId, planId, phraseId);
    else await onboardingApi.correctPhrase(projectId, planId, phraseId, text);
    return onboardingApi.getUpdates(projectId);
  });
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Une phrase à vérifier d'un nouvel article (comme US 5.2) : « C'est juste », « Modifier », les sources. */
function PhraseBubble({ phrase: p, of, busy, onCheck }: { phrase: ReviewPhrase; of: { projectId: string; articleId: string; title: string }; busy: boolean; onCheck: (text: string | null) => Promise<boolean> }) {
  const draftKey = phraseDraftKey(p.id);
  const [editing, setEditing] = useState(() => draftStore.has(draftKey));
  const [sources, setSources] = useState(false);
  const { text, write, drop } = useDraftText({ key: draftKey, ...of }, p.text);
  const [error, setError] = useState<string | null>(null);
  const fieldId = useId();
  return (
    <div className="rv-bubble" role="group" aria-label={`Phrase à vérifier : ${p.text}`}>
      <p className="rv-bubble__why"><strong>À vérifier :</strong> {lowerFirst(p.motive)}</p>
      {editing ? (
        <form className="rv-bubble__form" onSubmit={async e => {
          e.preventDefault();
          if (text.trim() === '') { setError('La phrase corrigée est vide.'); return; }
          if (await onCheck(text.trim())) { draftStore.clear(draftKey); setEditing(false); }
        }}>
          <TextArea id={fieldId} label="Phrase à corriger" value={text} rows={3} maxLength={2000} autoFocus error={error ?? undefined}
            onChange={e => { write(e.target.value); setError(null); }} />
          <div className="rv-row">
            <Button type="submit" variant="primary" size="md" loading={busy}>Enregistrer</Button>
            <Button type="button" variant="ghost" size="md" onClick={() => { drop(); setEditing(false); }}>Annuler</Button>
          </div>
        </form>
      ) : (
        <div className="rv-row">
          <Button variant="primary" size="md" disabled={busy} onClick={() => { void onCheck(null); }}>C'est juste</Button>
          <Button variant="secondary" size="md" onClick={() => setEditing(true)}>Modifier</Button>
          <button type="button" className="rv-link" aria-expanded={sources} onClick={() => setSources(v => !v)}>
            <ChevronRight size={14} aria-hidden="true" className={cn('rv-chev', sources && 'rv-chev--open')} />Voir les sources
          </button>
        </div>
      )}
      {sources && (
        <div className="rv-bubble__sources">
          {(p.sources as unknown as Array<{ quote: string; filename: string; location: string | null }>).map((s, i) => (
            <div key={i} className="rv-source">« {s.quote} »<br /><span className="rv-muted">{s.location ? `${s.filename} · ${s.location}` : s.filename}</span></div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Un article inchangé ───────────────────────────────────────

function UnchangedPane({ article: a }: { article: UnchangedArticle }) {
  return (
    <article className="rv-article up-article" aria-label={a.title}>
      <div className="rv-article__head">
        <div className="rv-article__titles">
          <span className="rv-article__cat">{a.category}</span>
          <h2 className="rv-article__title">{a.title}</h2>
        </div>
        <span className="rv-badge rv-badge--lg rv-badge--outline">Inchangé</span>
      </div>
      <p className="rv-muted">
        Vos documents et vos réponses ne changent rien à {a.kind === 'faq' ? 'cette question' : 'cet article'} : {a.kind === 'faq' ? 'elle sera publiée telle qu\'elle est' : 'il sera publié tel qu\'il est'}, sans être signalé aux relecteurs.
      </p>
    </article>
  );
}
