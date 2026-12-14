import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../../shared/components/layout/PageHeader';
import { Alert } from '../../../shared/components/ui/Alert';
import { Button } from '../../../shared/components/ui/Button';
import { EmptyState } from '../../../shared/components/ui/EmptyState';
import { FilterTabs } from '../../../shared/components/ui/FilterTabs';
import { Pager } from '../../../shared/components/ui/Pager';
import { Skeleton } from '../../../shared/components/ui/Skeleton';
import { ApiError } from '../../../shared/lib/apiClient';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { useToast } from '../../../shared/lib/useToast';
import { useAuthStore, selectUserRole } from '../../../store/authStore';
import { requestsApi } from '../api/requestsApi';
import { useRequestsBadge } from '../lib/badge';
import { defaultTab, PAGE_TITLE, queueSearch, slugOf, tabOfSlug, TABS } from '../lib/texts';
import type { QueueMeta, QueueTab, RequestItem } from '../types';
import { RequestRow } from './RequestRow';
import '../requests.css';

const EMPTY: Record<QueueTab, { title: string; description: string }> = {
  non_attribuees: { title: 'Aucune demande non attribuée', description: 'Toutes les demandes ont une personne qui s\'en occupe.' },
  mes_demandes:   { title: 'Aucune demande pour vous', description: 'Prenez une demande dans « Non attribuées » avec « Je m\'en occupe ».' },
  toutes:         { title: 'Aucune demande', description: 'Les conseillers signalent un problème depuis un article, dans KnowDesk ou dans l\'extension.' },
};

/** KD-57 : la file des demandes, en trois onglets. L'onglet et la page sont dans l'adresse. */
export function RequestsPage({ onOpen }: { onOpen: (id: string, search: string) => void }) {
  const toast = useToast();
  const role = useAuthStore(selectUserRole);
  const meId = useAuthStore(s => s.session?.user.id);
  const reloadBadge = useRequestsBadge(s => s.load);
  const [params, setParams] = useSearchParams();
  const tab = tabOfSlug(params.get('onglet')) ?? defaultTab(role);
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [items, setItems] = useState<RequestItem[] | null>(null);
  const [meta, setMeta] = useState<QueueMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [taking, setTaking] = useState<string | null>(null);
  // Une réponse arrivée après un changement d'onglet ou de page est ignorée.
  const turn = useRef(0);

  const go = useCallback((nextTab: QueueTab, nextPage: number) => {
    setParams({ onglet: slugOf(nextTab), ...(nextPage > 1 && { page: String(nextPage) }) });
  }, [setParams]);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    setError(null);
    try {
      const res = await requestsApi.queue(tab, page);
      if (mine !== turn.current) return;
      if (res.data.length === 0 && page > 1) { go(tab, page - 1); return; }
      setItems(res.data);
      setMeta(res.meta);
    } catch (err) {
      if (mine === turn.current) setError(getErrorMessage(err));
    }
  }, [tab, page, go]);

  useEffect(() => { setItems(null); void load(); }, [load]);

  const replace = (id: string, patch: Partial<RequestItem>) => setItems(list => list && list.map(r => (r.id === id ? { ...r, ...patch } : r)));

  /** « Je m'en occupe » : la ligne change tout de suite ; prise entre-temps : le nom, et la ligne à jour. */
  const take = async (item: RequestItem) => {
    setTaking(item.id);
    try {
      const updated = await requestsApi.take(item.id);
      replace(item.id, updated);
      setMeta(m => m && {
        ...m, counts: { ...m.counts, non_attribuees: Math.max(0, m.counts.non_attribuees - 1), mes_demandes: m.counts.mes_demandes + 1 },
      });
    } catch (err) {
      toast.error(getErrorMessage(err));
      if (err instanceof ApiError && (err.code === 'REPORT_ALREADY_TAKEN' || err.code === 'REPORT_ALREADY_CLOSED')) {
        try {
          const now = await requestsApi.detail(item.id);
          replace(item.id, { status: now.status, assignee: now.assignee, closedAt: now.closedAt });
          // Elle a quitté « Non attribuées » ; « Mes demandes » ne change pas (elle n'est pas à moi).
          if (now.status !== 'non_attribuee') {
            setMeta(m => m && { ...m, counts: { ...m.counts, non_attribuees: Math.max(0, m.counts.non_attribuees - 1) } });
          }
        } catch { /* la ligne reste ; la page suivante la relira */ }
      }
    } finally {
      setTaking(null);
      void reloadBadge();
    }
  };

  const counts = meta?.counts;
  return (
    <div className="requests-page">
      <PageHeader title={PAGE_TITLE} subtitle="Les signalements des conseillers et les mises à jour à faire dans vos articles." />

      <FilterTabs<QueueTab>
        ariaLabel="Onglets des demandes" value={tab}
        onChange={id => go(id, 1)}
        options={TABS.map(t => ({ id: t.id, label: t.label, count: counts?.[t.id] }))}
      />

      {error && (
        <Alert tone="danger" className="requests-page__error">
          <p>{error}</p>
          <Button variant="secondary" size="sm" onClick={() => { void load(); }}>Réessayer</Button>
        </Alert>
      )}
      {!error && items === null && (
        <div aria-busy="true" aria-label="Chargement des demandes">
          {[0, 1, 2].map(i => <Skeleton key={i} className="requests-page__skeleton" />)}
        </div>
      )}
      {items?.length === 0 && <EmptyState title={EMPTY[tab].title} description={EMPTY[tab].description} />}
      {items && items.length > 0 && (
        <ul className="requests-page__list" aria-label="Demandes">
          {items.map(r => (
            <RequestRow
              key={r.id} item={r} meId={meId} showStatus={tab === 'toutes'} taking={taking === r.id}
              href={`/demandes/${r.id}${queueSearch(tab, page)}`}
              onOpen={() => onOpen(r.id, queueSearch(tab, page))}
              onTake={() => { void take(r); }}
            />
          ))}
        </ul>
      )}
      {meta && <Pager page={page} totalPages={Math.ceil(meta.total / meta.perPage)} onChange={p => go(tab, p)} />}
    </div>
  );
}
