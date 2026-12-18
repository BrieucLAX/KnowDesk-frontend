import { PrefillActivity } from './AiActivity';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown, ArrowUp, Building2, CalendarClock, FileStack, Package, Pencil, Plus, Trash2, Users,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '../../../shared/components/ui/Button';
import { Input } from '../../../shared/components/ui/Input';
import { Select } from '../../../shared/components/ui/Select';
import { Skeleton } from '../../../shared/components/ui/Skeleton';
import { Alert } from '../../../shared/components/ui/Alert';
import { IconTile, type IconTileVariant } from '../../../shared/components/ui/IconTile';
import { Badge } from '../../../shared/components/ui/StatusBadge';
import { ByYouBadge, KnowDeskMention } from '../../../shared/components/ui/Origin';
import { useToast } from '../../../shared/lib/useToast';
import { usePolling } from '../../../shared/lib/usePolling';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { ApiError } from '../../../shared/lib/apiClient';
import { cn } from '../../../shared/lib/cn';
import { onboardingApi } from '../api/onboardingApi';
import {
  audiencesSummary, CONTEXT_SECTIONS, documentsCountLabel, isPrefilling, offerParts, offersSummary, OFFERS_HELP,
  PREFILL_POLL_MS, progressLabel, RANKING_HELP_BOTTOM, RANKING_HELP_EMAIL, RANKING_HELP_TOP, RANKING_HELP_UNDATED, RULE_LABEL,
  sectionMention, sourceLabel,
  type ContextAudience, type ContextOffer, type ContextSectionKey, type ContextSectionStatus, type ContextSheet,
  type ContextSource, type DocumentRule,
} from '../lib/context';
import { AnalysisLaunch } from './AnalysisLaunch';
import { ConfirmDialog } from '../../../shared/components/ui/ConfirmDialog';
import { rulesConfirmText } from '../lib/questions';
import { TextArea } from './TextArea';
import type { OnboardingProject } from '../types';

const ICONS: Record<ContextSectionKey, LucideIcon> = {
  entreprise: Building2, offres: Package, publics: Users, documents: FileStack, changements: CalendarClock,
};

interface ContextTabProps {
  project:    OnboardingProject;
  /** « Finir plus tard » : retour à « Mes projets ». */
  onLater:    () => void;
  /** L'analyse est lancée : la page relit le projet et ouvre l'étape 3. */
  onAnalysisLaunched: () => void;
  /** La fiche a changé : la page relit le statut du projet. */
  onChanged?: () => void;
  /** Lot 3 (US 3.4) : « Modifier quand même » déjà confirmé à l'étape 3 ; rien à redemander. */
  rulesConfirmed?: boolean;
  onRulesConfirmed?: () => void;
  /** « Annuler » de la confirmation : l'utilisateur reste à l'étape 3, ses réponses gardées. */
  onBackToQuestions?: () => void;
}

/** Les statuts où l'étape 3 a pu commencer : revenir à l'étape 2 peut alors effacer des réponses. */
const AFTER_ANALYSIS: ReadonlyArray<string> = ['questions', 'plan', 'redaction_en_cours', 'relecture', 'publie'];

const sectionId = (key: ContextSectionKey) => `obp-context-${key}`;

/** La rubrique à traiter : la première encore à valider, dans l'ordre de la fiche. */
function currentSection(sheet: ContextSheet): ContextSectionKey | null {
  return CONTEXT_SECTIONS.find(s => sheet.sections[s.key].status === 'a_valider')?.key ?? null;
}

/**
 * Étape 2 « Contexte métier » (lot 2b, US 2.1 et 2.2, maquette Main.dc.html) : la fiche de cadrage
 * pré-remplie par KnowDesk, en cinq rubriques à vérifier et valider une par une. La fiche est un
 * brouillon que le back enregistre à chaque écriture (« Finir plus tard » ne perd rien) ; pendant
 * son pré-remplissage, l'écran attend et relit la fiche toutes les 3 s.
 */
