import React, { useId } from 'react';
import { OTHER_ANSWER_HELP, OTHER_ANSWER_LABEL } from '../../lib/questions';

interface OtherAnswerProps {
  question: string;
  example:  string | null;
  open:     boolean;
  onOpen:   () => void;
  text:     string;
  onText:   (text: string) => void;
  disabled?: boolean;
  /** Sous le champ : « Enregistrer la réponse » sur la carte ; rien sur « Changer la réponse ». */
  children?: React.ReactNode;
}

/**
 * Le troisième choix (US 3.2) : « Autre réponse, ou réponses différentes selon les cas ». Il ouvre
 * la question générée, l'aide imposée et un exemple construit à partir des valeurs ; la question n'a
 * une réponse qu'une fois le champ rempli.
 */
export function OtherAnswer({ question, example, open, onOpen, text, onText, disabled = false, children }: OtherAnswerProps) {
  const id = useId();
  const help = `${id}-aide`;
  return (
    <div className="obp-qs-other">
      <button
        type="button" className={`obp-qs-other__choose${open ? ' is-open' : ''}`}
        aria-expanded={open} onClick={onOpen} disabled={disabled}
      >
        {OTHER_ANSWER_LABEL}
      </button>
      {open && (
        <div className="obp-qs-other__panel">
          <label htmlFor={id} className="obp-qs-other__label">{question}</label>
          <p id={help} className="obp-qs-other__help">{OTHER_ANSWER_HELP}</p>
          <textarea
            id={id} className="obp-qs-other__field" rows={3} value={text} disabled={disabled}
            aria-describedby={help}
            placeholder={example ? `Exemple : « ${example} »` : undefined}
            onChange={e => onText(e.target.value)}
          />
          {children}
        </div>
      )}
    </div>
  );
}
