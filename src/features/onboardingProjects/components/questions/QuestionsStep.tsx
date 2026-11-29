import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, CircleCheck } from 'lucide-react';
import { Skeleton } from '../../../../shared/components/ui/Skeleton';
import { ConfirmDialog } from '../../../../shared/components/ui/ConfirmDialog';
import { KnowDeskCheck, KnowDeskMention } from '../../../../shared/components/ui/Origin';
import { useToast } from '../../../../shared/lib/useToast';
import { ApiError } from '../../../../shared/lib/apiClient';
import { onboardingApi } from '../../api/onboardingApi';
import {
  firstQuestion, isAnswered, isWaiting, orderedQuestions, progressLabel, questionsLead, rulesConfirmText,
  settledGroups, waitingGroups, type CategoryGroup, type Question, type QuestionAnswer, type QuestionsState,
} from '../../lib/questions';
import { QuestionCard } from './QuestionCard';
import { ChangeAnswer, SettledSheet } from './SettledQuestion';
import './questions.css';

interface QuestionsStepProps {
  projectId:  string;
  analysisId: string;
  /** L'en-tête de l'étape : « Vos règles ont réglé N questions automatiquement. M attendent votre réponse. » */
  onLead?:    (lead: string | null) => void;
  /** « Modifier mes règles » : l'étape 2, après la confirmation de US 3.4 s'il y a des réponses. */
  onModifyRules: () => void;
  /** Le passage au plan (barre d'action), avec les questions obligatoires qui restent. */
  planAction: (requiredLeft: number) => React.ReactNode;
}

