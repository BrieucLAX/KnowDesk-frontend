import { apiClient } from '../../../shared/lib/apiClient';

/**
 * KD-47 « Recherches » : lecture des compteurs du back, rattachés à aucune personne (`GET /search-insights`, `docs/recherches.md`
 * du back). Rien n'est calculé ici : seuil, périodes, listes et totaux viennent du back.
 */

export const PERIODS = [7, 30, 90] as const;
export type Period = typeof PERIODS[number];

export const SOURCES = ['all', 'web', 'extension', 'ia'] as const;
export type Source = typeof SOURCES[number];

export const SOURCE_LABEL: Record<Source, string> = {
  all:       'App web et extension',
  web:       'App web',
  extension: 'Extension',
  ia:        'Réponse IA',
};

export interface QueryStat {
  query:    string;
  searches: number;
  noResult: number;
  noOpen:   number;
  /** Dernier jour où la recherche a été faite (`AAAA-MM-JJ`). */
  lastDay:  string;
}

export interface SearchReport {
  period:         { from: string; to: string; days: number };
  source:         Source;
  minOccurrences: number;
  totals:         { searches: number; noResult: number; noOpen: number };
  top:            QueryStat[];
  noResult:       QueryStat[];
  noOpen:         QueryStat[];
}

export const searchInsightsApi = {
  report: (days: Period, source: Source) => apiClient.get<SearchReport>(`/search-insights?days=${days}&source=${source}`),
};

/** Aucune recherche à montrer : rien de compté, ou rien qui atteigne le seuil. */
export function isEmptyReport(r: SearchReport): boolean {
  return r.top.length === 0 && r.noResult.length === 0 && r.noOpen.length === 0;
}

export const EMPTY_TITLE = 'Pas encore assez de recherches sur la période';

export function emptyText(r: SearchReport): string {
  return `Une recherche n'apparaît ici qu'à partir de ${r.minOccurrences} occurrences sur la période. `
    + 'Les recherches sont comptées depuis la mise en service de cet écran : revenez dans quelques jours, ou choisissez une période plus longue.';
}

const DAY = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** « le 12 déc. » pour un jour `AAAA-MM-JJ`. */
export function dayLabel(day: string): string {
  return `le ${DAY.format(new Date(`${day}T12:00:00Z`))}`;
}

export const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
