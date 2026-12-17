import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useFaqs }        from '../hooks/useFaqs';
import '../faqs.css';
import { Button }         from '../../../shared/components/ui/Button';
import { EmptyState }     from '../../../shared/components/ui/EmptyState';
import { ConfirmDialog }  from '../../../shared/components/ui/ConfirmDialog';
import { Pager }          from '../../../shared/components/ui/Pager';
import { BulkActionBar }  from '../../../shared/components/ui/BulkActionBar';
import { ActionMenu }     from '../../../shared/components/ui/ActionMenu';
import { FilterTabs }     from '../../../shared/components/ui/FilterTabs';
import { TagsFilter }     from '../../../shared/components/ui/TagsFilter';
import { CategoryFilter, aggregateCountsWithDescendants } from '../../../shared/components/ui/CategoryFilter';
import { DataTable, type SortDir } from '../../../shared/components/ui/DataTable';
import { PageHeader }     from '../../../shared/components/layout/PageHeader';
import { PageToolbar, PageToolbarSearch } from '../../../shared/components/layout/PageToolbar';
import { formatRelative } from '../../../shared/lib/formatDate';
import { apiClient, ApiError } from '../../../shared/lib/apiClient';
import { usePagedSelection } from '../../../shared/lib/usePagedSelection';
import { useToast }       from '../../../shared/lib/useToast';
import { useAuthStore, selectUserRole } from '../../../store/authStore';
import { hasModule }      from '../../../shared/lib/modules';
import { tagsApi, type OrgTag } from '../../articles/api/tagsApi';
import type { FaqListItem, FaqSortBy, FaqSortDir } from '../types';
import type { Category }  from '../../knowledge/types';
import { ReviewBanner } from '../../knowledge/components/ReviewBanner';
import { ArticleMarks, ArticleStatusBadge, StateMarkText } from '../../articles/components/ReviewMarks';
import { NothingLeft, PublicationNotice } from '../../articles/components/PublicationNotice';
import { usePublish, useSendToReview } from '../../articles/hooks/usePublish';
import { PublishSelectionDialog } from '../../articles/components/BulkPublishDialogs';
import { selectedLabel, selectFilterLabel } from '../../articles/lib/bulkPublish';
import { usePublicationNotice } from '../../articles/lib/publicationNotice';
import { saveSequence } from '../../articles/lib/sequence';
import { ARTICLE_TABS, canReviewArticles, matchesFilter, mayPublish, maySendToReview, tabCounts } from '../../articles/lib/states';
import { mayEditFaq } from '../lib/rights';
import { Lock, Plus, ThumbsDown, ThumbsUp } from 'lucide-react';

interface FaqsPageProps {
  onNewFaq:  () => void;
  onEditFaq: (id: string) => void;
}

/** Les onglets des articles ; une FAQ ne s'archive pas : pas de filtre « Archivés ». */
type FilterTab = typeof ARTICLE_TABS[number]['id'];

/** Map clé colonne DataTable → clé sortBy backend FAQ. */
const COL_TO_SORT: Record<string, FaqSortBy> = {
  category:  'category',
  helpful:   'helpful',
  views:     'views',
  updated_at:'updated',
};
const SORT_TO_COL: Record<FaqSortBy, string> = {
  category:  'category',
  helpful:   'helpful',
  views:     'views',
  updated:   'updated_at',
};

