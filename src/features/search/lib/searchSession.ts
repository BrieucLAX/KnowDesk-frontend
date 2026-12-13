/**
 * Recherches terminées (KD-47) : une recherche = un envoi, jamais un par frappe. Même règle que
 * l'extension (`src/core/searchLog.js` de KnowDesk-extension) : changer les deux ensemble.
 *
 * La recherche part à chaque pause de frappe : un mot en cours d'écriture n'est pas une recherche.
 * Une recherche remplacée avant `SETTLED_MS` sans rien d'ouvert n'est pas comptée ; celle qui est à
 * l'écran quand on quitte la page l'est toujours, comme celle où quelque chose a été ouvert.
 *
 * Fin d'une recherche : un résultat ou une source ouverts, la recherche effacée, une autre recherche
 * affichée, la page cachée ou quittée.
 */
export const SETTLED_MS = 1500;

export type AiOutcome = 'answered' | 'unsure';

export interface FinishedSearch {
  query:        string;
  resultsCount: number;
  opened:       boolean;
  ai?:          AiOutcome;
}

interface Current extends FinishedSearch { at: number; leftAt: number | null }

export interface SearchSession {
  /** Des résultats (ou leur absence) viennent de s'afficher pour cette recherche. */
  shown(query: string, resultsCount: number): void;
  /** La recherche change dans le champ : le temps passé à écrire la suite ne compte pas. */
  typing(): void;
  /** La réponse IA de cette recherche est terminée. */
  answered(query: string, outcome: AiOutcome): void;
  /** Un résultat, une FAQ ou une source de la réponse IA a été ouvert : la recherche est finie. */
  opened(): void;
  /** Recherche effacée. */
  cleared(): void;
  /** Page cachée ou quittée. */
  closed(): void;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function createSearchSession({ record, now = Date.now }: {
  record: (search: FinishedSearch, closing: boolean) => void;
  now?: () => number;
}): SearchSession {
  let current: Current | null = null;

  const finish = (closing: boolean) => {
    const entry = current;
    current = null;
    if (!entry) return;
    const onScreen = (entry.leftAt ?? now()) - entry.at;
    const real = entry.opened || (closing && entry.leftAt === null) || onScreen >= SETTLED_MS;
    if (!real || !entry.query.trim()) return;
    record({ query: entry.query.trim(), resultsCount: entry.resultsCount, opened: entry.opened, ...(entry.ai && { ai: entry.ai }) }, closing);
  };

  return {
    shown(query, resultsCount) {
      if (current && same(current.query, query)) { current.resultsCount = resultsCount; current.leftAt = null; return; }
      finish(false);
      if (!query.trim()) return;
      current = { query, resultsCount, opened: false, at: now(), leftAt: null };
    },
    typing() { if (current) current.leftAt ??= now(); },
    answered(query, outcome) { if (current && same(current.query, query)) current.ai = outcome; },
    opened() {
      if (!current) return;
      current.opened = true;
      finish(false);
    },
    cleared() { finish(false); },
    closed() { finish(true); },
  };
}