function CategoryList({
  group, open, onToggle, currentId, onPick, settled,
}: {
  group: CategoryGroup; open: boolean; onToggle: () => void; currentId: string | null;
  onPick: (q: Question) => void; settled: boolean;
}) {
  const listId = `qs-cat-${group.id}`;
  return (
    <div className="obp-qs-cat">
      <button type="button" className="obp-qs-cat__head" aria-expanded={open} aria-controls={listId} onClick={onToggle}>
        <span className="obp-qs-cat__label">{group.label}</span>
        <span className="obp-qs-cat__meta">{group.meta}</span>
        <ChevronDown size={16} aria-hidden="true" className={`obp-qs-cat__chevron${open ? ' is-open' : ''}`} />
      </button>
      {open && (
        <ol id={listId} className="obp-qs-cat__list">
          {group.questions.map(q => (
            <li key={q.id}>
              <button
                type="button" className={`obp-qs-item${q.id === currentId ? ' is-current' : ''}`}
                aria-current={q.id === currentId ? 'true' : undefined} onClick={() => onPick(q)}
              >
                <span className="obp-qs-item__label">{q.title}</span>
                {isAnswered(q)
                  ? <CircleCheck size={16} className="obp-q-check" role="img" aria-label="Répondu" />
                  : settled ? <KnowDeskCheck /> : null}
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/**
 * Étape 3 « Questions » (lot 3, US 3.1 à 3.4, maquettes Carte et Changer ; audit 0.17.0). La liste
 * et le détail côte à côte (règle transverse 8) : à gauche « À vous de répondre » et « Réglées par
 * KnowDesk », en catégories repliables, seule celle de la question en cours ouverte d'abord ; à
 * droite la carte de la question, la fiche d'une question réglée ou « Changer la réponse ». Tout ce
 * qui se compte est lu dans la réponse du back.
 */
export function QuestionsStep({ projectId, analysisId, onLead, onModifyRules, planAction }: QuestionsStepProps) {
  const toast = useToast();
  const [data, setData] = useState<QuestionsState | null>(null);
  const [failed, setFailed] = useState(false);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [confirmRules, setConfirmRules] = useState(false);

  const apply = useCallback((next: QuestionsState, focus?: string | null) => {
    setData(next);
    onLead?.(questionsLead(next.summary));
    if (focus !== undefined) {
      setCurrentId(focus);
      const q = next.questions.find(x => x.id === focus);
      if (q) setOpen(new Set([q.category]));
    }
  }, [onLead]);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    onboardingApi.getQuestions(projectId, analysisId)
      .then(res => {
        // Aucune question en attente (US 3.1) : l'écran le dit d'abord ; les réglées restent à gauche.
        if (alive) apply(res, res.summary.waiting === 0 ? null : firstQuestion(res.questions)?.id ?? null);
      })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [projectId, analysisId, apply]);
  useEffect(() => () => onLead?.(null), [onLead]);

  const questions = useMemo(() => data?.questions ?? [], [data]);
  const ordered = useMemo(() => orderedQuestions(questions), [questions]);
  const current = questions.find(q => q.id === currentId) ?? null;

  if (failed) return <p className="obp-muted" role="alert">Les questions n'ont pas pu être chargées.</p>;
  if (!data) return <Skeleton className="obp-skeleton-block" />;

  const { summary } = data;
  const readOnly = !data.arbitrable;
  const go = (q: Question | null) => {
    if (!q) return;
    setChanging(false);
    setCurrentId(q.id);
    setOpen(prev => new Set([...prev, q.category]));
  };
  const index = current ? ordered.findIndex(q => q.id === current.id) : -1;
  const previous = index > 0 ? ordered[index - 1] : null;
  const next = index >= 0 && index < ordered.length - 1 ? ordered[index + 1] : null;
  const nextWaiting = current
    ? ordered.slice(index + 1).find(q => isWaiting(q) && !isAnswered(q)) ?? next
    : null;

  const write = async (run: () => Promise<QuestionsState>, focus: string | null) => {
    setSaving(true);
    try {
      apply(await run(), focus);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'La réponse n\'a pas pu être enregistrée.');
    } finally {
      setSaving(false);
    }
  };
  const answer = (q: Question, a: QuestionAnswer, applyToSameRule = false) =>
    write(() => onboardingApi.answerQuestion(projectId, analysisId, q.id, { answer: a, applyToSameRule }), q.id)
      .then(() => setChanging(false));
  const restore = (q: Question) => write(() => onboardingApi.cancelQuestionAnswer(projectId, analysisId, q.id), q.id);
  const askRules = () => { if (summary.userAnswers > 0) setConfirmRules(true); else onModifyRules(); };
  const toggle = (id: string) => setOpen(prev => {
    const s = new Set(prev);
    if (s.has(id)) s.delete(id); else s.add(id);
    return s;
  });

  const waiting = waitingGroups(questions);
  const settled = settledGroups(questions);
  const noneWaiting = summary.waiting === 0;

  return (
    <div className="obp-qs">
      {planAction(summary.requiredLeft)}
      {!noneWaiting && (
        <div className="obp-qs-progress">
          <progress max={summary.waiting} value={summary.answered} aria-label="Réponses données" />
          <span>{progressLabel(summary)}</span>
        </div>
      )}
      {readOnly && <p className="obp-muted" role="status">Questions d'une analyse précédente, en lecture seule.</p>}
      <div className="obp-qs-body">
        <aside className="obp-qs-nav" aria-label="Liste des questions">
          {waiting.length > 0 && (
            <section className="obp-qs-block" aria-labelledby="qs-waiting">
              <h2 id="qs-waiting" className="obp-qs-block__title">À vous de répondre · {summary.waiting}</h2>
              {waiting.map(g => (
                <CategoryList key={g.id} group={g} open={open.has(g.id)} onToggle={() => toggle(g.id)}
                  currentId={currentId} onPick={go} settled={false} />
              ))}
            </section>
          )}
          {settled.length > 0 && (
            <section className="obp-qs-block" aria-labelledby="qs-settled">
              <h2 id="qs-settled" className="obp-qs-block__title">
                <KnowDeskMention>Réglées par KnowDesk · {summary.settled}</KnowDeskMention>
              </h2>
              <p className="obp-qs-block__sub">Selon vos règles de l'étape 2</p>
              {settled.map(g => (
                <CategoryList key={g.id} group={g} open={open.has(g.id)} onToggle={() => toggle(g.id)}
                  currentId={currentId} onPick={go} settled />
              ))}
            </section>
          )}
        </aside>
        <div className="obp-qs-detail">
          {noneWaiting && !current && (
            <section className="obp-qs-empty" aria-label="Aucune question en attente">
              <h2 className="obp-qs-empty__title">Aucune question n'attend votre réponse</h2>
              <p className="obp-muted">
                Vos règles de l'étape 2 ont réglé toutes les questions. Vous pouvez les consulter à gauche,
                puis passer au plan.
              </p>
            </section>
          )}
          {current && current.initialStatus === 'a_repondre' && (
            <QuestionCard
              question={current} readOnly={readOnly} saving={saving}
              onAnswer={a => void answer(current, a)}
              onPrevious={previous ? () => go(previous) : null}
              onSkip={next ? () => go(nextWaiting) : null}
              onNext={next ? () => go(nextWaiting) : null}
            />
          )}
          {current && current.initialStatus === 'reglee_auto' && !changing && (
            <SettledSheet
              question={current} all={questions} readOnly={readOnly} saving={saving}
              onChange={() => setChanging(true)} onRules={askRules}
              onBack={() => { setChanging(false); setCurrentId(noneWaiting ? null : firstQuestion(questions)?.id ?? null); }} onRestore={() => void restore(current)}
            />
          )}
          {current && current.initialStatus === 'reglee_auto' && changing && !readOnly && (
            <ChangeAnswer
              question={current} all={questions} saving={saving}
              onSave={(a, sameRule) => void answer(current, a, sameRule)}
              onCancel={() => setChanging(false)}
            />
          )}
        </div>
      </div>
      {confirmRules && (
        <ConfirmDialog
          title="Modifier vos règles ?"
          description={rulesConfirmText(summary.userAnswers)}
          confirmLabel="Modifier quand même"
          cancelLabel="Annuler"
          variant="danger"
          onConfirm={() => { setConfirmRules(false); onModifyRules(); }}
          onCancel={() => setConfirmRules(false)}
        />
      )}
    </div>
  );
}
