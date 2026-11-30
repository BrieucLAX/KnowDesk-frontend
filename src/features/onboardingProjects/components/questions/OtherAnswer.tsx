import React, { useId } from 'react';
import { OTHER_ANSWER_HELP, OTHER_ANSWER_LABEL } from '../../lib/questions';

interface OtherAnswerProps {
  question: string;
  example:  string | null;
  open:     boolean;
  /** Choisir le troisième choix : il s'ouvre et reste ouvert ; seul le choix d'une valeur le referme. */
  onChoose: () => void;
  text:     string;
  onText:   (text: string) => void;
  disabled?: boolean;
  /** Sous le champ : « Enregistrer la réponse » sur la carte ; rien sur « Changer la réponse ». */
  children?: React.ReactNode;
}

/**
 * Le troisième choix (US 3.2) : « Autre réponse, ou réponses différentes selon les cas ». Il ouvre
 * la question générée, l'aide imposée et un exemple construit à partir des valeurs ; la question n'a
 * une réponse qu'une fois le champ rempli. C'est un choix comme les valeurs (maquette Carte, `pickO`),
 * pas un interrupteur : cliquer de nouveau dessus ne le replie pas (retours du test du 29/11).
 */
export function OtherAnswer({ question, example, open, onChoose, text, onText, disabled = false, children }: OtherAnswerProps) {
  const id = useId();
  const help = `${id}-aide`;
  return (
    <div className="obp-qs-other">
      <button
        type="button" className={`obp-qs-other__choose${open ? ' is-open' : ''}`}
        aria-pressed={open} onClick={onChoose} disabled={disabled}
      >
        <span className="obp-qs-other__dot" aria-hidden="true" />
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