export function FaqsPage({ onNewFaq, onEditFaq }: FaqsPageProps) {
  const role    = useAuthStore(selectUserRole);
  // Cadenas « Interne — non utilisée par le chatbot » : sans le chatbot, il ne dit rien d'utile.
  const chatbotModule = hasModule(useAuthStore(s => s.session?.organization), 'chatbot');
  const canEdit = role === 'admin' || role === 'manager';
  /** Voir les FAQ non publiées ; un conseiller ne reçoit que les publiées, aucun onglet à choisir. */
  const canReview = canReviewArticles(role);
  const toast   = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  // Support du deep-link `/faqs?focus=<id>` (typiquement depuis l'extension
  // Chrome). On scrolle la ligne ciblée + on l'highlighte 2s puis on
  // nettoie l'URL pour ne pas re-déclencher au reload.
  const focusId = new URLSearchParams(location.search).get('focus');
  const [highlightedId, setHighlightedId] = useState<string | null>(focusId);
  const focusedRowRef = useRef<HTMLElement | null>(null);

  const [tab,        setTab]        = useState<FilterTab>(
    // `?relecture=1` : le lien du bandeau de la base initiale.
    () => (canReview && new URLSearchParams(location.search).get('relecture') === '1' ? 'in_review' : 'all'));
  const [search,     setSearch]     = useState('');
  const [activeTags, setActiveTags] = useState<string[]>([]);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [sortBy,     setSortBy]     = useState<FaqSortBy>('updated');
  const [sortDir,    setSortDir]    = useState<FaqSortDir>('desc');
  const [confirmDelete, setConfirmDelete] = useState<FaqListItem | null>(null);
  const [orgTags,    setOrgTags]    = useState<OrgTag[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  // Bulk selection (admin/manager only)
  const [publishingIds,   setPublishingIds]   = useState<string[] | null>(null);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkDeleting,    setBulkDeleting]    = useState(false);

  // Pas de filtre d'état envoyé au back : on charge tout (page après page, cf useFaqs), et les
  // onglets filtrent et comptent ici. Leurs nombres ne changent qu'avec la catégorie.
  const filterPayload = useMemo(() => ({
    q:                    search.trim() || undefined,
    tags:                 activeTags.length > 0 ? activeTags : undefined,
    categoryId:           categoryId ?? undefined,
    includeSubcategories: !!categoryId, // élargit aux descendants quand cat sélectionnée
    sortBy,
    sortDir,
  }), [search, activeTags, categoryId, sortBy, sortDir]);

  const { items: rawItems, scope, loading, setFilters, refresh: refreshList, remove, bulkRemove } = useFaqs(filterPayload);
  /** Le bandeau d'avancement se relit quand elle change (KD-76). */
  const [bannerVersion, setBannerVersion] = useState(0);
  const refresh = useCallback(() => { refreshList(); setBannerVersion(v => v + 1); }, [refreshList]);

  useEffect(() => { setFilters(filterPayload); }, [filterPayload, setFilters]);

  // Tags de l'org + catégories — 1× au mount
  useEffect(() => {
    tagsApi.list().then(setOrgTags).catch(() => setOrgTags([]));
    apiClient.get<Category[]>('/categories').then(setCategories).catch(() => setCategories([]));
  }, []);

  // Quand on a un focusId + items chargés : scroll + retire le highlight
  // après 2.5s + clean l'URL pour ne pas re-déclencher au reload.
  useEffect(() => {
    if (!focusId || !focusedRowRef.current) return;
    focusedRowRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const t = setTimeout(() => {
      setHighlightedId(null);
      navigate('/faqs', { replace: true });
    }, 2500);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, focusedRowRef.current]);

  // Filtre statut côté frontend (pour préserver les compteurs cohérents)
  const items = useMemo(() => rawItems.filter(f => matchesFilter(f, tab)), [rawItems, tab]);
  const counts = useMemo(() => tabCounts(scope), [scope]);

  // Pages et sélection (KD-77) : vidée quand l'onglet ou un filtre change, pas au tri. La FAQ d'un
  // lien `?focus=` est montrée sur sa page.
  const [startId] = useState(focusId);
  const paged = usePagedSelection({ items, scopeKey: JSON.stringify([tab, categoryId, search.trim(), activeTags]), startId });
  const { selectedIds } = paged;

  // ── Publier sans modifier : les gestes des articles (KD-73, lot 2) ──
  // La suite de « Publier et passer au suivant » : l'ordre et les filtres de la liste.
  const open = (faq: FaqListItem) => { saveSequence(items, 'faq'); onEditFaq(faq.id); };
  const { publish, alertDialog } = usePublish({ kind: 'faq', onPublished: refresh, onStale: refresh });
  const { send } = useSendToReview('faq');
  const undoneAt = usePublicationNotice(n => n.undone?.at ?? null);
  const firstUndone = useRef(undoneAt);
  useEffect(() => { if (undoneAt !== firstUndone.current) refresh(); }, [undoneAt, refresh]);

  // Counts catégorie agrégés (cat + descendants), basés sur rawItems
  const categoryCounts = useMemo(
    () => aggregateCountsWithDescendants(categories, rawItems),
    [categories, rawItems],
  );

  // Counts par tag — calculés sur rawItems (sauf filtres tags eux-mêmes
  // pour cohérence avec le pattern Articles : counts scopés au statut tab
  // courant pour que le user voie « combien de FAQs taggées X dans cet
  // onglet »). Tri par count desc gestionné par TagsFilter.
  const tagCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const f of items) {
      if (!Array.isArray(f.tags)) continue;
      for (const t of f.tags) counts[t] = (counts[t] ?? 0) + 1;
    }
    return counts;
  }, [items]);

  // Tags disponibles avec counts locaux. On garde tous les tags de l'org
  // (incluant ceux à 0 dans cette vue) pour permettre à l'admin de
  // sélectionner un tag même s'il n'a aucun item actuellement filtré.
  const tagOptions = useMemo(() => orgTags
    .map(t => ({
      id:          t.name,
      displayName: t.display_name,
      count:       tagCounts[t.name] ?? 0,
    }))
    .filter(t => t.count > 0 || activeTags.includes(t.id)),
    [orgTags, tagCounts, activeTags],
  );

  const handleSortChange = (key: string, dir: SortDir) => {
    const next = COL_TO_SORT[key];
    if (!next) return;
    setSortBy(next);
    setSortDir(dir);
  };

  const renderRowActions = (faq: FaqListItem) => canReview ? (
    <ActionMenu
      items={[
        { label: 'Modifier',  onClick: () => open(faq), hidden: !mayEditFaq(role, faq) },
        { label: 'Publier',   onClick: () => { void publish({ id: faq.id, title: faq.question, status: faq.status }); }, hidden: !mayPublish(role, faq) },
        { label: 'Envoyer en relecture', onClick: () => { void send(faq.id).then(sent => { if (sent) refresh(); }); }, hidden: !maySendToReview(role, faq) },
        { type: 'separator', hidden: !canEdit },
        { label: 'Supprimer', onClick: () => setConfirmDelete(faq), variant: 'danger', hidden: !canEdit },
      ]}
    />
  ) : null;

  const hasActiveFilters = !!search || activeTags.length > 0 || !!categoryId || tab !== 'all';
  const emptyState = (
    <EmptyState
      title={hasActiveFilters ? 'Aucune FAQ ne correspond' : 'Aucune FAQ pour l\'instant'}
      description={
        hasActiveFilters
          ? 'Affinez votre recherche ou retirez les filtres.'
          : 'Créez votre première FAQ à partir des questions fréquentes de votre équipe.'
      }
      ctaLabel={canEdit && !hasActiveFilters ? 'Nouvelle FAQ' : undefined}
      onCta={canEdit && !hasActiveFilters ? onNewFaq : undefined}
    />
  );

  const handleBulkDelete = async () => {
    setBulkDeleting(true);
    try {
      await bulkRemove([...selectedIds]);
      setBannerVersion(v => v + 1);
      paged.clear();
      setBulkConfirmOpen(false);
    } finally {
      setBulkDeleting(false);
    }
  };

  return (
    <>
      {alertDialog}
      {confirmDelete && (
        <ConfirmDialog
          title="Supprimer cette FAQ ?"
          description={`« ${confirmDelete.question} » sera supprimée. Cette action est définitive.`}
          confirmLabel="Supprimer la FAQ"
          variant="danger"
          onConfirm={async () => {
            const ok = await remove(confirmDelete.id);
            if (ok) { setConfirmDelete(null); setBannerVersion(v => v + 1); }
          }}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
      <BulkActionBar
        count={selectedIds.size}
        label={n => selectedLabel('faq', n)}
        onDelete={() => setBulkConfirmOpen(true)}
        onPublish={() => setPublishingIds([...selectedIds])}
        onClear={paged.clear}
        loading={bulkDeleting}
      />
      {publishingIds && (
        <PublishSelectionDialog
          kind="faq" ids={publishingIds} onClose={() => setPublishingIds(null)}
          onDone={() => { paged.clear(); refresh(); }}
        />
      )}
      {bulkConfirmOpen && (
        <ConfirmDialog
          title={`Supprimer ${selectedIds.size} FAQ ?`}
          description={hasModule(useAuthStore.getState().session?.organization, 'learning')
            ? 'Les FAQ sélectionnées seront supprimées, sauf celles utilisées dans des parcours. Cette action est définitive.'
            : 'Les FAQ sélectionnées seront supprimées. Cette action est définitive.'}
          confirmLabel={selectedIds.size > 1 ? 'Supprimer les FAQ' : 'Supprimer la FAQ'}
          variant="danger"
          loading={bulkDeleting}
          onConfirm={handleBulkDelete}
          onCancel={() => setBulkConfirmOpen(false)}
        />
      )}

      <div className="faqs-page">
        <PageHeader
          title="FAQ"
          subtitle="Questions fréquentes et leurs réponses prêtes à copier."
          actions={canEdit && (
            <Button variant="primary" size="md" onClick={onNewFaq}>
              <Plus size={20} />Nouvelle FAQ
            </Button>
          )}
        />

        <PublicationNotice />
        <NothingLeft kind="faq" />
        <ReviewBanner
          page="faq" version={bannerVersion}
          // Le nombre du bouton est celui de l'onglet sans autre filtre : on les retire.
          onShow={() => { setTab('in_review'); setCategoryId(null); setSearch(''); setActiveTags([]); }}
          onPublished={refresh}
        />

        <PageToolbar
          left={canReview && (
            <FilterTabs<FilterTab>
              options={ARTICLE_TABS.map(t => ({ ...t, count: counts[t.id] }))}
              value={tab}
              onChange={setTab}
              ariaLabel="Filtrer par état"
            />
          )}
          right={(
            <PageToolbarSearch
              id="faq-search"
              value={search}
              onChange={setSearch}
              placeholder="Filtrer la page…"
              ariaLabel="Filtrer les FAQ"
            />
          )}
          extra={(
            <div className="faqs-page__filters-extra">
              <CategoryFilter
                categories={categories}
                value={categoryId}
                onChange={setCategoryId}
                counts={categoryCounts}
                totalCount={rawItems.length}
              />
              <TagsFilter
                available={tagOptions}
                active={activeTags}
                onChange={setActiveTags}
              />
            </div>
          )}
        />

        {paged.canSelectAll && (
          <p className="bulk-publish__select-filter">
            <button type="button" onClick={paged.selectAll}>{selectFilterLabel('faq')}</button> ({items.length})
          </p>
        )}

        <DataTable<FaqListItem>
          columns={[
            { key: 'question',   label: 'Question',
              render: faq => (
                <div className="faqs-cell-question">
                  <div className="faqs-cell-question__text">
                    {chatbotModule && faq.visibility === 'internal' && (
                      <span className="visibility-icon" title="Interne — non utilisée par le chatbot de votre site"><Lock size={16} role="img" aria-label="FAQ interne" /></span>
                    )}
                    {faq.question}
                  </div>
                  {faq.tags.length > 0 && (
                    <div className="faqs-cell-question__tags">
                      {faq.tags.slice(0, 4).map(t => (
                        <span key={t} className="chip chip--readonly chip--xs">{t}</span>
                      ))}
                      {faq.tags.length > 4 && <span className="faqs-cell-question__tags-more">+{faq.tags.length - 4}</span>}
                    </div>
                  )}
                </div>
              ),
            },
            { key: 'category',   label: 'Catégorie', sortable: true,
              render: faq => faq.category_name ?? <span className="faqs-cell-muted">—</span> },
            { key: 'status',     label: 'État',
              render: faq => (
                <div className="faqs-cell-status">
                  <ArticleStatusBadge status={faq.status} />
                  <StateMarkText mark={faq.stateMark} />
                  <ArticleMarks status={faq.status} missing={faq.missing ?? []} toCompleteCount={faq.toCompleteCount ?? 0} unverified={faq.unverified} />
                </div>
              ),
            },
            { key: 'helpful',    label: 'Score helpful', align: 'right', sortable: true, width: '120px',
              render: faq => {
                const totalVotes = faq.helpful_yes + faq.helpful_no;
                return (
                  <span className={`faqs-cell-helpful ${totalVotes < 2 ? 'faqs-cell-muted' : ''}`}>
                    <span className="faqs-cell-helpful__yes icon-label">{faq.helpful_yes} <ThumbsUp size={14} role="img" aria-label="votes « a aidé »" /></span>
                    <span className="faqs-cell-helpful__sep">·</span>
                    <span className="faqs-cell-helpful__no icon-label">{faq.helpful_no} <ThumbsDown size={14} role="img" aria-label="votes « n'a pas aidé »" /></span>
                  </span>
                );
              },
            },
            { key: 'views',      label: 'Vues 30 j', align: 'right', sortable: true, width: '90px',
              render: faq => (faq.views_30d ?? 0) > 0
                ? (faq.views_30d ?? 0)
                : <span className="faqs-cell-muted">0</span> },
            { key: 'updated_at', label: 'Mis à jour', sortable: true, width: '120px',
              render: faq => formatRelative(faq.updated_at) },
          ]}
          data={paged.rows}
          rowKey={faq => faq.id}
          loading={loading}
          sortBy={SORT_TO_COL[sortBy]}
          sortDir={sortDir}
          onSortChange={handleSortChange}
          // Un relecteur lit une FAQ publiée dans l'éditeur, sans pouvoir la modifier.
          onRowClick={canReview ? open : undefined}
          rowActions={renderRowActions}
          emptyState={emptyState}
          selectable={canEdit}
          selectedIds={selectedIds}
          onSelectionChange={paged.setSelected}
          keepOtherPages
          mobile={{ primary: 'question', hidden: ['views'] }}
          rowClassName={faq => faq.id === highlightedId ? 'faqs-row--focused' : undefined}
          rowRef={(faq, el) => {
            if (faq.id === focusId) focusedRowRef.current = el;
          }}
        />
        {!loading && <Pager page={paged.page} totalPages={paged.totalPages} onChange={paged.setPage} />}
      </div>
    </>
  );
}
