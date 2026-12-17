import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronRight, GripVertical, Info, Pencil, Sparkles } from 'lucide-react';
import { Button } from '../../../../shared/components/ui/Button';
import { Input } from '../../../../shared/components/ui/Input';
import { Select } from '../../../../shared/components/ui/Select';
import { Skeleton } from '../../../../shared/components/ui/Skeleton';
import { ConfirmDialog } from '../../../../shared/components/ui/ConfirmDialog';
import { ActionMenu, type ActionMenuItem } from '../../../../shared/components/ui/ActionMenu';
import { ActionBarContent } from '../../../../shared/components/ui/ActionBar';
import { ByYouBadge, KnowDeskBadge, KnowDeskBlock, KnowDeskMention } from '../../../../shared/components/ui/Origin';
import { useToast } from '../../../../shared/lib/useToast';
import { usePolling } from '../../../../shared/lib/usePolling';
import { getErrorMessage } from '../../../../shared/lib/apiErrors';
import { ApiError } from '../../../../shared/lib/apiClient';
import { cn } from '../../../../shared/lib/cn';
import { onboardingApi } from '../../api/onboardingApi';
import { TextArea } from '../TextArea';
import {
  ALL_AUDIENCES, ARTICLE_HAS_ANSWERS, articleCountLabel, audienceLabel, categoryCountLabel, BOARD_POLL_MS, boardBusy, boardLead,
  discardedLabel, documentTitle, plainExcerpt, sourcesLine, suggestionMeta, summaryLabel, titlesByFilename, TITLE_REQUIRED,
  type BoardArticle, type BoardCategory, type PlanBoard,
} from '../../lib/planBoard';
import './planBoard.css';

interface PlanBoardViewProps {
  projectId:  string;
  planId:     string;
  /** L'en-tête de l'étape : « N articles répartis en N catégories… ». */
  onLead?:    (lead: string | null) => void;
  /** Le plan validé, la rédaction lancée : la page passe à l'étape 5. */
  onValidated: () => void | Promise<void>;
  /** Plan déjà validé : ouvrir la rédaction (étape 5). */
  onOpenArticles: () => void;
}

type Work = () => Promise<PlanBoard>;

/** Ce que l'écran garde le temps d'une action sur un article : un panneau sur place à la fois. */
type Panel = { articleId: string; kind: 'rename' | 'move' | 'merge' | 'audience' | 'split' };

/**
 * Étape 4 « Le plan de votre base » (lot 4, US 4.1 à 4.5, maquette Plan.dc.html), sur un plan
 * 0.3.0 : le plan proposé par KnowDesk, que l'utilisateur ajuste directement (renommer, déplacer,
 * fusionner, séparer, changer le public, supprimer, glisser-déposer, ajouter un article ou une
 * catégorie, suggestions), puis valide. Le back rend la planche après chaque écriture ; rien
 * n'est calculé ici. Ni statistique, ni filtre, ni historique, ni « préparer à nouveau ».
 */
