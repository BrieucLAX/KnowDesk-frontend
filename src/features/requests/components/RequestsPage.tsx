import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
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
import { knowledgeApi } from '../../knowledge/api/knowledgeApi';
import { requestsApi } from '../api/requestsApi';
import { useRequestsBadge } from '../lib/badge';
import {
  canAssignRequests, defaultTab, flattenCategories, hasFilters, NO_CATEGORY, NO_MATCH, PAGE_TITLE, queueSearch, readFilters, saveFilters,
  slugOf, tabOfSlug, TABS,
} from '../lib/texts';
import type { Assignee, QueueFilters, QueueMeta, QueueTab, RequestItem } from '../types';
import { NewRequestDialog } from './NewRequestDialog';
import { RequestFilters } from './RequestFilters';
import { RequestRow } from './RequestRow';
import '../requests.css';

const EMPTY: Record<QueueTab, { title: string; description: string }> = {
  non_attribuees: { title: 'Aucune demande non attribuée', description: 'Toutes les demandes ont une personne qui s\'en occupe.' },
  mes_demandes:   { title: 'Aucune demande pour vous', description: 'Prenez une demande dans « Non attribuées » avec « Je m\'en occupe ».' },
  toutes:         { title: 'Aucune demande', description: 'Les conseillers signalent un problème depuis un article, dans KnowDesk ou dans l\'extension.' },
};

