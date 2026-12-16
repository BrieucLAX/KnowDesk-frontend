import { apiClient, ApiError } from '../../../shared/lib/apiClient';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { KIND, type ContentKind } from '../lib/contentKinds';

/** Ce qui partirait (KD-73, lot 4). `stamp` : le contenu tel qu'il est montré ; modifié ensuite, le back le refuse. */
export interface BulkItem { id: string; title: string; status: 'in_review' | 'validated'; isPublic: boolean; toComplete: boolean; stamp: string }
export type IgnoredReason = 'published' | 'draft' | 'correction' | 'empty' | 'archived' | 'missing';
export interface BulkPreview { items: BulkItem[]; ignored: Record<IgnoredReason, number>; drafts: number }

/** Un contenu resté hors ligne, et pourquoi. */
export interface BulkFailure { id: string; title: string; message: string }
export interface BulkOutcome { published: number; failed: BulkFailure[] }

/** Par lots, pour qu'aucune requête ne dure trop longtemps (le back en admet 100). */
const BATCH = 50;

const path = (kind: ContentKind) => `${KIND[kind].path}/bulk-publish`;

export const bulkPublishApi = {
  previewSelection: (kind: ContentKind, ids: readonly string[]) => apiClient.post<BulkPreview>(`${path(kind)}/preview`, { ids }),
  previewRemaining: (kind: ContentKind) => apiClient.post<BulkPreview>(`${path(kind)}/preview`, { remaining: true }),

  /**
   * Publie ce que la personne a confirmé, un lot après l'autre. Ne lève jamais : un lot refusé ou perdu
   * arrête la suite, et tout ce qui n'est pas confirmé par le back est rendu dans `failed`.
   */
  publish: async (kind: ContentKind, items: readonly BulkItem[]): Promise<BulkOutcome> => {
    const titles = new Map(items.map(i => [i.id, i.title]));
    const outcome: BulkOutcome = { published: 0, failed: [] };
    const fail = (rest: readonly BulkItem[], message: string) => outcome.failed.push(...rest.map(i => ({ id: i.id, title: i.title, message })));
    for (let i = 0; i < items.length; i += BATCH) {
      const batch = items.slice(i, i + BATCH);
      try {
        const res = await apiClient.post<{ published: string[]; failed: Array<{ id: string; message: string }> }>(
          path(kind), { items: batch.map(({ id, status, stamp }) => ({ id, status, stamp })) });
        outcome.published += res.published.length;
        outcome.failed.push(...res.failed.map(f => ({ id: f.id, title: titles.get(f.id) ?? '', message: f.message })));
      } catch (err) {
        // Sans réponse du back, ce lot a pu partir en partie : on ne dit pas qu'il n'est pas publié.
        fail(batch, err instanceof ApiError ? getErrorMessage(err) : 'La connexion a été interrompue : vérifiez son état dans la liste.');
        fail(items.slice(i + BATCH), 'La publication s\'est arrêtée avant ce contenu.');
        break;
      }
    }
    return outcome;
  },
};
