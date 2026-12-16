import { useCallback, useEffect, useState } from 'react';
import { ApiError }     from '../../../shared/lib/apiClient';
import { useToast }     from '../../../shared/lib/useToast';
import { KIND }         from '../../articles/lib/contentKinds';
import { faqsApi }      from '../api/faqsApi';
import type { FaqDetail, FaqInput } from '../types';

/** Une FAQ dans l'éditeur : lue, créée, enregistrée. Les messages de réussite sont ceux de l'écran. */
export function useFaq(faqId?: string) {
  const [faq,     setFaq]     = useState<FaqDetail | null>(null);
  const [loading, setLoading] = useState(!!faqId);
  const [saving,  setSaving]  = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (!faqId) {
      setFaq(null);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    // noTrack=1 : pas d'incrément views quand l'admin ouvre l'éditeur
    faqsApi.get(faqId, { noTrack: true })
      .then(data => { if (alive) setFaq(data); })
      .catch(err => {
        if (alive) toast.error(err instanceof ApiError ? err.message : 'Impossible de charger la FAQ. Rechargez la page.');
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [faqId, toast]);

  const create = useCallback(async (data: FaqInput): Promise<FaqDetail | null> => {
    setSaving(true);
    try {
      const created = await faqsApi.create(data);
      setFaq(created);
      return created;
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Création de la FAQ impossible. Réessayez dans un instant.');
      return null;
    } finally {
      setSaving(false);
    }
  }, [toast]);

  const update = useCallback(async (id: string, data: Partial<FaqInput>): Promise<FaqDetail | null> => {
    setSaving(true);
    try {
      const updated = await faqsApi.update(id, data);
      setFaq(updated);
      return updated;
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Mise à jour de la FAQ impossible. Réessayez dans un instant.';
      // Publiée par quelqu'un d'autre pendant qu'on écrit : rien n'est parti en ligne, et on le dit.
      toast.error(err instanceof ApiError && err.code === KIND.faq.alreadyPublished ? `${message} Vos modifications ne sont pas enregistrées.` : message);
      return null;
    } finally {
      setSaving(false);
    }
  }, [toast]);

  /** Relit la FAQ (publiée ou supprimée par quelqu'un d'autre). */
  const reload = useCallback(async (id: string): Promise<void> => {
    try { setFaq(await faqsApi.get(id, { noTrack: true })); } catch { /* le message du refus est déjà affiché */ }
  }, []);

  const setTags = useCallback(async (id: string, tags: string[]): Promise<boolean> => {
    try {
      const result = await faqsApi.setTags(id, tags);
      setFaq(prev => prev ? { ...prev, tags: result.tags } : prev);
      return true;
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Enregistrement des tags impossible. Réessayez dans un instant.');
      return false;
    }
  }, [toast]);

  return { faq, loading, saving, create, update, setTags, reload };
}
