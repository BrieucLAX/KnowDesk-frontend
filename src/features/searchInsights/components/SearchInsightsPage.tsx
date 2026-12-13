import { useEffect, useState } from 'react';
import { CircleHelp } from 'lucide-react';
import { PageHeader }      from '../../../shared/components/layout/PageHeader';
import { Skeleton }        from '../../../shared/components/ui/Skeleton';
import { Button }          from '../../../shared/components/ui/Button';
import { EmptyState }      from '../../../shared/components/ui/EmptyState';
import { FilterTabs }      from '../../../shared/components/ui/FilterTabs';
import { KnowDeskMention } from '../../../shared/components/ui/Origin';
import { useToast }        from '../../../shared/lib/useToast';
import '../../analytics/analytics.css';
import '../../faqs/faqs.css';
import '../searchInsights.css';
import {
  dayLabel, EMPTY_TITLE, emptyText, isEmptyReport, PERIODS, plural, searchInsightsApi, SOURCE_LABEL, SOURCES,
  type Period, type QueryStat, type SearchReport, type Source,
} from '../lib/searchInsights';

interface SearchInsightsPageProps {
  /** « Créer une FAQ » : présent seulement avec le module FAQ. */
  onCreateFaq?: (question: string) => void;
}

/**
 * KD-47 « Recherches » : ce que l'équipe cherche sans le trouver, lu dans les compteurs du back, rattachés
 * à aucune personne. Administrateurs et responsables (`MANAGER_SCREENS`), module
 * `search_insights`. Le reste de l'écran Analyse reste masqué.
 */
export function SearchInsightsPage({ onCreateFaq }: SearchInsightsPageProps) {
  const toast = useToast();
  const [days, setDays]     = useState<Period>(30);
  const [source, setSource] = useState<Source>('all');
  const [report, setReport] = useState<SearchReport | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setReport(null); setFailed(false);
    searchInsightsApi.report(days, source)
      .then(r => { if (alive) setReport(r); })
      .catch(err => {
        if (!alive) return;
        setFailed(true);
        toast.error(err instanceof Error ? err.message : 'Les recherches n\'ont pas pu être chargées. Rechargez la page.');
      });
    return () => { alive = false; };
  }, [days, source, toast]);

  const ia = source === 'ia';

  return (
    <div className="analytics-page search-insights">
      <PageHeader
        title="Recherches"
        subtitle="Ce que votre équipe cherche sans le trouver : des articles et des FAQ à écrire ou à rendre plus faciles à trouver."
      />

      <div className="search-insights__filters">
        <FilterTabs<`${Period}`>
          ariaLabel="Période"
          options={PERIODS.map(p => ({ id: `${p}` as `${Period}`, label: `${p} jours` }))}
          value={`${days}` as `${Period}`}
          onChange={v => setDays(Number(v) as Period)}
        />
        <FilterTabs<Source>
          ariaLabel="Source"
          options={SOURCES.map(s => ({ id: s, label: SOURCE_LABEL[s] }))}
          value={source}
          onChange={setSource}
        />
      </div>

      <p className="search-insights__note">
        Recherches comptées sans être rattachées à une personne ni à un compte, gardées 90 jours. Une recherche
        n'apparaît qu'à partir de 2 occurrences sur la période.
        {ia && ' « Réponse IA » : les questions posées à la réponse IA, depuis l\'app web et l\'extension.'}
      </p>

      {!report && !failed && (
        <div className="analytics-grid">{[1, 2, 3].map(i => <Skeleton key={i} className="sk-card" />)}</div>
      )}
      {failed && <p className="field-error" role="alert">Les recherches n'ont pas pu être chargées. Rechargez la page.</p>}

      {report && isEmptyReport(report) && <EmptyState title={EMPTY_TITLE} description={emptyText(report)} />}

      {report && !isEmptyReport(report) && (
        <>
          <p className="search-insights__totals">
            {plural(report.totals.searches, 'recherche', 'recherches')} sur {plural(report.period.days, 'jour', 'jours')}
            {' · '}{ia ? `${report.totals.noResult} sans réponse sûre` : `${report.totals.noResult} sans résultat`}
            {!ia && ` · ${report.totals.noOpen} sans article ouvert`}
          </p>

          {onCreateFaq && (
            <FaqsToCreate items={report.noResult.slice(0, 10)} days={report.period.days} ia={ia} onCreate={onCreateFaq} />
          )}

          <div className="analytics-grid">
            <QueryCard
              title={ia ? 'Questions sans réponse de l\'IA' : 'Recherches sans résultat'}
              description={ia
                ? 'L\'IA n\'a pas trouvé de réponse sûre dans votre base : autant de sujets à rédiger.'
                : `Aucun résultat sur ${report.period.days} jours : autant de sujets à rédiger.`}
              items={report.noResult} count={s => s.noResult}
              empty={ia ? 'Aucune question sans réponse sur la période.' : 'Aucune recherche sans résultat sur la période.'}
            />
            {!ia && (
              <QueryCard
                title="Recherches sans article ouvert"
                description="Des résultats, mais rien d'ouvert : le titre ou les mots de l'article ne correspondent peut-être pas à ce que l'on cherche."
                items={report.noOpen} count={s => s.noOpen}
                empty="Aucune recherche sans article ouvert sur la période."
              />
            )}
            <QueryCard
              title={ia ? 'Questions les plus fréquentes' : 'Recherches les plus fréquentes'}
              description={`Sur les ${report.period.days} derniers jours.`}
              items={report.top} count={s => s.searches}
              empty="Aucune recherche répétée sur la période."
            />
          </div>
        </>
      )}
    </div>
  );
}

