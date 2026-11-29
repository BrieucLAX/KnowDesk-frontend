import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button } from '../../../../shared/components/ui/Button';
import { Badge } from '../../../../shared/components/ui/StatusBadge';
import { ruleLine, TYPE_TAG, type Question, type QuestionAnswer } from '../../lib/questions';
import { ExtractToggle, ValueChoices } from './ValueChoices';
import { OtherAnswer } from './OtherAnswer';

interface QuestionCardProps {
  question:  Question;
  readOnly:  boolean;
  saving:    boolean;
  onAnswer:  (answer: QuestionAnswer) => void;
  onPrevious: (() => void) | null;
  onSkip:    (() => void) | null;
  onNext:    (() => void) | null;
}

/**
 * La carte d'une question qui attend une réponse (US 3.2, maquette Carte) : titre en langage
 * métier, ligne de la règle de l'étape 2, une seule question, les valeurs comme réponses, le
 * troisième choix ; Précédent, Passer, Question suivante. Choisir une valeur répond tout de suite ;
 * un texte, une fois enregistré. « Passer » n'enregistre rien.
 */
export function QuestionCard({ question: q, readOnly, saving, onAnswer, onPrevious, onSkip, onNext }: QuestionCardProps) {
  const textAnswer = q.answer?.kind === 'text' ? q.answer.text : '';
  const [other, setOther] = useState(q.values.length === 0 || textAnswer !== '');
  const [text, setText] = useState(textAnswer);
  useEffect(() => {
    setOther(q.values.length === 0 || textAnswer !== '');
    setText(textAnswer);
  }, [q.id, q.values.length, textAnswer]);

  const selected = q.answer?.kind === 'value' ? q.answer.valueId : null;
  const rule = ruleLine(q);
  const titleId = `q-titre-${q.id}`;

  return (
    <article className="obp-qs-card" aria-labelledby={titleId}>
      <div className="obp-qs-card__tags">
        <Badge tone="neutral">{TYPE_TAG[q.type]}</Badge>
        {q.required && <Badge tone="neutral">Obligatoire</Badge>}
      </div>
      <div className="obp-qs-card__head">
        <h2 id={titleId} className="obp-qs-card__title">{q.title}</h2>
        {rule && <p className="obp-qs-card__rule">{rule}</p>}
      </div>
      <fieldset className="obp-qs-card__answers" disabled={readOnly}>
        <legend className="obp-qs-card__question">{q.question}</legend>
        {q.values.length > 0 && (
          <ValueChoices
            values={q.values} selected={selected} disabled={readOnly || saving}
            onSelect={valueId => { setOther(false); onAnswer({ kind: 'value', valueId }); }}
          />
        )}
        {q.values.length === 0 && q.contextQuotes.length > 0 && (
          <div className="obp-qs-context">
            <p className="obp-qs-context__title">Ce que disent vos documents</p>
            <ExtractToggle quotes={q.contextQuotes} />
          </div>
        )}
        <OtherAnswer
          question={q.question} example={q.example ?? null} open={other} onOpen={() => setOther(o => !o)}
          text={text} onText={setText} disabled={readOnly || saving}
        >
          <div className="obp-qs-other__actions">
            <Button
              variant="secondary" size="md" loading={saving}
              disabled={readOnly || text.trim() === '' || text.trim() === textAnswer}
              onClick={() => onAnswer({ kind: 'text', text: text.trim() })}
            >
              Enregistrer la réponse
            </Button>
          </div>
        </OtherAnswer>
      </fieldset>
      <nav className="obp-qs-card__nav" aria-label="Navigation entre les questions">
        {onPrevious ? (
          <Button variant="ghost" size="md" onClick={onPrevious}><ArrowLeft size={16} aria-hidden="true" />Précédent</Button>
        ) : <span />}
        <div className="obp-qs-card__nav-right">
          {onSkip && <Button variant="secondary" size="md" onClick={onSkip}>Passer</Button>}
          {onNext && (
            <Button variant="primary" size="md" onClick={onNext}>Question suivante<ArrowRight size={16} aria-hidden="true" /></Button>
          )}
        </div>
      </nav>
    </article>
  );
}
