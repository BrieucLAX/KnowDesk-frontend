import React, { useCallback, useEffect, useState, useMemo } from 'react';
import { useLocation }  from 'react-router-dom';
import '../faqs.css';
import { useFaq }       from '../hooks/useFaq';
import { Button }       from '../../../shared/components/ui/Button';
import { Input }        from '../../../shared/components/ui/Input';
import { Skeleton }     from '../../../shared/components/ui/Skeleton';
import { TagsInput }    from '../../articles/components/TagsInput';
import { FaqHelpfulButtons } from './FaqHelpfulButtons';
import { FaqHistoryPanel }   from './FaqHistoryPanel';
import { formatRelative }    from '../../../shared/lib/formatDate';
import { apiClient, ApiError } from '../../../shared/lib/apiClient';
import { useToast }     from '../../../shared/lib/useToast';
import { cn }           from '../../../shared/lib/cn';
import { mayEditFaq } from '../lib/rights';
import type { FaqDetail, FaqStatus, FaqVisibility } from '../types';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { RichTextEditor } from '../../editor/components/RichTextEditor';
import { useAuthStore, selectUserRole } from '../../../store/authStore';
import { usePublish, useSendToReview } from '../../articles/hooks/usePublish';
import { PublicationNotice } from '../../articles/components/PublicationNotice';
import { useValidation } from '../../articles/hooks/useValidation';
import { KIND, type Goal } from '../../articles/lib/contentKinds';
import { ArticleMarks, ArticleStatusBadge, StateMarkText } from '../../articles/components/ReviewMarks';
import { ensureSequence, positionOf, type Position } from '../../articles/lib/sequence';
import { nextToPublish } from '../../articles/lib/nextToPublish';
import { usePublicationNotice } from '../../articles/lib/publicationNotice';
import { canPublishArticles, canReviewArticles, isEmptyHtml, isUnpublished, mayPublish, mayReturnToReview, maySendToReview, mayValidate } from '../../articles/lib/states';
import type { PublishedArticle } from '../../articles/api/publicationApi';
import { hasModule } from '../../../shared/lib/modules';

interface Category {
  id:       string;
  name:     string;
  children: Category[];
}

function flattenCategories(cats: Category[], depth = 0): { id: string; name: string; depth: number }[] {
  return cats.flatMap(c => [
    { id: c.id, name: c.name, depth },
    ...flattenCategories(c.children, depth + 1),
  ]);
}

interface FaqEditorProps {
  /** undefined = mode création, sinon mode édition */
  faqId?:        string;
  /** Pré-remplir la question (utile pour le suggesteur depuis Analytics — P1) */
  initialQuestion?: string;
  onSaved:  (id: string) => void;
  onCancel: () => void;
  /** Précédente, suivante, « Publier et passer au suivant » : l'éditeur d'une autre FAQ. */
  onOpenFaq?: (id: string) => void;
}

const QUESTION_MAX = 200;
const ANSWER_MAX   = 2000;
const ANSWER_SOFT  = 500;

/**
 * L'éditeur d'une FAQ, et le seul écran où elle se lit en entier : pas de page de lecture. Les gestes
 * des articles y sont donc (KD-73) : publier, valider, passer au suivant, envoyer ou remettre en relecture.
 * Une saisie non enregistrée est enregistrée d'abord : ce qui est publié ou validé est ce qu'on voit à
 * l'écran. Publier ou valider sans rien avoir changé n'enregistre rien : le texte part tel qu'il a été relu.
 */
