import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../../shared/components/ui/Button';
import { assigneeLabel, assigneeMatches } from '../lib/texts';
import type { Assignee } from '../types';

interface AssignPickerProps {
  /** « Attribuer à… » (demande libre) ou « Réattribuer à… » (demande prise). */
  label:      string;
  /** Les personnes à qui attribuer (`GET /reports/assignees`), chargées par la page ; null : en cours. */
  assignees:  Assignee[] | null;
  /** La personne actuelle, retirée de la liste. */
  currentId?: string | null;
  busy?:      boolean;
  size?:      'sm' | 'md';
  variant?:   'secondary' | 'ghost';
  /** Pour un nom accessible propre à la ligne : « Attribuer à… : <titre> ». */
  context?:   string;
  onOpen?:    () => void;
  onPick:     (assignee: Assignee) => void;
}

/**
 * KD-60 : « Attribuer à… » ; la liste des membres qui peuvent modifier un article, triée par nom,
 * filtrée par les premières lettres tapées. Échap ou un clic ailleurs la ferme.
 */
export function AssignPicker({ label, assignees, currentId, busy, size = 'sm', variant = 'secondary', context, onOpen, onPick }: AssignPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  const shown = (assignees ?? []).filter(a => a.id !== currentId && assigneeMatches(a, query));
  return (
    <div className="assign-picker" ref={box} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } }}>
      <Button
        variant={variant} size={size} loading={busy} aria-expanded={open} aria-haspopup="listbox"
        aria-label={context ? `${label} : ${context}` : label}
        onClick={() => { setOpen(o => !o); setQuery(''); onOpen?.(); }}
      >
        {label}
      </Button>
      {open && (
        <div className="assign-picker__panel">
          <input
            ref={input} type="search" className="field-input assign-picker__search" placeholder="Premières lettres du nom"
            aria-label="Filtrer les membres" aria-controls={listId} value={query} onChange={e => setQuery(e.target.value)}
          />
          {assignees === null && <p className="assign-picker__status">Chargement…</p>}
          {assignees !== null && shown.length === 0 && <p className="assign-picker__status">Aucun membre ne correspond.</p>}
          {shown.length > 0 && (
            <ul id={listId} role="listbox" aria-label="Membres qui peuvent modifier un article" className="assign-picker__list">
              {shown.map(a => (
                <li key={a.id} role="option" aria-selected={false}>
                  <button type="button" className="assign-picker__option" onClick={() => { setOpen(false); onPick(a); }}>{assigneeLabel(a)}</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
