import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CircleCheck } from 'lucide-react';
import { Button } from '../../../../shared/components/ui/Button';
import { Badge } from '../../../../shared/components/ui/StatusBadge';
import { Alert } from '../../../../shared/components/ui/Alert';
import { ruleLine, TYPE_TAG, type Question, type QuestionAnswer } from '../../lib/questions';
import { ExtractToggle, ValueChoices } from './ValueChoices';
import { OtherAnswer } from './OtherAnswer';

/**
 * Le champ libre est ouvert d'emblée sans valeur à choisir, avec une réponse texte, et sur une
 * information incomplète : la valeur que les documents donnent (`values`) y est proposée en plus du
 * champ, pas à sa place. Une valeur choisie le laisse fermé.
 */
function otherOpenAtFirst(q: Question): boolean {
  if (q.answer?.kind === 'value') return false;
  return q.values.length === 0 || q.answer?.kind === 'text' || q.type === 'incomplet' || Boolean(q.unclearAnswer);
}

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
  // La réponse saisie, telle que le back la rend (`answer: { kind: 'text', text }`) : elle reste
  // affichée dans le champ, modifiable, et se réenregistre par la même route.
  const textAnswer = q.answer?.kind === 'text' ? q.answer.text : '';
  // Une réponse à préciser (lot « contrat d'analyse commun ») : la question est revenue en attente,
  // son texte est remis dans le champ, rien n'est perdu ; le message du back dit quoi faire.
  const unclear = q.answer === null ? q.unclearAnswer ?? null : null;
  const [other, setOther] = useState(otherOpenAtFirst(q));
  const [text, setText] = useState(textAnswer || unclear?.text || '');
  // Une autre question : son état à elle.
  useEffect(() => {
    setOther(otherOpenAtFirst(q));
    setText(textAnswer || unclear?.text || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.id]);
  // Une réponse texte rendue par le back (enregistrement, relecture) : le champ la montre, ouvert.
  useEffect(() => {
    if (textAnswer === '') return;
    setText(textAnswer);
    setOther(true);
  }, [textAnswer]);
  const saved = textAnswer !== '' && text.trim() === textAnswer;

  // Les choix s'excluent (retours du porteur du 11/12) : « Autre réponse » ouvert, aucune valeur
  // n'est montrée sélectionnée ; la valeur enregistrée le reste jusqu'à ce qu'un texte la remplace.
  const savedId = q.answer?.kind === 'value' ? q.answer.valueId : null;
  const savedValue = q.values.find(v => v.id === savedId) ?? null;
  const selected = other ? null : savedValue?.id ?? null;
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
        {unclear && <Alert tone="warning" className="obp-qs-card__unclear">{unclear.message}</Alert>}
        {q.values.length > 0 && (
          <ValueChoices
            values={q.values} selected={selected} disabled={readOnly || saving}
            onSelect={valueId => { setOther(false); onAnswer({ kind: 'value', valueId }); }}
          />
        )}
        {(q.values.length === 0 || q.type === 'incomplet') && q.contextQuotes.length > 0 && (
          <div className="obp-qs-context">
            <p className="obp-qs-context__title">Ce que disent vos documents</p>
            <ExtractToggle quotes={q.contextQuotes} />
          </div>
        )}
        <OtherAnswer
          question={q.question} example={q.example ?? null} open={other} onChoose={() => setOther(true)}
          text={text} onText={setText} disabled={readOnly || saving}
        >
          {savedValue && (
            <p className="obp-qs-other__pending" role="note">
              Votre réponse précédente, « {savedValue.label} », reste enregistrée tant que vous n'enregistrez pas ce texte.
            </p>
          )}
          <div className="obp-qs-other__actions">
            {saved && (
              <span className="obp-qs-other__saved" role="status">
                <CircleCheck size={16} aria-hidden="true" />Réponse enregistrée
              </span>
            )}
            <Button
              variant="secondary" size="md" loading={saving}
              disabled={readOnly || text.trim() === '' || saved}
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