/** Une ligne prise ou attribuée dans « Non attribuées » reste ce temps-là, puis sort (KD-56, lot 2, A5). */
export const LEAVE_MS = 3000;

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
  const [busy, setBusy] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const [received, setReceived] = useState(0);
  // KD-60 : la liste « Attribuer à… », chargée une fois, à la première ouverture.
  const canAssign = canAssignRequests(role);
  const [assignees, setAssignees] = useState<Assignee[] | undefined>(undefined);
  // KD-64 : filtres de la session du navigateur, gardés d'un onglet à l'autre et au retour du détail.
  const [filters, setFilters] = useState<QueueFilters>(readFilters);
  const [categories, setCategories] = useState<Array<{ id: string; name: string; depth: number }> | null>(null);
  // KD-62 : « Nouvelle demande ».
  const [creating, setCreating] = useState(false);
  const timers = useRef<number[]>([]);
  useEffect(() => () => { timers.current.forEach(t => window.clearTimeout(t)); }, []);
  // Une réponse arrivée après un changement d'onglet ou de page est ignorée.
  const turn = useRef(0);

  const go = useCallback((nextTab: QueueTab, nextPage: number) => {
    setParams({ onglet: slugOf(nextTab), ...(nextPage > 1 && { page: String(nextPage) }) });
  }, [setParams]);

  useEffect(() => {
    knowledgeApi.getCategories().then(tree => {
      const flat = flattenCategories(tree);
      setCategories(flat);
      // Une catégorie gardée de la session qui n'existe plus : filtre retiré.
      setFilters(f => {
        if (!f.category || f.category === NO_CATEGORY || flat.some(c => c.id === f.category)) return f;
        const { category: _gone, ...rest } = f;
        saveFilters(rest);
        return rest;
      });
    }, () => setCategories([]));
  }, []);

  const changeFilters = (next: QueueFilters) => {
    saveFilters(next);
    setFilters(next);
    if (page > 1) go(tab, 1);
  };

  const load = useCallback(async () => {
    const mine = ++turn.current;
    setError(null);
    try {
      const res = await requestsApi.queue(tab, page, filters);
      if (mine !== turn.current) return;
      if (res.data.length === 0 && page > 1) { go(tab, page - 1); return; }
      setItems(res.data);
      setMeta(res.meta);
      setLeaving(new Set());
      // KD-60 : « Mes demandes » ouvert, ses nouveautés sont vues.
      if (tab === 'mes_demandes' && res.meta.received > 0) {
        setReceived(0);
        void requestsApi.markReceivedSeen().catch(() => { /* la pastille reviendra au prochain chargement */ });
      } else {
        setReceived(tab === 'mes_demandes' ? 0 : res.meta.received ?? 0);
      }
    } catch (err) {
      if (mine === turn.current) setError(getErrorMessage(err));
    }
  }, [tab, page, go, filters]);

  useEffect(() => { setItems(null); void load(); }, [load]);

  const replace = (id: string, patch: Partial<RequestItem>) => setItems(list => list && list.map(r => (r.id === id ? { ...r, ...patch } : r)));

  /** Une demande quitte « Non attribuées » : la ligne dit ce qui s'est passé, puis sort (≈ 3 s) ; les nombres changent tout de suite. */
  const leave = (id: string, mine: boolean) => {
    setMeta(m => m && {
      ...m, total: tab === 'non_attribuees' ? Math.max(0, m.total - 1) : m.total,
      counts: { ...m.counts, non_attribuees: Math.max(0, m.counts.non_attribuees - 1), mes_demandes: m.counts.mes_demandes + (mine ? 1 : 0) },
    });
    if (tab !== 'non_attribuees') return;
    setLeaving(set => new Set(set).add(id));
    timers.current.push(window.setTimeout(() => {
      setItems(list => list && list.filter(r => r.id !== id));
      setLeaving(set => { const next = new Set(set); next.delete(id); return next; });
    }, LEAVE_MS));
  };

  /** Prise ou attribution refusée parce que la demande a changé : la ligne relue (prise entre-temps : le nom). */
  const refused = async (item: RequestItem, err: unknown) => {
    toast.error(getErrorMessage(err));
    if (err instanceof ApiError && (err.code === 'REPORT_ALREADY_TAKEN' || err.code === 'REPORT_ALREADY_CLOSED')) {
      try {
        const now = await requestsApi.detail(item.id);
        replace(item.id, { status: now.status, assignee: now.assignee, closedAt: now.closedAt });
        if (now.status !== 'non_attribuee' && item.status === 'non_attribuee') leave(item.id, false);
      } catch { /* la ligne reste ; la page suivante la relira */ }
    }
  };

  /** « Je m'en occupe » : la ligne change tout de suite (« Prise en charge par vous »). */
  const take = async (item: RequestItem) => {
    setBusy(item.id);
    try {
      replace(item.id, await requestsApi.take(item.id));
      leave(item.id, true);
    } catch (err) {
      await refused(item, err);
    } finally {
      setBusy(null);
      void reloadBadge();
    }
  };

  /** KD-60 : « Attribuer à… » une demande libre. */
  const assign = async (item: RequestItem, to: Assignee) => {
    setBusy(item.id);
    try {
      replace(item.id, await requestsApi.assign(item.id, to.id));
      toast.success(`Demande attribuée à ${to.name}.`);
      leave(item.id, to.id === meId);
      setAssignees(list => list?.map(a => (a.id === to.id ? { ...a, open: a.open + 1 } : a)));
    } catch (err) {
      await refused(item, err);
    } finally {
      setBusy(null);
      void reloadBadge();
    }
  };

  const loadAssignees = () => {
    if (assignees !== undefined || !canAssign) return;
    requestsApi.assignees().then(setAssignees, err => { toast.error(getErrorMessage(err)); setAssignees([]); });
  };

  const counts = meta?.counts;
  return (
    <div className="requests-page">
      <PageHeader
        title={PAGE_TITLE} subtitle="Les signalements des conseillers et les mises à jour à faire dans vos articles."
        actions={<Button variant="primary" onClick={() => setCreating(true)}><Plus size={18} aria-hidden="true" />Nouvelle demande</Button>}
      />

      <FilterTabs<QueueTab>
        ariaLabel="Onglets des demandes" value={tab}
        onChange={id => go(id, 1)}
        options={TABS.map(t => ({
          id: t.id, label: t.label, count: counts?.[t.id],
          ...(t.id === 'mes_demandes' && { badge: received, badgeLabel: `${received} ${received > 1 ? 'demandes reçues' : 'demande reçue'}` }),
        }))}
      />

      <RequestFilters value={filters} categories={categories} onChange={changeFilters} />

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
      {items?.length === 0 && (hasFilters(filters) ? (
        <div className="requests-page__nomatch" role="status">
          <p>{NO_MATCH}</p>
          <button type="button" className="request-filters__clear" onClick={() => changeFilters({})}>Effacer les filtres</button>
        </div>
      ) : <EmptyState title={EMPTY[tab].title} description={EMPTY[tab].description} />)}
      {items && items.length > 0 && (
        <table className="requests-table" aria-label="Demandes">
          <thead>
            <tr>
              <th scope="col">Demande</th>
              <th scope="col">Origine</th>
              <th scope="col">Reçue</th>
              <th scope="col">Prise en charge</th>
            </tr>
          </thead>
          <tbody>
            {items.map(r => (
              <RequestRow
                key={r.id} item={r} meId={meId} showStatus={tab === 'toutes'} busy={busy === r.id} leaving={leaving.has(r.id)}
                href={`/demandes/${r.id}${queueSearch(tab, page)}`}
                assignees={canAssign ? assignees : null} onLoadAssignees={loadAssignees}
                onOpen={() => onOpen(r.id, queueSearch(tab, page))}
                onTake={() => { void take(r); }}
                onAssign={a => { void assign(r, a); }}
              />
            ))}
          </tbody>
        </table>
      )}
      {meta && <Pager page={page} totalPages={Math.ceil(meta.total / meta.perPage)} onChange={p => go(tab, p)} />}

      {creating && (
        <NewRequestDialog
          meId={meId} onClose={() => setCreating(false)}
          onCreated={item => {
            setCreating(false);
            toast.success(item.assignee ? `Demande créée et attribuée à ${item.assignee.id === meId ? 'vous' : item.assignee.name}.` : 'Demande créée.');
            void load();
            void reloadBadge();
          }}
        />
      )}
    </div>
  );
}
