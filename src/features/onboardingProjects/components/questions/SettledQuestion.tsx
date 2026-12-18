import React, { useState } from 'react';
import { ArrowLeft, Info } from 'lucide-react';
import { Button } from '../../../../shared/components/ui/Button';
import { Badge } from '../../../../shared/components/ui/StatusBadge';
import { KnowDeskBadge } from '../../../../shared/components/ui/Origin';
import {
  announcementLines, answerText, decisionReminder, discardedValues, retainedValue, ruleApplied, sameRuleDocuments, SETTLED_LABEL,
  valueSource, type Question, type QuestionAnswer, type SettledCategory,
} from '../../lib/questions';
import { ExtractToggle, ValueChoices } from './ValueChoices';
import { OtherAnswer } from './OtherAnswer';

const listOf = (names: string[]) => names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`;

interface SettledSheetProps {
  question:  Question;
  all:       Question[];
  readOnly:  boolean;
  saving:    boolean;
  onChange:  () => void;
  onRules:   () => void;
  onBack:    () => void;
  onRestore: () => void;
}

/**
 * La fiche d'une question réglée par KnowDesk (US 3.3, maquette Carte, vue « auto ») : badge prune,
 * valeur écartée barrée et valeur retenue, chacune avec « Voir l'extrait », la règle appliquée et les
 * autres documents traités de la même façon ; « Changer la réponse », « Modifier mes règles ».
 * KD-1 lot 2 : réglée par l'annonce d'un e-mail interne, la date d'envoi, la phrase de l'annonce et,
 * s'il y en a une, la date d'effet.
 * Une réponse changée par l'utilisateur s'affiche en pétrole clair, « Réponse modifiée par vous ».
 */
export function SettledSheet({ question: q, all, readOnly, saving, onChange, onRules, onBack, onRestore }: SettledSheetProps) {
  const kept = retainedValue(q);
  const set = discardedValues(q);
  const applied = ruleApplied(q);
  const announced = announcementLines(q);
  const same = sameRuleDocuments(q, all);
  const changed = q.answerOrigin === 'utilisateur';
  const titleId = `q-titre-${q.id}`;
  return (
    <article className="obp-qs-card" aria-labelledby={titleId}>
      <div className="obp-qs-card__tags">
        <KnowDeskBadge>Réglé automatiquement par KnowDesk</KnowDeskBadge>
        <Badge tone="neutral">{SETTLED_LABEL[q.category as SettledCategory]}</Badge>
      </div>
      <div className="obp-qs-card__head">
        <h2 id={titleId} className="obp-qs-card__title">{q.title}</h2>
        {changed && <p><Badge tone="primary">Réponse modifiée par vous · {answerText(q)}</Badge></p>}
        <p className="obp-qs-card__rule">{q.question}</p>
      </div>
      <div className="obp-qs-values">
        {set.map(v => (
          <div key={v.id} className="obp-qs-value obp-qs-value--discarded">
            <span className="obp-qs-value__source">{valueSource(v)}</span>
            <span className="obp-qs-value__label"><s>{v.label}</s></span>
            <span className="obp-qs-value__state">Écartée</span>
            <ExtractToggle quotes={v.quotes} />
          </div>
        ))}
        {kept && (
          <div className="obp-qs-value obp-qs-value--retained">
            <span className="obp-qs-value__source">{valueSource(kept)}</span>
            <span className="obp-qs-value__label">{kept.label}</span>
            <span className="obp-qs-value__state">Retenue dans la base</span>
            <ExtractToggle quotes={kept.quotes} />
          </div>
        )}
      </div>
      <div className="obp-qs-info" role="note">
        <Info size={18} aria-hidden="true" className="obp-qs-info__icon" />
        <div>
          {applied && <p><strong>Règle appliquée :</strong> {applied}</p>}
          {announced && (
            <>
              <p>{announced.sent}</p>
              <blockquote className="obp-qs-announce">{announced.quote}</blockquote>
              {announced.effective && <p>{announced.effective}</p>}
            </>
          )}
          {same.length > 0 && (
            <p>{listOf(same)}, qui {same.length > 1 ? 'reprenaient' : 'reprenait'} la même valeur, {same.length > 1 ? 'sont traités' : 'est traité'} de la même façon.</p>
          )}
          {!readOnly && <button type="button" className="obp-qs-link" onClick={onRules}>Modifier mes règles</button>}
        </div>
      </div>
      <div className="obp-qs-card__nav obp-qs-card__nav--sheet">
        <Button variant="ghost" size="md" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" />Retour aux questions</Button>
        {!readOnly && (
          <div className="obp-qs-card__nav-right">
            {changed && <Button variant="ghost" size="md" loading={saving} onClick={onRestore}>Revenir au choix de KnowDesk</Button>}
            <Button variant="secondary" size="md" onClick={onChange}>Changer la réponse</Button>
          </div>
        )}
      </div>
    </article>
  );
}

interface ChangeAnswerProps {
  question: Question;
  all:      Question[];
  saving:   boolean;
  onSave:   (answer: QuestionAnswer, applyToSameRule: boolean) => void;
  onCancel: () => void;
}

/**
 * « Changer la réponse » (US 3.3, maquette Changer) : le rappel de la décision, la question et les
 * valeurs comme réponses, celle de KnowDesk présélectionnée et marquée « Choix de KnowDesk », le
 * troisième choix, la portée (la réponse ne vaut que pour cette question ; la case l'applique aussi
 * aux autres documents réglés par la même règle). « Annuler » revient à la fiche sans changement.
 */
export function ChangeAnswer({ question: q, all, saving, onSave, onCancel }: ChangeAnswerProps) {
  const kept = retainedValue(q);
  const current = q.answer;
  const [selected, setSelected] = useState<string | null>(current?.kind === 'value' ? current.valueId : (current ? null : kept?.id ?? null));
  const [other, setOther] = useState(current?.kind === 'text');
  const [text, setText] = useState(current?.kind === 'text' ? current.text : '');
  const [apply, setApply] = useState(false);
  const same = sameRuleDocuments(q, all);
  const titleId = `q-changer-${q.id}`;
  const answer: QuestionAnswer | null = other
    ? (text.trim() ? { kind: 'text', text: text.trim() } : null)
    : (selected ? { kind: 'value', valueId: selected } : null);
  const unchanged = answer === null
    || (answer.kind === 'value' && q.answerOrigin === 'knowdesk' && answer.valueId === kept?.id);

  return (
    <article className="obp-qs-card obp-qs-card--change" aria-labelledby={titleId}>
      <div className="obp-qs-card__tags"><KnowDeskBadge>Réglé automatiquement par KnowDesk</KnowDeskBadge></div>
      <div className="obp-qs-card__head">
        <h2 id={titleId} className="obp-qs-card__title">Changer la réponse retenue</h2>
        <p className="obp-qs-card__rule">{decisionReminder(q)}</p>
      </div>
      <fieldset className="obp-qs-card__answers">
        <legend className="obp-qs-card__question">{q.question}</legend>
        <ValueChoices
          values={q.values} selected={other ? null : selected} knowdeskId={kept?.id ?? null} disabled={saving}
          onSelect={id => { setOther(false); setSelected(id); }}
        />
        <OtherAnswer
          question={q.question} example={q.example ?? null} open={other} disabled={saving}
          onChoose={() => setOther(true)} text={text} onText={setText}
        />
      </fieldset>
      <div className="obp-qs-info" role="note">
        <Info size={18} aria-hidden="true" className="obp-qs-info__icon" />
        <div>
          <p>
            Votre réponse remplacera celle de KnowDesk pour ce point.
            {same.length > 0 && ` ${listOf(same)}, ${same.length > 1 ? 'réglés' : 'réglé'} par la même règle, ${same.length > 1 ? 'gardent' : 'garde'} pour l'instant la réponse de KnowDesk.`}
          </p>
          {same.length > 0 && (
            <label className="obp-qs-check">
              <input type="checkbox" checked={apply} onChange={e => setApply(e.target.checked)} />
              Appliquer aussi ma réponse à {listOf(same)}
            </label>
          )}
        </div>
      </div>
      <div className="obp-qs-card__nav obp-qs-card__nav--sheet">
        <Button variant="ghost" size="md" onClick={onCancel}>Annuler</Button>
        <Button variant="primary" size="md" loading={saving} disabled={unchanged} onClick={() => answer && onSave(answer, apply)}>
          Enregistrer ma réponse
        </Button>
      </div>
    </article>
  );
}