export function ContextTab({
  project, onLater, onAnalysisLaunched, onChanged, rulesConfirmed = false, onRulesConfirmed, onBackToQuestions,
}: ContextTabProps) {
  const toast = useToast();
  const [sheet, setSheet] = useState<ContextSheet | null>(null);
  /** US 3.4 : les réponses déjà données, à confirmer avant de modifier les règles ; null : rien à demander. */
  const [answersToConfirm, setAnswersToConfirm] = useState<number | null>(null);
  const afterAnalysis = AFTER_ANALYSIS.includes(project.status ?? '');
  useEffect(() => {
    if (rulesConfirmed || !afterAnalysis) return;
    let alive = true;
    onboardingApi.answersCount(project.id)
      .then(({ answers }) => { if (alive && answers > 0) setAnswersToConfirm(answers); })
      .catch(() => { /* sans le compte, la confirmation du lancement le dira encore */ });
    return () => { alive = false; };
  }, [project.id, rulesConfirmed, afterAnalysis]);
  const [failed, setFailed] = useState<string | null>(null);
  /** Rubriques validées rouvertes par « Modifier ». */
  const [open, setOpen] = useState<ReadonlySet<ContextSectionKey>>(new Set());

  const load = useCallback(async () => {
    try {
      setSheet(await onboardingApi.getContext(project.id));
      setFailed(null);
    } catch (err) {
      setFailed(err instanceof Error ? getErrorMessage(err) : 'Impossible de charger la fiche. Rechargez la page.');
    }
  }, [project.id]);
  useEffect(() => { void load(); }, [load]);
  usePolling(load, PREFILL_POLL_MS, isPrefilling(sheet));

  /** Une écriture : la fiche rendue remplace la nôtre ; un refus s'affiche et la fiche se relit. */
  const write = useCallback(async (run: () => Promise<ContextSheet>): Promise<boolean> => {
    try {
      setSheet(await run());
      onChanged?.();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? getErrorMessage(err) : 'La modification n\'a pas été enregistrée. Réessayez.');
      if (err instanceof ApiError && err.status === 409) void load();
      return false;
    }
  }, [toast, load, onChanged]);

  const goToSection = useCallback((key: ContextSectionKey) => {
    setOpen(prev => new Set(prev).add(key));
    const el = document.getElementById(sectionId(key));
    el?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    el?.focus();
  }, []);

  if (failed && !sheet) return <Alert tone="danger" role="alert">{failed}</Alert>;
  if (!sheet) return <Skeleton className="obp-skeleton-block" />;

  const pid = project.id;
  const current = currentSection(sheet);
  const validate = (key: ContextSectionKey) => write(() => onboardingApi.validateContextSection(pid, key))
    .then(ok => { if (ok) setOpen(prev => { const n = new Set(prev); n.delete(key); return n; }); });
  const reopen = (key: ContextSectionKey) => setOpen(prev => new Set(prev).add(key));
  const close = (key: ContextSectionKey) => setOpen(prev => { const n = new Set(prev); n.delete(key); return n; });

  const launchBar = (
    <AnalysisLaunch
      project={project} sheet={sheet} onBlocked={goToSection} onLater={onLater}
      onRefused={() => void load()} onLaunched={onAnalysisLaunched}
    />
  );

  if (isPrefilling(sheet)) {
    return (
      <>
        <div className="obp-context-waiting" role="status">
          <KnowDeskMention>KnowDesk prépare votre fiche à partir de vos documents</KnowDeskMention>
          <p>Elle s'affiche ici dès qu'elle est prête, en général en moins d'une minute. Vous pouvez quitter cette page : rien ne sera perdu.</p>
          <Skeleton className="obp-skeleton-block" />
        </div>
        {launchBar}
      </>
    );
  }

  const s = sheet.sections;
  const card = (key: ContextSectionKey, body: (compact: boolean) => React.ReactNode, subtitle?: string) => {
    const status = s[key].status;
    const compact = status === 'valide' && !open.has(key);
    return (
      <SectionCard
        key={key} sectionKey={key} status={status} current={current === key} compact={compact}
        mention={sectionMention(key, s[key])} subtitle={subtitle}
        onEdit={() => reopen(key)}
      >
        {body(compact)}
      </SectionCard>
    );
  };
  const validateButton = (key: ContextSectionKey, label = 'Valider cette rubrique') => (
    s[key].status === 'valide'
      ? <Button variant="secondary" size="sm" onClick={() => close(key)}>Terminer</Button>
      : <Button variant={current === key ? 'primary' : 'secondary'} size="sm" onClick={() => void validate(key)}>{label}</Button>
  );

  return (
    <>
      {answersToConfirm !== null && (
        <ConfirmDialog
          title="Modifier vos règles ?"
          description={rulesConfirmText(answersToConfirm)}
          confirmLabel="Modifier quand même"
          cancelLabel="Annuler"
          variant="danger"
          onConfirm={() => { setAnswersToConfirm(null); onRulesConfirmed?.(); }}
          onCancel={() => { setAnswersToConfirm(null); onBackToQuestions?.(); }}
        />
      )}
      {sheet.prefill.status === 'echec' && (
        <Alert tone="info" role="note">
          Nous n'avons pas pu préparer la fiche à partir de vos documents. Complétez-la vous-même, rubrique par rubrique.
        </Alert>
      )}
      {/* KD-68 : le journal du pré-remplissage (panne, réponse inexploitable qui laisse la fiche vide). */}
      <PrefillActivity projectId={project.id} status={sheet.prefill.status} />

      <div className="obp-context-progress">
        <span className="obp-context-progress__segments" aria-hidden="true">
          {CONTEXT_SECTIONS.map(({ key }) => (
            <span key={key} className={cn('obp-context-progress__segment', `obp-context-progress__segment--${segmentOf(s[key].status, current === key)}`)} />
          ))}
        </span>
        <span className="obp-context-progress__label" aria-live="polite">{progressLabel(sheet)}</span>
      </div>

      <div className="obp-context">
        {card('entreprise', compact => (
          <TextSection
            id="entreprise" label="Votre entreprise" content={s.entreprise.content} sources={s.entreprise.sources}
            compact={compact} emptyText="Rien de préparé : présentez votre entreprise en quelques phrases."
            onSave={content => write(() => onboardingApi.updateContextSection(pid, 'entreprise', content))}
            footer={validateButton('entreprise')}
          />
        ), CONTEXT_SECTIONS[0].hint)}

        {card('offres', compact => (
          <OffersSection
            offers={s.offres.items} audiences={s.publics.items} compact={compact}
            onAdd={o => write(() => onboardingApi.addOffer(pid, o))}
            onUpdate={(id, o) => write(() => onboardingApi.updateOffer(pid, id, o))}
            onRemove={id => write(() => onboardingApi.removeOffer(pid, id))}
            footer={validateButton('offres')}
          />
        ), offersSummary(s.offres.items))}

        {card('publics', compact => (
          <AudiencesSection
            audiences={s.publics.items} compact={compact}
            onAdd={name => write(() => onboardingApi.addAudience(pid, name))}
            onUpdate={(id, name) => write(() => onboardingApi.updateAudience(pid, id, name))}
            onRemove={id => write(() => onboardingApi.removeAudience(pid, id))}
            footer={validateButton('publics')}
          />
        ), audiencesSummary(s.publics.items))}

        {card('documents', compact => (
          <RankingSection
            types={s.documents.types} compact={compact} baseKey={project.journey === 'base_documents' ? 'base_faq' : null}
            onMove={(key, direction) => write(() => onboardingApi.moveDocumentType(pid, key, direction))}
            onRule={(key, rule) => write(() => onboardingApi.setDocumentTypeRule(pid, key, rule))}
            footer={validateButton('documents', 'Valider cet ordre')}
          />
        ))}

        {card('changements', compact => (
          <TextSection
            id="changements" label="Changements à venir" content={s.changements.content} sources={s.changements.sources}
            compact={compact} emptyText="Rien de signalé. Ajoutez un changement prévu si vous en connaissez un."
            onSave={content => write(() => onboardingApi.updateContextSection(pid, 'changements', content))}
            footer={validateButton('changements')}
          />
        ), CONTEXT_SECTIONS[4].hint)}
      </div>

      {launchBar}
    </>
  );
}

