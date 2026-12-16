import { useCallback, useEffect, useState } from 'react';
import { apiClient, ApiError } from '../../../shared/lib/apiClient';
import { bulkDeleteInChunks }   from '../../../shared/lib/bulkDelete';
import { useToast }     from '../../../shared/lib/useToast';
import { faqsApi }      from '../api/faqsApi';
import type { FaqListItem, FaqListFilters } from '../types';

/**
 * La liste, et `scope` : les FAQ de la même catégorie sans la recherche ni les tags. Les nombres des
 * onglets se comptent là, comme pour les articles ; seule la catégorie les change.
 */
async function loadFaqs(f: FaqListFilters): Promise<{ items: FaqListItem[]; scope: FaqListItem[] }> {
  const narrowed = !!f.q || !!f.tags?.length;
  const [items, scope] = await Promise.all([
    faqsApi.listAll(f),
    narrowed ? faqsApi.listAll({ categoryId: f.categoryId, includeSubcategories: f.includeSubcategories }) : null,
  ]);
  return { items, scope: scope ?? items };
}

export function useFaqs(initialFilters: FaqListFilters = {}) {
  const [items,   setItems]   = useState<FaqListItem[]>([]);
  const [scope,   setScope]   = useState<FaqListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<FaqListFilters>(initialFilters);
  const toast = useToast();

  const reload = useCallback(async (next?: FaqListFilters) => {
    const f = next ?? filters;
    setLoading(true);
    try {
      const data = await loadFaqs(f);
      setItems(data.items); setScope(data.scope);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Impossible de charger les FAQ. Rechargez la page.');
    } finally {
      setLoading(false);
    }
  }, [filters, toast]);

  useEffect(() => {
    let alive = true;
    loadFaqs(filters)
      .then(data => { if (alive) { setItems(data.items); setScope(data.scope); } })
      .catch(err => {
        if (alive) toast.error(err instanceof ApiError ? err.message : 'Impossible de charger les FAQ. Rechargez la page.');
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [filters, toast]);

  /** Relit la liste après un changement d'état, sans écran de chargement ; en cas d'échec, elle reste. */
  const refresh = useCallback(() => {
    loadFaqs(filters).then(data => { setItems(data.items); setScope(data.scope); }).catch(() => {});
  }, [filters]);

  const remove = useCallback(async (id: string): Promise<boolean> => {
    try {
      await faqsApi.delete(id);
      setItems(prev => prev.filter(f => f.id !== id));
      setScope(prev => prev.filter(f => f.id !== id));
      toast.success('FAQ supprimée.');
      return true;
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Suppression impossible. Réessayez dans un instant.');
      return false;
    }
  }, [toast]);

  // Bulk delete : partitionne deleted/blocked côté backend, on retire les
  // supprimés du state local et on toast un récap. Chunké en lots de 100
  // pour gérer les gros nettoyages sans saturer le backend.
  const bulkRemove = useCallback(async (ids: string[]): Promise<{ deleted: number; blocked: number }> => {
    try {
      const res = await bulkDeleteInChunks('/faqs/bulk-delete', ids);
      const deletedSet = new Set(res.deleted);
      setItems(prev => prev.filter(f => !deletedSet.has(f.id)));
      setScope(prev => prev.filter(f => !deletedSet.has(f.id)));
      if (res.deleted.length > 0 && res.blocked.length === 0) {
        toast.success(`${res.deleted.length} FAQ supprimée${res.deleted.length > 1 ? 's' : ''}.`);
      } else if (res.deleted.length > 0 && res.blocked.length > 0) {
        toast.success(`${res.deleted.length} FAQ supprimée${res.deleted.length > 1 ? 's' : ''}. ${res.blocked.length} FAQ utilisée${res.blocked.length > 1 ? 's' : ''} dans des parcours ${res.blocked.length > 1 ? 'sont conservées : retirez-les' : 'est conservée : retirez-la'} d'abord de ces parcours.`);
      } else {
        toast.error(`Aucune FAQ supprimée : ${res.blocked.length > 1 ? 'elles sont utilisées' : 'elle est utilisée'} dans des parcours. Retirez-${res.blocked.length > 1 ? 'les' : 'la'} d'abord de ces parcours.`);
      }
      // Refetch : la liste affichée doit refléter ce que le back a vraiment
      // supprimé (les FAQs bloquées par Learning restent).
      if (res.deleted.length > 0) {
        try { await reload(); } catch { /* déjà toasté côté reload */ }
      }
      return { deleted: res.deleted.length, blocked: res.blocked.length };
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Suppression en masse impossible. Réessayez dans un instant.');
      return { deleted: 0, blocked: 0 };
    }
  }, [toast, reload]);

  return { items, scope, loading, filters, setFilters, reload, refresh, remove, bulkRemove };
}
