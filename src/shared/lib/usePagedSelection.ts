import { useState } from 'react';

/** Lignes affichées par page dans les listes d'articles et de FAQ. */
export const LIST_PAGE_SIZE = 50;

const NONE: ReadonlySet<string> = new Set();

interface Options<T> {
  /** La liste entière, filtrée et triée. */
  items:    ReadonlyArray<T>;
  /** Change avec l'onglet ou un filtre : retour à la première page, sélection vidée. Pas avec le tri. */
  scopeKey: string;
  /** Un élément à montrer à l'ouverture : on commence par sa page. */
  startId?: string | null;
}

/**
 * Une liste affichée page par page et sa sélection (KD-77), gardée d'une page à l'autre. La liste est
 * déjà chargée en entier : les pages ne limitent que l'affichage. Un élément qui a quitté la liste
 * (publié, archivé, supprimé) n'est plus sélectionné.
 */
export function usePagedSelection<T extends { id: string }>({ items, scopeKey, startId }: Options<T>) {
  const [state, setState] = useState<{ key: string; page: number | null; ids: ReadonlySet<string> }>({ key: scopeKey, page: null, ids: NONE });
  // Au changement de filtre, pendant le rendu : revenir ensuite au filtre d'avant ne rend pas la sélection.
  const current = state.key === scopeKey ? state : { key: scopeKey, page: 1, ids: NONE };
  if (current !== state) setState(current);

  const totalPages = Math.max(1, Math.ceil(items.length / LIST_PAGE_SIZE));
  const startAt = startId && current.page === null ? items.findIndex(i => i.id === startId) : -1;
  const page = Math.min(current.page ?? (startAt > 0 ? Math.floor(startAt / LIST_PAGE_SIZE) + 1 : 1), totalPages);
  const rows = items.slice((page - 1) * LIST_PAGE_SIZE, page * LIST_PAGE_SIZE);
  const selectedIds = current.ids.size === 0 ? new Set<string>() : new Set(items.filter(i => current.ids.has(i.id)).map(i => i.id));
  const pageSelected = rows.length > 0 && rows.every(r => selectedIds.has(r.id));

  return {
    rows, page, totalPages, selectedIds,
    setPage:     (p: number) => setState({ ...current, page: p }),
    setSelected: (ids: ReadonlySet<string>) => setState({ ...current, page, ids }),
    clear:       () => setState({ ...current, page, ids: NONE }),
    selectAll:   () => setState({ ...current, page, ids: new Set(items.map(i => i.id)) }),
    /** La page entière est cochée et le filtre en a d'autres : proposer de tout sélectionner. */
    canSelectAll: pageSelected && selectedIds.size < items.length,
  };
}
