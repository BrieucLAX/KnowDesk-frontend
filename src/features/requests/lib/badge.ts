import { create } from 'zustand';
import { requestsApi } from '../api/requestsApi';

interface BadgeState {
  /** null : pas encore lu, ou lecture impossible (pas de pastille). */
  count: number | null;
  /** Relit le nombre (au chargement d'une page, après une prise ou une remise dans la file). */
  load:  () => Promise<void>;
}

let turn = 0;

/**
 * Pastille de « Demandes » (KD-57) : non attribuées pour administrateur et responsable, mes demandes
 * prises en charge pour les autres (le back choisit). Pas de temps réel : relue au chargement d'une
 * page. Un échec ne s'affiche pas.
 */
export const useRequestsBadge = create<BadgeState>(set => ({
  count: null,
  load: async () => {
    const mine = ++turn;
    try {
      const { count } = await requestsApi.badge();
      if (mine === turn) set({ count });
    } catch {
      if (mine === turn) set({ count: null });
    }
  },
}));