function QueryCard({ title, description, items, count, empty }: {
  title: string; description: string; items: QueryStat[]; count: (s: QueryStat) => number; empty: string;
}) {
  return (
    <section className="analytics-card" aria-label={title}>
      <header className="analytics-card__header">
        <h2 className="analytics-card__title">
          {title}
          {items.length > 0 && <span className="analytics-card__badge">{items.length}</span>}
        </h2>
        <p className="analytics-card__desc">{description}</p>
      </header>
      <div className="analytics-card__body">
        {items.length === 0 ? <p className="analytics-card__empty">{empty}</p> : (
          <ul className="analytics-list">
            {items.map(s => (
              <li key={s.query} className="analytics-list__item analytics-list__item--row">
                <span className="analytics-list__title">{s.query}</span>
                <span className="analytics-list__counter">{count(s)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Le bandeau « FAQ à créer » de l'écran Analyse, sur les recherches sans résultat de la période. */
function FaqsToCreate({ items, days, ia, onCreate }: { items: QueryStat[]; days: number; ia: boolean; onCreate: (q: string) => void }) {
  if (items.length === 0) return null;
  return (
    <section className="faqs-to-create" aria-labelledby="faqs-to-create-title">
      <header className="faqs-to-create__header">
        <h2 id="faqs-to-create-title" className="faqs-to-create__title icon-label">
          <CircleHelp size={20} />FAQ à créer
        </h2>
        <KnowDeskMention>{ia ? 'Trouvé par KnowDesk dans les questions sans réponse de l\'IA' : 'Trouvé par KnowDesk dans les recherches sans résultat'}</KnowDeskMention>
        <p className="faqs-to-create__desc">
          Votre équipe a cherché ces termes sans résultat dans les {days} derniers jours. Créez une FAQ pour combler le manque.
        </p>
      </header>
      <ul className="faqs-to-create__list" role="list">
        {items.map(item => (
          <li key={item.query} className="faqs-to-create__item">
            <div className="faqs-to-create__main">
              <span className="faqs-to-create__query">« {item.query} »</span>
              <span className="faqs-to-create__meta">
                {plural(item.noResult, ia ? 'question sans réponse' : 'recherche sans résultat', ia ? 'questions sans réponse' : 'recherches sans résultat')}
                {' · dernière '}{dayLabel(item.lastDay)}
              </span>
            </div>
            <Button variant="primary" size="sm" onClick={() => onCreate(item.query)}>Créer une FAQ</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