function segmentOf(status: ContextSectionStatus, current: boolean): 'done' | 'current' | 'todo' {
  if (status === 'valide') return 'done';
  return current ? 'current' : 'todo';
}

// ── Cadre d'une rubrique ──────────────────────────────────────

function SectionCard({ sectionKey, status, current, compact, mention, subtitle, onEdit, children }: {
  sectionKey: ContextSectionKey; status: ContextSectionStatus; current: boolean; compact: boolean;
  mention: string | null; subtitle?: string; onEdit: () => void; children: React.ReactNode;
}) {
  const def = CONTEXT_SECTIONS.find(x => x.key === sectionKey)!;
  const tile: IconTileVariant = status === 'valide' ? 'done' : status === 'facultatif' ? 'optional' : 'current';
  const titleId = `${sectionId(sectionKey)}-title`;
  return (
    <section
      id={sectionId(sectionKey)} tabIndex={-1} aria-labelledby={titleId}
      className={cn('obp-context-section', current && 'obp-context-section--current',
        status === 'facultatif' && 'obp-context-section--optional', compact && 'obp-context-section--compact')}
    >
      <div className="obp-context-section__head">
        <IconTile icon={ICONS[sectionKey]} variant={tile} />
        <div className="obp-context-section__heading">
          {current && <span className="obp-context-section__eyebrow">À valider</span>}
          <h2 id={titleId} className="obp-context-section__title">{def.title}</h2>
          {subtitle && <span className="obp-context-section__subtitle">{subtitle}</span>}
          {mention && <KnowDeskMention>{mention}</KnowDeskMention>}
        </div>
        {status === 'valide' && <Badge tone="success">Validé</Badge>}
        {status === 'facultatif' && <Badge tone="neutral">Facultatif</Badge>}
        {status === 'a_valider' && !current && <Badge tone="neutral">À valider</Badge>}
      </div>
      {children}
      {compact && (
        <button type="button" className="obp-link-button obp-context-section__edit" onClick={onEdit}
          aria-label={`Modifier : ${def.title}`}>
          Modifier
        </button>
      )}
    </section>
  );
}

