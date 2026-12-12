import { useCallback, useEffect, useRef, useState } from 'react';
import { PageHeader } from '../../../shared/components/layout/PageHeader';
import { Alert } from '../../../shared/components/ui/Alert';
import { Button } from '../../../shared/components/ui/Button';
import { EmptyState } from '../../../shared/components/ui/EmptyState';
import { FilterTabs } from '../../../shared/components/ui/FilterTabs';
import { Pager } from '../../../shared/components/ui/Pager';
import { Skeleton } from '../../../shared/components/ui/Skeleton';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { useToast } from '../../../shared/lib/useToast';
import { reportsApi } from '../api/reportsApi';
import { STATUS_LABEL } from '../lib/texts';
import type { Report, ReportsMeta, ReportStatus } from '../types';
import { CloseReportDialog } from './CloseReportDialog';
import { ReportCard } from './ReportCard';
import '../reports.css';

type Filter = 'all' | ReportStatus;

/** KD-48 : les signalements de l'organisation, pour les administrateurs et les responsables. */
export function ReportsPage({ onOpenArticle }: { onOpenArticle: (id: string) => void }) {
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const [reports, setReports] = useState<Report[] | null>(null);
  const [meta, setMeta] = useState<ReportsMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [taking, setTaking] = useState<string | null>(null);
  const [closing, setClosing] = useState<{ report: Report; action: 'resolve' | 'dismiss' } | null>(null);
  // Une réponse arrivée après un changement de filtre ou de page est ignorée.
  const turn = useRef(0);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    setError(null);
    try {
      const res = await reportsApi.list(filter === 'all' ? null : filter, page);
      if (mine !== turn.current) return;
      // La dernière ligne d'une page vient d'être traitée : la page d'avant.
      if (res.data.length === 0 && page > 1) { setPage(page - 1); return; }
      setReports(res.data);
      setMeta(res.meta);
    } catch (err) {
      if (mine === turn.current) setError(getErrorMessage(err));
    }
  }, [filter, page]);

  useEffect(() => { void load(); }, [load]);

  const take = async (report: Report) => {
    setTaking(report.id);
    try {
      await reportsApi.take(report.id);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
    await load();
    setTaking(null);
  };

  const closed = (count: number) => {
    const done = closing?.action === 'dismiss' ? 'clôturé' : 'traité';
    toast.success(count > 1 ? `${count} signalements ${done}s.` : `Signalement ${done}.`);
    setClosing(null);
    void load();
  };

  const counts = meta?.counts;
  const all = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : undefined;

  return (
    <div className="reports-page">
      <PageHeader title="Signalements" subtitle="Les problèmes relevés dans vos articles et les questions restées sans réponse." />

      <FilterTabs<Filter>
        ariaLabel="Filtrer par statut" value={filter}
        onChange={id => { setFilter(id); setPage(1); setReports(null); }}
        options={[
          { id: 'all', label: 'Tous', count: all },
          ...(Object.keys(STATUS_LABEL) as ReportStatus[]).map(id => ({ id, label: STATUS_LABEL[id], count: counts?.[id] })),
        ]}
      />

      {error && (
        <Alert tone="danger" className="reports-page__error">
          <p>{error}</p>
          <Button variant="secondary" size="sm" onClick={() => { void load(); }}>Réessayer</Button>
        </Alert>
      )}
      {!error && reports === null && (
        <div aria-busy="true" aria-label="Chargement des signalements">
          {[0, 1, 2].map(i => <Skeleton key={i} className="reports-page__skeleton" />)}
        </div>
      )}
      {reports?.length === 0 && (
        filter === 'all'
          ? <EmptyState title="Aucun signalement" description="Vos conseillers signalent un problème depuis un article, dans KnowDesk ou dans l'extension." />
          : <EmptyState title="Aucun signalement avec ce statut" description="Choisissez un autre statut." />
      )}
      {reports && reports.length > 0 && (
        <ul className="reports-page__list" aria-label="Signalements">
          {reports.map(r => (
            <ReportCard
              key={r.id} report={r} taking={taking === r.id} onOpenArticle={onOpenArticle}
              onTake={() => { void take(r); }}
              onResolve={() => setClosing({ report: r, action: 'resolve' })}
              onDismiss={() => setClosing({ report: r, action: 'dismiss' })}
            />
          ))}
        </ul>
      )}
      {meta && <Pager page={page} totalPages={Math.ceil(meta.total / meta.perPage)} onChange={setPage} />}

      {closing && <CloseReportDialog report={closing.report} action={closing.action} onClose={() => setClosing(null)} onDone={closed} />}
    </div>
  );
}