export function PlanBoardView({ projectId, planId, onLead, onValidated, onOpenArticles }: PlanBoardViewProps) {
  const toast = useToast();
  const [board, setBoard] = useState<PlanBoard | null>(null);
  const [busy, setBusy] = useState(false);
  const [validating, setValidating] = useState(false);
  const [showDiscarded, setShowDiscarded] = useState(false);
  /** Les titres lisibles des documents (leur fiche), lus quand on déplie les passages écartés. */
  const [docTitles, setDocTitles] = useState<ReadonlyMap<string, string> | null>(null);
  const [catForm, setCatForm] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [removing, setRemoving] = useState<{ article: BoardArticle; message: string } | null>(null);
  const dragging = useRef<string | null>(null);

  const load = useCallback(async () => {
    setBoard(await onboardingApi.getPlanBoard(projectId, planId));
  }, [projectId, planId]);

  useEffect(() => {
    setBoard(null);
    load().catch(err => toast.error(getErrorMessage(err)));
  }, [load, toast]);
  usePolling(load, BOARD_POLL_MS, boardBusy(board));
  useEffect(() => {
    if (!showDiscarded || docTitles !== null) return;
    let alive = true;
    // Sans les fiches (échec de lecture), le nom de fichier en clair suffit : rien à signaler.
    Promise.resolve()
      .then(() => onboardingApi.listDocuments(projectId))
      .then(docs => { if (alive) setDocTitles(titlesByFilename(docs)); })
      .catch(() => { if (alive) setDocTitles(new Map()); });
    return () => { alive = false; };
  }, [showDiscarded, docTitles, projectId]);

  useEffect(() => {
    if (!onLead) return;
    onLead(board ? boardLead(board) : null);
  }, [board, onLead]);
  useEffect(() => () => onLead?.(null), [onLead]);

  /** Une écriture : la planche rendue remplace l'ancienne ; vrai si elle est enregistrée. */
  const run = async (work: Work): Promise<boolean> => {
    setBusy(true);
    try {
      setBoard(await work());
      return true;
    } catch (err) {
      toast.error(getErrorMessage(err));
      void load().catch(() => {});
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Le plan pas encore lu : aucune action dans la barre, pas même « Continuer vers … ».
  if (board === null) return <><Skeleton className="obp-skeleton-block" /><ActionBarContent hidden /></>;

  const editable = board.editable;
  const imported = board.imported === true;
  // KD-20 : les FAQ d'une base importée se rangent dans une section à part.
  const isFaq = (a: BoardArticle) => imported && a.kind === 'faq';
  const categories = board.categories.map(c => ({ ...c, articles: c.articles.filter(a => !isFaq(a)) }));
  const faqGroups = board.categories.map(c => ({ ...c, articles: c.articles.filter(isFaq) })).filter(c => c.articles.length > 0);
  const discarded = imported ? null : discardedLabel(board.discarded.count);

  const remove = async (article: BoardArticle, confirm: boolean) => {
    setBusy(true);
    try {
      setBoard(await onboardingApi.deleteBoardArticle(projectId, planId, article.id, confirm));
      setRemoving(null);
    } catch (err) {
      if (err instanceof ApiError && err.code === ARTICLE_HAS_ANSWERS) {
        setRemoving({ article, message: err.message });
      } else {
        setRemoving(null);
        toast.error(getErrorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const validate = async () => {
    setValidating(true);
    try {
      await onboardingApi.validatePlan(projectId, planId);
      await onValidated();
    } catch (err) {
      toast.error(getErrorMessage(err));
      void load().catch(() => {});
    } finally {
      setValidating(false);
    }
  };

  const drop = (categoryId: string, position?: number) => {
    const articleId = dragging.current;
    dragging.current = null;
    if (!articleId || !editable) return;
    void run(() => onboardingApi.moveBoardArticle(projectId, planId, articleId, { categoryId, ...(position !== undefined ? { position } : {}) }));
  };

  const ctx: CategoryCtx = {
    projectId, planId, board, editable, busy, run, panel, setPanel,
    onRemove: a => { void remove(a, false); },
    onDragStart: id => { dragging.current = id; },
    onDrop: drop,
  };

  return (
    <div className="pb">
      <KnowDeskMention>{imported ? 'Plan repris de votre base · modifiable' : 'Plan préparé par KnowDesk à partir de vos documents · modifiable'}</KnowDeskMention>

      {discarded && (
        <section className="pb-discarded" aria-label="Passages non repris">
          <p className="pb-discarded__line">
            <Info size={20} aria-hidden="true" className="pb-discarded__icon" />
            <span>{discarded}.</span>
            <button type="button" className="obp-link" aria-expanded={showDiscarded} onClick={() => setShowDiscarded(v => !v)}>
              {showDiscarded ? 'Masquer les passages' : 'Voir les passages'}
            </button>
          </p>
          {showDiscarded && (
            <ul className="pb-discarded__list">
              {board.discarded.passages.map(p => (
                <li key={p.id}>
                  <span className="pb-doc">{documentTitle(p.documentPath, docTitles ?? new Map())} · {p.location}</span>
                  <blockquote className="pb-excerpt">{plainExcerpt(p.excerpt)}</blockquote>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <div className="pb-toolbar">
        <p className="pb-summary">{summaryLabel(board)}</p>
        {editable && !catForm && (
          <Button variant="secondary" size="md" onClick={() => setCatForm(true)}>+ Ajouter une catégorie</Button>
        )}
      </div>

      {catForm && (
        <CategoryForm
          busy={busy}
          onCancel={() => setCatForm(false)}
          onCreate={async name => {
            if (await run(() => onboardingApi.addBoardCategory(projectId, planId, name))) setCatForm(false);
          }}
        />
      )}

      {/* Toutes les catégories ouvertes, sans repli (retours du test du 29/11). */}
      {categories.map(c => <CategorySection key={c.id} category={c} ctx={ctx} />)}

      {faqGroups.length > 0 && (
        <section className="pb-faq" aria-labelledby="pb-faq-title">
          <h2 className="pb-faq__title" id="pb-faq-title">FAQ</h2>
          <p className="pb-muted">Les questions et réponses de votre base, reprises une à une : elles rejoindront votre FAQ.</p>
          {faqGroups.map(c => (
            <div key={c.id} className="pb-faq__group">
              <h3 className="pb-faq__cat">{c.name}</h3>
              <ul className="pb-articles">
                {c.articles.map((a, i) => <ArticleRow key={a.id} article={a} category={c} index={i} ctx={ctx} />)}
              </ul>
            </div>
          ))}
        </section>
      )}

      {editable ? (
        <ActionBarContent note={board.launch.allowed
          ? (imported
            ? 'Aucune rédaction : vos articles sont repris tels quels. Vous pourrez encore ajouter ou supprimer des articles ensuite.'
            : 'La rédaction prend quelques minutes. Vous pourrez encore ajouter ou supprimer des articles ensuite.')
          : <span role="status">{board.launch.message}</span>}
        >
          <Button variant="primary" size="md" loading={validating} disabled={!board.launch.allowed || busy} onClick={() => { void validate(); }}>
            {imported ? 'Valider le plan et passer à la vérification' : 'Valider le plan et rédiger les articles'}
          </Button>
        </ActionBarContent>
      ) : (
        <ActionBarContent note={board.reviewStatus === 'valide'
          ? (imported ? 'Le plan est validé : vos articles sont prêts à vérifier.' : 'Le plan est validé : la rédaction des articles est lancée.')
          : board.launch.message}
        >
          {board.reviewStatus === 'valide' && (
            <Button variant="primary" size="md" onClick={onOpenArticles}>{imported ? 'Voir la vérification' : 'Voir la rédaction'}</Button>
          )}
        </ActionBarContent>
      )}

      {removing && (
        <ConfirmDialog
          title="Supprimer l'article ?"
          description={removing.message}
          confirmLabel="Supprimer l'article"
          cancelLabel="Annuler"
          variant="danger"
          loading={busy}
          onConfirm={() => { void remove(removing.article, true); }}
          onCancel={() => setRemoving(null)}
        />
      )}
    </div>
  );
}

// ── Une catégorie ─────────────────────────────────────────────

interface CategoryCtx {
  projectId: string;
  planId:    string;
  board:     PlanBoard;
  editable:  boolean;
  busy:      boolean;
  run:       (work: Work) => Promise<boolean>;
  panel:     Panel | null;
  setPanel:  (p: Panel | null) => void;
  onRemove:  (a: BoardArticle) => void;
  onDragStart: (articleId: string) => void;
  onDrop:    (categoryId: string, position?: number) => void;
}

function CategorySection({ category: c, ctx }: { category: BoardCategory; ctx: CategoryCtx }) {
  const [renaming, setRenaming] = useState(false);
  const [adding, setAdding] = useState(false);
  const [over, setOver] = useState(false);
  const titleId = useId();
  const { projectId, planId, editable, busy, run } = ctx;
  const suggestions = c.suggestions;

  return (
    <section
      className={cn('pb-cat', over && 'pb-cat--over')}
      aria-labelledby={titleId}
      onDragOver={e => { if (editable) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); ctx.onDrop(c.id); }}
    >
      <div className="pb-cat__head">
        {renaming ? (
          <InlineText
            label="Nouveau nom de la catégorie" initial={c.name} busy={busy} emptyMessage="Donnez un nom à la catégorie."
            onCancel={() => setRenaming(false)}
            onSave={async name => {
              if (await run(() => onboardingApi.renameBoardCategory(projectId, planId, c.id, name))) setRenaming(false);
            }}
          />
        ) : (
          <>
            <h2 className="pb-cat__title" id={titleId}>
              <span className="pb-cat__name">{c.name}</span>
              {c.isNew && <span className="badge badge--primary">Nouvelle</span>}
              {!c.isNew && c.modifiedByUser && <ByYouBadge modified />}
            </h2>
            <span className="pb-cat__tools">
              <span className="pb-count">{categoryCountLabel(c)}</span>
              {editable && (
                <button type="button" className="pb-icon-btn" aria-label={`Renommer la catégorie « ${c.name} »`} onClick={() => setRenaming(true)}>
                  <Pencil size={18} aria-hidden="true" />
                </button>
              )}
            </span>
          </>
        )}
      </div>

      {c.articles.length === 0 && (
        <p className="pb-cat__empty">
          {c.isNew
            ? (ctx.board.imported
              ? 'Cette catégorie est vide. Glissez-y des articles existants, ou ajoutez-en.'
              : 'Cette catégorie est vide. Glissez-y des articles existants, ajoutez-en, ou laissez KnowDesk vous en suggérer.')
            : 'Cette catégorie ne contient plus d\'article.'}
        </p>
      )}
      <ul className="pb-articles">
        {c.articles.map((a, i) => (
          <ArticleRow key={a.id} article={a} category={c} index={i} ctx={ctx} />
        ))}
      </ul>

      {suggestions?.status === 'en_cours' && (
        <p className="pb-note" role="status">KnowDesk cherche des articles dans vos documents…</p>
      )}
      {suggestions?.status === 'echec' && (
        <p className="pb-note pb-note--danger" role="status">KnowDesk n'a pas pu proposer d'articles pour l'instant. Réessayez dans quelques minutes.</p>
      )}
      {suggestions?.status === 'pret' && suggestions.items.length === 0 && (
        <p className="pb-note" role="status">KnowDesk n'a pas d'autre article à proposer à partir de vos documents.</p>
      )}
      {suggestions?.status === 'pret' && suggestions.items.length > 0 && (
        <KnowDeskBlock className="pb-suggestions" mention="Suggéré par KnowDesk à partir de vos documents" aria-label="Articles suggérés">
          <ul className="pb-suggestions__list">
            {suggestions.items.map(s => (
              <li key={s.id} className="pb-suggestion">
                <span className="pb-suggestion__text">
                  <strong>{s.title}</strong>
                  <span className="pb-meta">{audienceLabel(s.audience)} · {suggestionMeta(s)}</span>
                </span>
                {editable && (
                  <Button variant="secondary" size="sm" disabled={busy}
                    aria-label={`Ajouter « ${s.title} »`}
                    onClick={() => { void run(() => onboardingApi.acceptBoardSuggestion(projectId, planId, c.id, s.id)); }}
                  >Ajouter</Button>
                )}
              </li>
            ))}
          </ul>
        </KnowDeskBlock>
      )}

      {adding && (
        <AddArticleForm
          audiences={ctx.board.audiences} busy={busy} imported={ctx.board.imported === true}
          onCancel={() => setAdding(false)}
          onAdd={async body => {
            if (await run(() => onboardingApi.addBoardArticle(projectId, planId, { categoryId: c.id, ...body }))) setAdding(false);
          }}
        />
      )}

      {editable && (
        <div className="pb-cat__foot">
          {!adding && (
            <button type="button" className="pb-link-btn" onClick={() => setAdding(true)}>+ Ajouter un article</button>
          )}
          {c.isNew && !ctx.board.imported && suggestions?.status !== 'en_cours' && (
            <button type="button" className="pb-link-btn" disabled={busy}
              onClick={() => { void run(() => onboardingApi.suggestBoardArticles(projectId, planId, c.id)); }}
            >
              <Sparkles size={16} aria-hidden="true" />Suggérer des articles
            </button>
          )}
        </div>
      )}
    </section>
  );
}

// ── Un article ────────────────────────────────────────────────

function ArticleRow({ article: a, category, index, ctx }: { article: BoardArticle; category: BoardCategory; index: number; ctx: CategoryCtx }) {
  const [expanded, setExpanded] = useState(false);
  const { projectId, planId, board, editable, busy, run, panel, setPanel } = ctx;
  const shown = panel?.articleId === a.id ? panel.kind : null;
  const imported = board.imported === true;
  const line = imported
    ? (a.empty ? { text: 'À rédiger', tone: 'warning' as const } : { text: '', tone: 'muted' as const })
    : sourcesLine(a);
  const close = () => setPanel(null);
  const panelId = useId();

  const items: ActionMenuItem[] = [
    { label: 'Renommer', onClick: () => setPanel({ articleId: a.id, kind: 'rename' }) },
    { label: 'Déplacer vers une catégorie…', onClick: () => setPanel({ articleId: a.id, kind: 'move' }), hidden: board.categories.length < 2 },
    {
      label: 'Fusionner avec un article…', onClick: () => setPanel({ articleId: a.id, kind: 'merge' }),
      hidden: board.categories.reduce((n, c) => n + c.articles.length, 0) < 2,
    },
    {
      label: 'Séparer en deux articles', hidden: !a.canSplit,
      onClick: () => (imported ? setPanel({ articleId: a.id, kind: 'split' }) : void run(() => onboardingApi.splitBoardArticle(projectId, planId, a.id))),
    },
    { label: 'Changer le public', onClick: () => setPanel({ articleId: a.id, kind: 'audience' }), hidden: imported && board.audiences.length === 0 },
    { type: 'separator' },
    { label: 'Supprimer l\'article', variant: 'danger', onClick: () => ctx.onRemove(a) },
  ];

  return (
    <li
      className="pb-article"
      onDragOver={e => { if (editable) e.preventDefault(); }}
      onDrop={e => { e.preventDefault(); e.stopPropagation(); ctx.onDrop(category.id, index); }}
    >
      <div className="pb-article__row">
        {editable && (
          <span
            className="pb-grip" draggable title="Glisser pour déplacer" aria-hidden="true" data-testid={`glisser-${a.id}`}
            onDragStart={e => { e.dataTransfer?.setData('text/plain', a.id); ctx.onDragStart(a.id); }}
          >
            <GripVertical size={18} />
          </span>
        )}
        <button type="button" className="pb-article__toggle" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded(v => !v)}>
          <ChevronRight size={18} aria-hidden="true" className={cn('pb-chev', expanded && 'pb-chev--open')} />
          <span className="pb-article__text">
            <span className="pb-article__title">{a.title}</span>
            <span className="pb-meta">
              <span className="badge badge--secondary">{audienceLabel(a.audience)}</span>
              {a.origin === 'utilisateur' && <ByYouBadge />}
              {a.origin === 'knowdesk' && a.modifiedByUser && <ByYouBadge modified />}
              {imported && a.cutByKnowdesk && <KnowDeskBadge>Découpé par KnowDesk</KnowDeskBadge>}
              {line.text && <span className={cn(line.tone === 'warning' && 'badge badge--warning', line.tone === 'danger' && 'pb-danger')}>{line.text}</span>}
            </span>
          </span>
        </button>
        {editable && <ActionMenu items={items} ariaLabel={`Actions pour « ${a.title} »`} />}
      </div>

      {shown === 'rename' && (
        <div className="pb-panel">
          <InlineText
            label="Nouveau titre" initial={a.title} busy={busy} onCancel={close}
            onSave={async title => { if (await run(() => onboardingApi.updateBoardArticle(projectId, planId, a.id, { title }))) close(); }}
          />
        </div>
      )}
      {shown === 'move' && (
        <ChoicePanel
          label="Déplacer vers la catégorie" submit="Déplacer" busy={busy} onCancel={close}
          options={board.categories.filter(c => c.id !== category.id).map(c => ({ value: c.id, label: c.name }))}
          onSubmit={async categoryId => { if (await run(() => onboardingApi.moveBoardArticle(projectId, planId, a.id, { categoryId }))) close(); }}
        />
      )}
      {shown === 'merge' && (
        <ChoicePanel
          label="Fusionner avec l'article" submit="Fusionner" busy={busy} onCancel={close}
          help="L'article choisi reste, avec ses sources et celles de cet article ; vous pourrez le séparer ensuite."
          groups={board.categories.map(c => ({ label: c.name, options: c.articles.filter(x => x.id !== a.id).map(x => ({ value: x.id, label: x.title })) }))
            .filter(g => g.options.length > 0)}
          onSubmit={async into => { if (await run(() => onboardingApi.mergeBoardArticle(projectId, planId, a.id, into))) close(); }}
        />
      )}
      {shown === 'split' && (
        <ChoicePanel
          label="Séparer à l'intertitre" submit="Séparer" busy={busy} onCancel={close}
          help="La suite du texte, à partir de cet intertitre, devient un nouvel article qui porte son nom."
          options={(a.headings ?? []).map(h => ({ value: String(h.index), label: h.title }))}
          onSubmit={async value => { if (await run(() => onboardingApi.splitBoardArticle(projectId, planId, a.id, Number(value)))) close(); }}
        />
      )}
      {shown === 'audience' && (
        <ChoicePanel
          label="Public de l'article" submit="Enregistrer" busy={busy} onCancel={close}
          initial={a.audience ?? ''}
          options={[{ value: '', label: ALL_AUDIENCES }, ...board.audiences.map(p => ({ value: p, label: p }))]}
          onSubmit={async value => { if (await run(() => onboardingApi.updateBoardArticle(projectId, planId, a.id, { audience: value === '' ? null : value }))) close(); }}
        />
      )}

      {expanded && imported && (
        <div className="pb-article__detail" id={panelId}>
          <div className="pb-col">
            <span className="pb-col__title">{a.kind === 'faq' ? 'Réponse' : 'Début du texte'}</span>
            <p className="pb-muted">{a.empty ? 'Article vide : vous le rédigerez à la vérification.' : a.excerpt}</p>
          </div>
        </div>
      )}
      {expanded && !imported && (
        <div className="pb-article__detail" id={panelId}>
          <div className="pb-col">
            <span className="pb-col__title">Cet article répondra à</span>
            <ul className="pb-list">{a.questions.map(q => <li key={q}>{q}</li>)}</ul>
            {a.covers && <p className="pb-covers">Ce qu'il doit couvrir : {a.covers}</p>}
          </div>
          <div className="pb-col">
            <span className="pb-col__title">{a.documentsCount === 0 ? 'Sources' : 'Documents sources'}</span>
            {a.documentsCount === 0 ? (
              <p className="pb-muted">
                {a.sourcesStatus === 'en_cours'
                  ? 'KnowDesk cherche les passages de vos documents qui répondent à cette question.'
                  : 'Aucun passage de vos documents ne répond à cette question : vous rédigerez cet article à l\'étape suivante, ou après l\'ajout d\'un document.'}
              </p>
            ) : (
              <ul className="pb-list pb-list--plain">
                {a.documents.map(d => (
                  <li key={d.documentId}>
                    <details className="pb-source">
                      <summary>{d.documentPath} <span className="pb-muted">· {d.passages.length > 1 ? `${d.passages.length} passages` : '1 passage'}</span></summary>
                      <ul className="pb-list pb-list--plain">
                        {d.passages.map((p, i) => (
                          <li key={i}>
                            <span className="pb-doc">{p.location}</span>
                            <blockquote className="pb-excerpt">{p.excerpt}</blockquote>
                          </li>
                        ))}
                      </ul>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

// ── Formulaires sur place ─────────────────────────────────────

function InlineText({ label, initial, busy, onSave, onCancel, emptyMessage = 'Le titre est vide.' }: {
  label: string; initial: string; busy: boolean; onSave: (value: string) => void | Promise<void>; onCancel: () => void;
  emptyMessage?: string;
}) {
  const id = useId();
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    if (value.trim() === '') { setError(emptyMessage); return; }
    void onSave(value.trim());
  };
  return (
    <form className="pb-inline" onSubmit={e => { e.preventDefault(); save(); }}>
      <div className="pb-inline__field">
        <Input id={id} label={label} labelHidden value={value} maxLength={200} autoFocus error={error ?? undefined}
          onChange={e => { setValue(e.target.value); setError(null); }} />
      </div>
      <Button type="submit" variant="primary" size="md" loading={busy}>Enregistrer</Button>
      <Button type="button" variant="ghost" size="md" onClick={onCancel}>Annuler</Button>
    </form>
  );
}

interface Option { value: string; label: string }

function ChoicePanel({ label, submit, options, groups, initial, help, busy, onSubmit, onCancel }: {
  label: string; submit: string; options?: Option[]; groups?: Array<{ label: string; options: Option[] }>;
  initial?: string; help?: string; busy: boolean; onSubmit: (value: string) => void | Promise<void>; onCancel: () => void;
}) {
  const id = useId();
  const first = initial ?? options?.[0]?.value ?? groups?.[0]?.options[0]?.value ?? '';
  const [value, setValue] = useState(first);
  return (
    <form className="pb-panel pb-inline" onSubmit={e => { e.preventDefault(); void onSubmit(value); }}>
      <label htmlFor={id} className="pb-inline__label">{label}</label>
      <Select id={id} value={value} onChange={e => setValue(e.target.value)} size="lg">
        {options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        {groups?.map(g => (
          <optgroup key={g.label} label={g.label}>
            {g.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </optgroup>
        ))}
      </Select>
      <Button type="submit" variant="primary" size="md" loading={busy}>{submit}</Button>
      <Button type="button" variant="ghost" size="md" onClick={onCancel}>Annuler</Button>
      {help && <p className="pb-muted pb-inline__help">{help}</p>}
    </form>
  );
}

function CategoryForm({ busy, onCreate, onCancel }: { busy: boolean; onCreate: (name: string) => void | Promise<void>; onCancel: () => void }) {
  const id = useId();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <form className="pb-form" onSubmit={e => {
      e.preventDefault();
      if (name.trim() === '') { setError('Donnez un nom à la catégorie.'); return; }
      void onCreate(name.trim());
    }}>
      <Input id={id} label="Nom de la nouvelle catégorie" value={name} maxLength={200} autoFocus
        placeholder="Par exemple : Résiliation et changement de contrat" error={error ?? undefined}
        helperText="Vous pourrez ensuite y déplacer des articles existants ou en ajouter de nouveaux."
        onChange={e => { setName(e.target.value); setError(null); }} />
      <div className="pb-form__actions">
        <Button type="button" variant="ghost" size="md" onClick={onCancel}>Annuler</Button>
        <Button type="submit" variant="primary" size="md" loading={busy}>Créer la catégorie</Button>
      </div>
    </form>
  );
}

function AddArticleForm({ audiences, busy, onAdd, onCancel, imported = false }: {
  audiences: string[]; busy: boolean; imported?: boolean;
  onAdd: (body: { title: string; covers: string | null; audience: string | null }) => void | Promise<void>;
  onCancel: () => void;
}) {
  const base = useId();
  const [title, setTitle] = useState('');
  const [covers, setCovers] = useState('');
  const [audience, setAudience] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <form className="pb-form pb-form--article" aria-label="Nouvel article" onSubmit={e => {
      e.preventDefault();
      if (title.trim() === '') { setError(TITLE_REQUIRED); return; }
      void onAdd({ title: title.trim(), covers: covers.trim() || null, audience: audience === '' ? null : audience });
    }}>
      <span className="pb-form__title">Nouvel article</span>
      <Input id={`${base}-titre`} label="Titre, formulé comme la question du client" value={title} maxLength={200} autoFocus
        placeholder="Par exemple : Comment résilier mon contrat ?" error={error ?? undefined}
        onChange={e => { setTitle(e.target.value); setError(null); }} />
      {!imported && (
        <TextArea id={`${base}-couvrir`} label="Ce que l'article doit couvrir (facultatif)" value={covers} maxLength={2000}
          placeholder="Par exemple : délais, frais, démarches en ligne" onChange={e => setCovers(e.target.value)} />
      )}
      {audiences.length > 0 && <div className="field">
        <label htmlFor={`${base}-public`} className="field-label">Public</label>
        <Select id={`${base}-public`} size="lg" value={audience} onChange={e => setAudience(e.target.value)}>
          <option value="">{ALL_AUDIENCES}</option>
          {audiences.map(p => <option key={p} value={p}>{p}</option>)}
        </Select>
      </div>}
      <p className="pb-muted">{imported
        ? 'L\'article est créé vide : vous le rédigerez à la vérification.'
        : 'Nous cherchons ensuite les passages de vos documents qui répondent à cette question. L\'article sera rédigé avec les autres.'}</p>
      <div className="pb-form__actions">
        <Button type="button" variant="ghost" size="md" onClick={onCancel}>Annuler</Button>
        <Button type="submit" variant="primary" size="md" loading={busy}>Ajouter l'article</Button>
      </div>
    </form>
  );
}