export function FaqEditor({ faqId, initialQuestion, onSaved, onCancel, onOpenFaq }: FaqEditorProps) {
  const { faq, loading, saving, create, update, setTags, reload } = useFaq(faqId);
  const role = useAuthStore(selectUserRole);
  /** Administrateur et responsable : tout ; relecteur : la question et la réponse d'une FAQ pas encore publiée. */
  const manages = canPublishArticles(role);
  const status: FaqStatus = faq?.status ?? 'draft';
  const canEdit = faq ? mayEditFaq(role, faq) : manages;
  const toast = useToast();
  const location = useLocation();

  // Pré-remplir la question depuis le query param ?question=… (suggesteur Analytics)
  const seededQuestion = useMemo(() => {
    if (initialQuestion) return initialQuestion;
    if (faqId) return '';   // mode édition — la valeur vient de l'API
    const fromUrl = new URLSearchParams(location.search).get('question');
    return fromUrl ?? '';
  }, [initialQuestion, faqId, location.search]);

  const [question,         setQuestion]         = useState(seededQuestion);
  const [answer,           setAnswer]           = useState('');
  const [categoryId,       setCategoryId]       = useState<string>('');
  const [linkedArticleId,  setLinkedArticleId]  = useState<string>('');
  const [visibility,       setVisibility]       = useState<FaqVisibility>('internal');
  // « Public » ne sert qu'au chatbot : sans le module, le choix est masqué et la valeur enregistrée
  // de la FAQ est renvoyée telle quelle (séquence 2 du masquage, comme pour les articles).
  const chatbotModule = hasModule(useAuthStore(s => s.session?.organization), 'chatbot');
  const [tags,             setLocalTags]        = useState<string[]>([]);
  const [categories,       setCategories]       = useState<Category[]>([]);

  // Hydrate les champs quand la FAQ est chargée (mode édition)
  useEffect(() => {
    if (!faq) return;
    setQuestion(faq.question);
    setAnswer(faq.answer);
    setCategoryId(faq.category_id ?? '');
    setLinkedArticleId(faq.linked_article_id ?? '');
    setVisibility(faq.visibility);
    setLocalTags(faq.tags);
  }, [faq]);

  // Charge les catégories
  useEffect(() => {
    apiClient.get<Category[]>('/categories')
      .then(setCategories)
      .catch(err => toast.error(err instanceof ApiError ? err.message : 'Impossible de charger les catégories. Rechargez la page.'));
  }, [toast]);

  const flatCats = useMemo(() => flattenCategories(categories), [categories]);

  const htmlAnswer = faq?.answer_format === 'html';
  const isValid = question.trim().length > 0 && (htmlAnswer ? !isEmptyHtml(answer) : answer.trim().length > 0);
  const answerCharCount = answer.length;
  const answerOverSoft  = answerCharCount > ANSWER_SOFT;

  const textChanged = !faq || question.trim() !== faq.question || answer.trim() !== faq.answer.trim();
  const metaChanged = !faq || visibility !== faq.visibility || (categoryId || null) !== faq.category_id || (linkedArticleId || null) !== faq.linked_article_id;
  const tagsChanged = !faq || [...tags].sort().join('\n') !== [...faq.tags].sort().join('\n');

  /** Une saisie non enregistrée : passer à une autre FAQ la perdrait. */
  const unsaved = textChanged || (manages && (metaChanged || tagsChanged));

  /** Enregistre ce qui a changé et rend la FAQ, à son état d'après ; une nouvelle FAQ est créée en brouillon, une seule fois. */
  const save = async (): Promise<FaqDetail | null> => {
    if (!isValid) {
      toast.error('Saisissez une question et une réponse avant d\'enregistrer.');
      return null;
    }
    const text = { question: question.trim(), answer: answer.trim() };
    const meta = { visibility, categoryId: categoryId || null, linkedArticleId: linkedArticleId || null };
    if (!faq) return create({ ...text, ...meta, tags });
    let saved: FaqDetail | null = faq;
    if (textChanged || (manages && metaChanged)) {
      saved = await update(faq.id, { ...(textChanged && text), ...(manages && metaChanged && meta), expectedStatus: status });
      if (!saved) return null;
    }
    if (manages && tagsChanged && !await setTags(faq.id, tags)) return null;
    return saved;
  };

  /** Une FAQ publiée reste en ligne, comme un article ; une FAQ validée dont le texte change repasse en relecture (le back décide). */
  const handleSave = async () => {
    const saved = await save();
    if (!saved) return;
    toast.success(status === 'published' ? 'FAQ enregistrée. Elle reste publiée, avec vos modifications.'
      : status === 'validated' && saved.status === 'in_review' ? KIND.faq.backInReview
      : status === 'draft' ? 'FAQ enregistrée en brouillon.' : 'FAQ enregistrée.');
    onSaved(saved.id);
  };
  const handleSaveOnline = async () => {
    const saved = await save();
    if (saved) { toast.success('FAQ mise à jour.'); onSaved(saved.id); }
  };

  // ── États et publication : les règles et les messages des articles ──
  const id = faq?.id;
  const [position, setPosition] = useState<Position | null>(null);
  const undone = usePublicationNotice(n => n.undone);
  /** Un relecteur valide : sa suite est celle des FAQ en relecture ; qui publie, celle des FAQ à publier. */
  const goal: Goal = manages ? 'publish' : 'review';
  useEffect(() => {
    if (!id || !canReviewArticles(role)) return;
    let alive = true;
    setPosition(positionOf(id, 'faq', goal));
    ensureSequence({ id, status }, 'faq').then(() => { if (alive) setPosition(positionOf(id, 'faq', goal)); }).catch(() => {});
    return () => { alive = false; };
  }, [id, status, role, goal, undone]);

  const goToNext = useCallback(async (from: string) => {
    const following = await nextToPublish(from, 'faq', goal);
    if (following && onOpenFaq) { window.scrollTo(0, 0); onOpenFaq(following); return; }
    usePublicationNotice.getState().setNothingLeft('faq', goal);
    onSaved(from);
  }, [goal, onOpenFaq, onSaved]);
  const onPublished = useCallback((published: PublishedArticle, next: boolean) => {
    if (next) void goToNext(published.id); else onSaved(published.id);
  }, [goToNext, onSaved]);
  const { publish, publishing, alertDialog } = usePublish({
    kind: 'faq', onPublished, onStale: () => { if (id) void reload(id); },
  });
  const { send, sending } = useSendToReview('faq');
  const reread = useCallback((faqIdNow: string) => { void reload(faqIdNow); }, [reload]);
  // « Valider » laisse dans l'éditeur : la FAQ relue porte son nouvel état.
  const onValidated = useCallback((from: string, next: boolean) => { if (next) void goToNext(from); else reread(from); }, [goToNext, reread]);
  const { validate, returnToReview, working, alertDialog: validateDialog } = useValidation({ kind: 'faq', onValidated, onChanged: reread });
  const busy = saving || sending || publishing !== null || working !== null;

  const handlePublish = async (next = false) => {
    const saved = await save();
    if (saved) await publish({ id: saved.id, title: question.trim(), status: saved.status }, { next });
  };
  const handleSend = async () => {
    const saved = await save();
    if (saved && await send(saved.id)) onSaved(saved.id);
  };
  const handleValidate = async (next = false) => {
    const saved = await save();
    if (saved) await validate({ id: saved.id, title: question.trim() }, { next });
  };
  const handleReturn = async () => {
    const saved = await save();
    if (!saved) return;
    // La saisie enregistrée a suffi : modifiée, la FAQ est déjà de nouveau en relecture.
    if (saved.status === 'in_review') toast.success(KIND.faq.backInReview);
    else await returnToReview(saved.id);
  };
  const actionable = { status, stateMark: faq?.stateMark };
  const canSend = canEdit && maySendToReview(role, actionable);
  const canPublish = mayPublish(role, actionable);
  const canValidate = mayValidate(role, actionable);
  const canReturn = mayReturnToReview(role, actionable);
  const note = !faq || !canReviewArticles(role) ? null
    : status === 'validated' ? KIND.faq.alreadyValid
    : status === 'in_review' ? (canPublish ? 'Publier vaut validation.' : KIND.faq.reviewerNote) : null;

  if (faqId && loading) {
    return (
      <div className="faq-editor">
        <Skeleton className="sk-title" />
        <Skeleton className="sk-p" />
      </div>
    );
  }

  return (
    <div className="faq-editor">
      {alertDialog}
      {validateDialog}
      <PublicationNotice currentArticleId={id} />
      <div className="faq-editor__topbar">
        <button type="button" className="faq-editor__back icon-label" onClick={onCancel}><ArrowLeft size={16} />Annuler</button>
        <h1 className="faq-editor__heading">{!faq ? 'Nouvelle FAQ' : canEdit ? 'Modifier la FAQ' : 'FAQ'}</h1>
        {position && onOpenFaq && (
          <div className="article-position" role="group" aria-label="Position dans la liste" title={unsaved ? 'Enregistrez vos modifications avant de changer de FAQ.' : undefined}>
            <button type="button" aria-label="FAQ précédente" disabled={!position.previous || busy || unsaved} onClick={() => onOpenFaq(position.previous!)}><ChevronLeft size={20} /></button>
            <span>{position.label}</span>
            <button type="button" aria-label="FAQ suivante" disabled={!position.next || busy || unsaved} onClick={() => onOpenFaq(position.next!)}><ChevronRight size={20} /></button>
          </div>
        )}
        {canEdit && (
          <div className="faq-editor__topbar-actions">
            <Button variant="ghost" size="sm" onClick={() => { void handleSave(); }} disabled={busy}>
              {status === 'in_review' || status === 'validated' ? 'Enregistrer' : 'Enregistrer le brouillon'}
            </Button>
            {canSend && (
              <Button variant="secondary" size="sm" onClick={() => { void handleSend(); }} loading={sending} disabled={!isValid || (busy && !sending)}>Envoyer en relecture</Button>
            )}
            {canReturn && (
              <Button variant={canPublish ? 'ghost' : 'secondary'} size="sm" onClick={() => { void handleReturn(); }} loading={working === 'return'} disabled={!isValid || (busy && working !== 'return')}>Remettre en relecture</Button>
            )}
            {canValidate && (
              <Button variant={canPublish ? 'ghost' : 'secondary'} size="sm" onClick={() => { void handleValidate(); }} loading={working === 'validate'} disabled={!isValid || (busy && working !== 'validate')}>Valider</Button>
            )}
            {canValidate && !canPublish && onOpenFaq && (
              <Button variant="primary" size="sm" onClick={() => { void handleValidate(true); }} loading={working === 'next'} disabled={!isValid || (busy && working !== 'next')}>Valider et passer au suivant</Button>
            )}
            {canPublish && (
              <Button
                variant={status === 'draft' ? 'primary' : 'secondary'} size="sm" onClick={() => { void handlePublish(); }}
                loading={publishing === 'publish'} disabled={!isValid || (busy && publishing !== 'publish')}
              >Publier</Button>
            )}
            {canPublish && status !== 'draft' && onOpenFaq && (
              <Button
                variant="primary" size="sm" onClick={() => { void handlePublish(true); }}
                loading={publishing === 'next'} disabled={!isValid || (busy && publishing !== 'next')}
              >Publier et passer au suivant</Button>
            )}
            {status === 'published' && (
              <Button variant="primary" size="sm" onClick={() => { void handleSaveOnline(); }} disabled={!isValid || busy}>Publier les modifications</Button>
            )}
          </div>
        )}
      </div>

      <div className="faq-editor__body">
        {faq && (
          <div className="faq-editor__state">
            <ArticleStatusBadge status={status} />
            <StateMarkText mark={faq.stateMark} />
            <ArticleMarks status={status} missing={faq.missing ?? []} toCompleteCount={faq.toComplete?.length ?? 0} />
            {isUnpublished(status) && <span className="faq-editor__state-text">Vos conseillers et vos clients ne voient pas encore cette FAQ.{note && ` ${note}`}</span>}
          </div>
        )}

        {faq && (faq.views > 0 || (faq.helpful_yes + faq.helpful_no) > 0) && (
          <div className="faq-editor__stats">
            <span className="faq-editor__stat">
              <span className="faq-editor__stat-label">Vues</span>
              <span className="faq-editor__stat-value">{faq.views}</span>
            </span>
            <span className="faq-editor__stat">
              <span className="faq-editor__stat-label">Score helpful</span>
              <FaqHelpfulButtons
                faqId={faq.id}
                helpfulYes={faq.helpful_yes}
                helpfulNo={faq.helpful_no}
                readOnly
              />
            </span>
            <span className="faq-editor__stat">
              <span className="faq-editor__stat-label">Dernière révision</span>
              <span className="faq-editor__stat-value">
                {formatRelative(faq.last_reviewed_at ?? faq.updated_at)}
              </span>
            </span>
          </div>
        )}

        <Input
          id="faq-question"
          label="Question"
          required
          maxLength={QUESTION_MAX}
          placeholder="Comment retourner un produit ?"
          value={question}
          readOnly={!canEdit}
          onChange={e => setQuestion(e.target.value)}
          helperText={`${question.length} / ${QUESTION_MAX} caractères`}
        />

        <div className="field">
          <label htmlFor="faq-answer" id="faq-answer-label" className="field-label">
            Réponse
            <span className="field-required" aria-hidden="true"> *</span>
          </label>
          {htmlAnswer ? (
            // KD-20 : la réponse d'une FAQ importée garde sa mise en forme, ses liens et ses images.
            <RichTextEditor value={answer} onChange={setAnswer} toolbar="faq" labelledBy="faq-answer-label" readOnly={!canEdit} />
          ) : (
            <>
              <textarea
                id="faq-answer"
                className={cn('field-input', 'faq-editor__textarea', answerOverSoft && 'faq-editor__textarea--warning')}
                rows={6}
                maxLength={ANSWER_MAX}
                placeholder="Donnez la réponse la plus directe possible. Visez 1 à 3 phrases."
                value={answer}
                readOnly={!canEdit}
                onChange={e => setAnswer(e.target.value)}
              />
              <p className={cn('field-helper', answerOverSoft && 'field-helper--warning')}>
                {answerCharCount} / {ANSWER_MAX} caractères
                {answerOverSoft && ` — au-delà de ${ANSWER_SOFT} caractères, envisagez plutôt un article complet`}
              </p>
            </>
          )}
        </div>

        {manages && <><div className="field">
          <label htmlFor="faq-category" className="field-label">Catégorie</label>
          <select
            id="faq-category"
            className="field-input"
            value={categoryId}
            onChange={e => setCategoryId(e.target.value)}
          >
            <option value="">— Aucune —</option>
            {flatCats.map(c => (
              <option key={c.id} value={c.id}>
                {' '.repeat(c.depth * 2)}{c.depth > 0 ? '↳ ' : ''}{c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="faq-tags" className="field-label">Tags</label>
          <TagsInput id="faq-tags" describedBy="faq-tags-helper" value={tags} onChange={setLocalTags} max={10} />
          <p id="faq-tags-helper" className="field-helper">Appuyez sur Entrée ou tapez une virgule après chaque tag (10 au maximum).</p>
        </div></>}

        {id && canReviewArticles(role) && <FaqHistoryPanel faqId={id} version={`${status}-${faq?.updated_at}`} />}

        {manages && chatbotModule && <div className="field">
          <label className="field-label">Visibilité</label>
          <div className="faq-editor__visibility">
            <label className={cn('faq-editor__radio', visibility === 'internal' && 'faq-editor__radio--active')}>
              <input
                type="radio"
                name="visibility"
                value="internal"
                checked={visibility === 'internal'}
                onChange={() => setVisibility('internal')}
              />
              <span className="faq-editor__radio-title">Interne</span>
              <span className="faq-editor__radio-desc">Visible par votre équipe uniquement</span>
            </label>
            <label className={cn('faq-editor__radio', visibility === 'public' && 'faq-editor__radio--active')}>
              <input
                type="radio"
                name="visibility"
                value="public"
                checked={visibility === 'public'}
                onChange={() => setVisibility('public')}
              />
              <span className="faq-editor__radio-title">
                Public
                <span className="badge badge--info faq-editor__radio-badge">Bientôt</span>
              </span>
              <span className="faq-editor__radio-desc">Utilisable sur votre site (bientôt disponible)</span>
            </label>
          </div>
        </div>}
      </div>
    </div>
  );
}