// ── Extraits sources (règle transverse 5) ─────────────────────

function SourceExtracts({ sources, label = 'Voir l\'extrait' }: { sources: readonly ContextSource[]; label?: string }) {
  const [shown, setShown] = useState(false);
  if (sources.length === 0) return null;
  return (
    <div className="obp-context-extracts">
      <button type="button" className="obp-link-button" aria-expanded={shown} onClick={() => setShown(v => !v)}>
        {shown ? 'Masquer l\'extrait' : sources.length > 1 ? `${label} (${sources.length})` : label}
      </button>
      {shown && (
        <ul className="obp-context-extracts__list" role="list">
          {sources.map((src, i) => (
            <li key={i} className="obp-context-extract">
              <blockquote className="obp-context-extract__quote">« {src.quote} »</blockquote>
              <span className="obp-context-extract__source">{sourceLabel(src)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Rubriques en texte : Votre entreprise, Changements à venir ─

function TextSection({ id, label, content, sources, compact, emptyText, onSave, footer }: {
  id: string; label: string; content: string; sources: readonly ContextSource[]; compact: boolean; emptyText: string;
  onSave: (content: string) => Promise<boolean>; footer: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(content);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (!editing) setDraft(content); }, [content, editing]);

  const save = async () => {
    if (draft.trim() === content.trim()) { setEditing(false); return; }
    setSaving(true);
    if (await onSave(draft.trim())) setEditing(false);
    setSaving(false);
  };

  if (editing) {
    return (
      <div className="obp-context-body">
        <TextArea id={`obp-context-${id}-text`} label={label} value={draft} rows={4} maxLength={4000}
          onChange={e => setDraft(e.target.value)} />
        <div className="obp-context-actions">
          <Button variant="primary" size="sm" loading={saving} onClick={() => void save()}>Enregistrer</Button>
          <Button variant="ghost" size="sm" disabled={saving} onClick={() => { setDraft(content); setEditing(false); }}>Annuler</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="obp-context-body">
      {content.trim()
        ? <p className="obp-context-text">{content}</p>
        : <p className="obp-muted">{emptyText}</p>}
      <SourceExtracts sources={sources} />
      {!compact && (
        <div className="obp-context-actions">
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)} aria-label={`Modifier le texte : ${label}`}>
            <Pencil size={16} aria-hidden="true" />{content.trim() ? 'Modifier le texte' : 'Ajouter un texte'}
          </Button>
          {footer}
        </div>
      )}
    </div>
  );
}

// ── Vos offres ────────────────────────────────────────────────

function OffersSection({ offers, audiences, compact, onAdd, onUpdate, onRemove, footer }: {
  offers: readonly ContextOffer[]; audiences: readonly ContextAudience[]; compact: boolean;
  onAdd: (o: { name: string; range: string | null; audienceIds: string[] }) => Promise<boolean>;
  onUpdate: (id: string, o: { name: string; range: string | null; audienceIds: string[] }) => Promise<boolean>;
  onRemove: (id: string) => Promise<boolean>;
  footer: React.ReactNode;
}) {
  /** L'offre ouverte sous les étiquettes : son id, « new » pour un ajout, null sinon. */
  const [selected, setSelected] = useState<string | null>(null);
  const offer = offers.find(o => o.id === selected) ?? null;
  return (
    <div className="obp-context-body">
      {!compact && <p className="obp-context-help">{OFFERS_HELP}</p>}
      <ul className="obp-context-tags" role="list" aria-label="Vos offres">
        {offers.map(o => {
          const parts = offerParts(o, audiences);
          const byYou = o.origin === 'utilisateur';
          const content = (
            <>
              <strong>{o.name}</strong>
              {parts.map(p => <span key={p}> · {p}</span>)}
              {byYou && <> · <ByYouBadge className="obp-context-tag__by-you" /></>}
            </>
          );
          return (
            <li key={o.id} className={cn('obp-context-tag', byYou && 'obp-context-tag--by-you')}>
              {compact ? content : (
                <button type="button" className="obp-context-tag__button" aria-expanded={selected === o.id}
                  aria-label={`${o.name}${parts.length ? ` · ${parts.join(' · ')}` : ''}${byYou ? ' · Ajouté par vous' : ''}`}
                  onClick={() => setSelected(selected === o.id ? null : o.id)}>
                  {content}
                </button>
              )}
            </li>
          );
        })}
        {!compact && (
          <li>
            <button type="button" className="obp-context-tag obp-context-tag--add" onClick={() => setSelected('new')}>
              <Plus size={14} aria-hidden="true" />Ajouter
            </button>
          </li>
        )}
      </ul>
      {!compact && selected !== null && (selected === 'new' || offer) && (
        <OfferEditor
          key={selected} offer={offer} audiences={audiences}
          onCancel={() => setSelected(null)}
          onSave={async o => { const ok = offer ? await onUpdate(offer.id, o) : await onAdd(o); if (ok) setSelected(null); }}
          onRemove={offer ? async () => { if (await onRemove(offer.id)) setSelected(null); } : undefined}
        />
      )}
      {!compact && <div className="obp-context-actions">{footer}</div>}
    </div>
  );
}

function OfferEditor({ offer, audiences, onSave, onCancel, onRemove }: {
  offer: ContextOffer | null; audiences: readonly ContextAudience[];
  onSave: (o: { name: string; range: string | null; audienceIds: string[] }) => Promise<void>;
  onCancel: () => void; onRemove?: () => Promise<void>;
}) {
  const [name, setName] = useState(offer?.name ?? '');
  const [range, setRange] = useState(offer?.range ?? '');
  const [ids, setIds] = useState<string[]>(offer?.audienceIds ?? []);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  const toggle = (id: string) => setIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  return (
    <div className="obp-context-editor" role="group" aria-label={offer ? `Modifier l'offre ${offer.name}` : 'Ajouter une offre'}>
      <div className="obp-grid-2">
        <Input id="obp-offer-name" label="Nom de l'offre" value={name} maxLength={120} onChange={e => setName(e.target.value)} />
        <Input id="obp-offer-range" label="Gamme (facultatif)" value={range} maxLength={120} onChange={e => setRange(e.target.value)} />
      </div>
      {audiences.length > 0 && (
        <fieldset className="obp-context-checks">
          <legend className="field-label">Public(s)</legend>
          {audiences.map(a => (
            <label key={a.id} className="obp-context-check">
              <input type="checkbox" checked={ids.includes(a.id)} onChange={() => toggle(a.id)} />
              {a.name}
            </label>
          ))}
        </fieldset>
      )}
      {offer && <SourceExtracts sources={offer.sources} />}
      <div className="obp-context-actions">
        <Button variant="primary" size="sm" loading={busy} disabled={!name.trim()}
          onClick={() => void run(() => onSave({ name: name.trim(), range: range.trim() || null, audienceIds: ids }))}>
          {offer ? 'Enregistrer' : 'Ajouter l\'offre'}
        </Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={onCancel}>Annuler</Button>
        {onRemove && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void run(onRemove)} aria-label={`Retirer l'offre ${offer?.name ?? ''}`}>
            <Trash2 size={16} aria-hidden="true" />Retirer
          </Button>
        )}
      </div>
    </div>
  );
}

// ── Vos publics ───────────────────────────────────────────────

function AudiencesSection({ audiences, compact, onAdd, onUpdate, onRemove, footer }: {
  audiences: readonly ContextAudience[]; compact: boolean;
  onAdd: (name: string) => Promise<boolean>; onUpdate: (id: string, name: string) => Promise<boolean>;
  onRemove: (id: string) => Promise<boolean>; footer: React.ReactNode;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const audience = audiences.find(a => a.id === selected) ?? null;
  if (compact) return null;   // le sous-titre donne déjà la liste
  return (
    <div className="obp-context-body">
      <ul className="obp-context-tags" role="list" aria-label="Vos publics">
        {audiences.map(a => {
          const byYou = a.origin === 'utilisateur';
          return (
            <li key={a.id} className={cn('obp-context-tag', byYou && 'obp-context-tag--by-you')}>
              <button type="button" className="obp-context-tag__button" aria-expanded={selected === a.id}
                aria-label={`${a.name}${byYou ? ' · Ajouté par vous' : ''}`}
                onClick={() => setSelected(selected === a.id ? null : a.id)}>
                <strong>{a.name}</strong>
                {byYou && <> · <ByYouBadge className="obp-context-tag__by-you" /></>}
              </button>
            </li>
          );
        })}
        <li>
          <button type="button" className="obp-context-tag obp-context-tag--add" onClick={() => setSelected('new')}>
            <Plus size={14} aria-hidden="true" />Ajouter
          </button>
        </li>
      </ul>
      {selected !== null && (selected === 'new' || audience) && (
        <AudienceEditor
          key={selected} audience={audience} onCancel={() => setSelected(null)}
          onSave={async name => { const ok = audience ? await onUpdate(audience.id, name) : await onAdd(name); if (ok) setSelected(null); }}
          onRemove={audience ? async () => { if (await onRemove(audience.id)) setSelected(null); } : undefined}
        />
      )}
      <div className="obp-context-actions">{footer}</div>
    </div>
  );
}

function AudienceEditor({ audience, onSave, onCancel, onRemove }: {
  audience: ContextAudience | null; onSave: (name: string) => Promise<void>; onCancel: () => void; onRemove?: () => Promise<void>;
}) {
  const [name, setName] = useState(audience?.name ?? '');
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  return (
    <div className="obp-context-editor" role="group" aria-label={audience ? `Modifier le public ${audience.name}` : 'Ajouter un public'}>
      <Input id="obp-audience-name" label="Nom du public" value={name} maxLength={80} onChange={e => setName(e.target.value)} />
      {audience && <SourceExtracts sources={audience.sources} />}
      <div className="obp-context-actions">
        <Button variant="primary" size="sm" loading={busy} disabled={!name.trim()} onClick={() => void run(() => onSave(name.trim()))}>
          {audience ? 'Enregistrer' : 'Ajouter le public'}
        </Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={onCancel}>Annuler</Button>
        {onRemove && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void run(onRemove)} aria-label={`Retirer le public ${audience?.name ?? ''}`}>
            <Trash2 size={16} aria-hidden="true" />Retirer
          </Button>
        )}
      </div>
    </div>
  );
}

// ── Vos documents de référence (US 2.2) ───────────────────────

/** Parcours 3 : à la place de la règle interne, ce que fait la base dans le classement. */
export const BASE_TYPE_NOTE = 'Reprise tant qu\'un document mieux classé ne la contredit pas';

function RankingSection({ types, compact, baseKey, onMove, onRule, footer }: {
  types: ContextSheet['sections']['documents']['types']; compact: boolean;
  /**
   * KD-20, lot 3a (parcours 3) : le type de la base importée (« Votre base existante ») : un type à
   * part entière, réordonnable, sans règle entre ses articles (la base est un seul document).
   */
  baseKey?: string | null;
  onMove: (key: string, direction: 'up' | 'down') => Promise<boolean>;
  onRule: (key: string, rule: DocumentRule) => Promise<boolean>;
  footer: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const sorted = [...types].sort((a, b) => a.rank - b.rank);
  const run = async (fn: () => Promise<boolean>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  if (compact) {
    return (
      <ol className="obp-context-ranking obp-context-ranking--compact" aria-label="Ordre de vos types de document">
        {sorted.map((t, i) => <li key={t.key}><span className="obp-context-ranking__n">{i + 1}</span>{t.name}</li>)}
      </ol>
    );
  }
  return (
    <div className="obp-context-body">
      <p className="obp-context-help">
        Quand deux documents ne disent pas la même chose, lequel fait foi ? Classez vos types de document du plus fiable au
        moins fiable. {RANKING_HELP_TOP} {RANKING_HELP_BOTTOM} {RANKING_HELP_EMAIL}
      </p>
      <ol className="obp-context-ranking" aria-label="Ordre de vos types de document">
        {sorted.map((t, i) => (
          <li key={t.key} className="obp-context-ranking__row">
            <span className="obp-context-ranking__n" aria-label={`Rang ${i + 1}`}>{i + 1}</span>
            <span className="obp-context-ranking__name">
              <span className="obp-context-ranking__label">{t.name}</span>
              <span className="obp-context-ranking__count">{documentsCountLabel(t.documentsCount)}</span>
            </span>
            {t.key === baseKey ? (
              <span className="obp-context-ranking__rule obp-context-help">{BASE_TYPE_NOTE}</span>
            ) : (
              <label className="obp-context-ranking__rule">
                Entre eux
                <Select value={t.rule} disabled={busy} aria-label={`Entre deux documents « ${t.name} »`}
                  onChange={e => void run(() => onRule(t.key, e.target.value as DocumentRule))}>
                  {(Object.keys(RULE_LABEL) as DocumentRule[]).map(r => <option key={r} value={r}>{RULE_LABEL[r]}</option>)}
                </Select>
              </label>
            )}
            <span className="obp-context-ranking__moves">
              <Button variant="secondary" size="sm" iconOnly disabled={busy || i === 0}
                aria-label={`Monter « ${t.name} »`} onClick={() => void run(() => onMove(t.key, 'up'))}>
                <ArrowUp size={16} aria-hidden="true" />
              </Button>
              <Button variant="secondary" size="sm" iconOnly disabled={busy || i === sorted.length - 1}
                aria-label={`Descendre « ${t.name} »`} onClick={() => void run(() => onMove(t.key, 'down'))}>
                <ArrowDown size={16} aria-hidden="true" />
              </Button>
            </span>
          </li>
        ))}
      </ol>
      <div className="obp-context-actions obp-context-actions--split">
        <span className="obp-context-help">{RANKING_HELP_UNDATED}</span>
        {footer}
      </div>
    </div>
  );
}

