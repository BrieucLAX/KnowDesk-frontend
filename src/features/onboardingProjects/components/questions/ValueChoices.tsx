import React, { useId, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { KnowDeskBadge } from '../../../../shared/components/ui/Origin';
import { valueSource, type QuestionQuote, type QuestionValue } from '../../lib/questions';

/** « Voir l'extrait » : la phrase source, le document et la page, dépliés sur place (règle transverse 5). */
export function ExtractToggle({ quotes }: { quotes: QuestionQuote[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (quotes.length === 0) return null;
  return (
    <div className="obp-qs-extract">
      <button
        type="button" className="obp-qs-extract__toggle" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen(o => !o)}
      >
        <ChevronRight size={14} aria-hidden="true" className={open ? 'is-open' : undefined} />
        Voir l'extrait
      </button>
      {open && (
        <div id={id} className="obp-qs-extract__body">
          {quotes.map((q, i) => (
            <figure key={i} className="obp-qs-extract__quote">
              <blockquote>« {q.excerpt} »</blockquote>
              <figcaption>{q.location ? `${q.documentName} · ${q.location}` : q.documentName}</figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}

interface ValueChoicesProps {
  values:     QuestionValue[];
  selected:   string | null;
  onSelect:   (valueId: string) => void;
  disabled?:  boolean;
  /** « Changer la réponse » : l'encadré de la valeur que KnowDesk a retenue. */
  knowdeskId?: string | null;
}

/**
 * Les valeurs en désaccord sont les réponses (US 3.2) : des encadrés cliquables de même hauteur,
 * chacun avec la valeur, son document et sa date ; un clic sélectionne (contour pétrole, pastille
 * cochée). « Voir l'extrait » est hors de la zone de sélection : il ne choisit rien.
 */
export function ValueChoices({ values, selected, onSelect, disabled = false, knowdeskId = null }: ValueChoicesProps) {
  return (
    <div className={`obp-qs-values${values.length === 1 ? ' obp-qs-values--one' : ''}`}>
      {values.map(v => {
        const isSelected = selected === v.id;
        return (
          <div key={v.id} className={`obp-qs-value${isSelected ? ' is-selected' : ''}`}>
            <button
              type="button" className="obp-qs-value__choose" aria-pressed={isSelected}
              disabled={disabled} onClick={() => onSelect(v.id)}
            >
              <span className="obp-qs-value__dot" aria-hidden="true" />
              <span className="obp-qs-value__text">
                <span className="obp-qs-value__label">{v.label}</span>
                <span className="obp-qs-value__source">{valueSource(v)}</span>
                {knowdeskId === v.id && <KnowDeskBadge className="obp-qs-value__knowdesk">Choix de KnowDesk</KnowDeskBadge>}
              </span>
            </button>
            <ExtractToggle quotes={v.quotes} />
          </div>
        );
      })}
    </div>
  );
}
