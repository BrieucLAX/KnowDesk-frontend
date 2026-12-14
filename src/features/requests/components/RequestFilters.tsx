import { Select } from '../../../shared/components/ui/Select';
import { hasFilters, NO_CATEGORY, ORIGIN_FILTERS, shortCategory, TYPE_FILTERS, TYPE_LABEL } from '../lib/texts';
import type { QueueFilters, RequestOrigin, RequestType } from '../types';

interface RequestFiltersProps {
  value:      QueueFilters;
  /** Catégories de l'organisation, dans l'ordre de l'arbre ; null tant qu'elles se chargent. */
  categories: Array<{ id: string; name: string; depth: number }> | null;
  onChange:   (next: QueueFilters) => void;
}

/**
 * KD-64 : trois listes déroulantes sur une ligne, sous les onglets : origine, type, catégorie. Le nom
 * d'une catégorie est coupé à 25 caractères, nom complet au survol, comme dans l'extension.
 */
export function RequestFilters({ value, categories, onChange }: RequestFiltersProps) {
  const set = (patch: QueueFilters) => {
    const next = { ...value, ...patch };
    for (const key of Object.keys(next) as Array<keyof QueueFilters>) if (!next[key]) delete next[key];
    onChange(next);
  };
  const chosen = categories?.find(c => c.id === value.category);
  return (
    <div className="request-filters" role="group" aria-label="Filtrer les demandes">
      <span className="request-filters__label" aria-hidden="true">Filtrer</span>
      <Select aria-label="Origine" value={value.origin ?? ''} onChange={e => set({ origin: (e.target.value || undefined) as RequestOrigin | undefined })}>
        <option value="">Toutes les origines</option>
        {ORIGIN_FILTERS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
      </Select>
      <Select aria-label="Type" value={value.type ?? ''} onChange={e => set({ type: (e.target.value || undefined) as RequestType | undefined })}>
        <option value="">Tous les types</option>
        {TYPE_FILTERS.map(t => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
      </Select>
      <Select
        aria-label="Catégorie" value={value.category ?? ''} title={chosen && chosen.name !== shortCategory(chosen.name) ? chosen.name : undefined}
        onChange={e => set({ category: e.target.value || undefined })}
      >
        <option value="">Toutes les catégories</option>
        <option value={NO_CATEGORY}>Sans catégorie</option>
        {(categories ?? []).map(c => (
          <option key={c.id} value={c.id} title={c.name}>{`${'— '.repeat(c.depth)}${shortCategory(c.name)}`}</option>
        ))}
      </Select>
      {hasFilters(value) && (
        <button type="button" className="request-filters__clear" onClick={() => onChange({})}>Effacer les filtres</button>
      )}
    </div>
  );
}
