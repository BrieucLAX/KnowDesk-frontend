import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Upload } from 'lucide-react';
import { Button } from '../../../../shared/components/ui/Button';
import { ConfirmDialog } from '../../../../shared/components/ui/ConfirmDialog';
import { Skeleton } from '../../../../shared/components/ui/Skeleton';
import { ActionBarContent } from '../../../../shared/components/ui/ActionBar';
import { ApiError } from '../../../../shared/lib/apiClient';
import { getErrorMessage } from '../../../../shared/lib/apiErrors';
import { useToast } from '../../../../shared/lib/useToast';
import { usePolling } from '../../../../shared/lib/usePolling';
import { cn } from '../../../../shared/lib/cn';
import { onboardingApi } from '../../api/onboardingApi';
import {
  BASE_ACCEPT, BASE_FORMATS_TEXT, BASE_IMPORT_UNAVAILABLE, BASE_POLL_MS, baseSummaryLine, checkBaseFile, emptyPagesLine,
  attachedLine, baseCountsLine, filesNotKeptLine, IGNORED_REASON_LABEL, imagesNotKeptLine, IMPORT_FAILED_MESSAGE, indexPagesLine, PAGE_TOO_LARGE_MESSAGE, ZENDESK_IMPORT_FAILED_MESSAGE, type BaseImportState,
} from '../../lib/baseImport';
import { useStatusSignal } from '../../lib/steps';
import type { OnboardingNotice } from '../../types';
import { NoticeGate, NoticeReminder } from '../NoticeGate';
import { ZendeskImport } from './ZendeskImport';
import { ZohoImport } from './ZohoImport';
import { ZOHO_IMPORT_FAILED_MESSAGE, zohoReportLine } from '../../lib/zoho';
import './journey.css';

interface BaseImportStepProps {
  projectId:  string;
  /** « Continuer vers le plan » : la base est importée, son plan est prêt. */
  onContinue: () => void;
  /**
   * KD-20, lot 3a : le parcours 3 (`base_documents`). Pas de plan ni de relecture : un aperçu en
   * lecture seule, « N catégories · N articles · N questions », puis « Continuer vers les documents ».
   */
  journey?: 'base' | 'base_documents';
}

/**
 * Étape « Base existante » du parcours 1 (KD-20, US 2, KD-22) : un fichier .md, ou l'archive
 * .zip d'un export Notion. Le texte d'information est accepté au premier import seulement. Le
 * découpage se fait sans rédaction ; la synthèse vient du back, rien n'est compté ici.
 */
export function BaseImportStep({ projectId, onContinue, journey = 'base' }: BaseImportStepProps) {
  const withDocuments = journey === 'base_documents';
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<BaseImportState | 'unavailable' | null>(null);
  const [notice, setNotice] = useState<OnboardingNotice | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [showIgnored, setShowIgnored] = useState(false);
  const [replacing, setReplacing] = useState<File | null>(null);
  /** KD-27 : la source choisie, fichier, Zendesk ou (KD-82) Zoho Desk. */
  const [source, setSource] = useState<'file' | 'zendesk' | 'zoho'>('file');
  /** KD-27 : « Importer depuis Zendesk » (ou Zoho Desk, KD-82) remplace une base importée : confirmé avant. */
  const [replacingZendesk, setReplacingZendesk] = useState<(() => void) | null>(null);
  const [replaceSource, setReplaceSource] = useState<'Zendesk' | 'Zoho Desk'>('Zendesk');

  const load = useCallback(async () => {
    try {
      setState(await onboardingApi.getBaseImport(projectId));
    } catch (err) {
      if (err instanceof ApiError && err.code === BASE_IMPORT_UNAVAILABLE) setState('unavailable');
      else throw err;
    }
  }, [projectId]);
  const reloadNotice = useCallback(() => {
    onboardingApi.getNotice().then(setNotice).catch(err => toast.error(getErrorMessage(err)));
  }, [toast]);

  useEffect(() => {
    load().catch(err => toast.error(getErrorMessage(err)));
    reloadNotice();
  }, [load, reloadNotice, toast]);

  const current = state !== null && state !== 'unavailable' ? state.import : null;
  const zendesk = state !== null && state !== 'unavailable' ? state.zendesk ?? null : null;
  const zoho = state !== null && state !== 'unavailable' ? state.zoho ?? null : null;
  const zohoAvailable = state !== null && state !== 'unavailable' && state.zohoAvailable === true;
  // KD-27, KD-82 : la récupération Zendesk ou Zoho qui tourne, puis l'import ordinaire qu'elle devient.
  const fetchingZendesk = zendesk !== null && (zendesk.status === 'queued' || zendesk.status === 'running');
  const fetchingZoho = zoho !== null && (zoho.status === 'queued' || zoho.status === 'running');
  const fetching = fetchingZendesk || fetchingZoho;
  // KD-82 : de retour de Zoho (connexion faite), le choix « Zoho Desk » s'ouvre de lui-même.
  const zohoConnected = zoho?.status === 'connected';
  useEffect(() => { if (zohoConnected && zohoAvailable) setSource('zoho'); }, [zohoConnected, zohoAvailable]);
  const running = fetching || (current !== null && (current.status === 'queued' || current.status === 'running'));
  usePolling(load, BASE_POLL_MS, running);
  // Retours du 11/12, point 9 : une fois l'import réussi, le formulaire Zendesk vide ne reste pas
  // affiché sous la synthèse ; la zone de dépôt revient, « Importer depuis Zendesk » reste proposé.
  const wasRunning = useRef(false);
  useEffect(() => {
    if (wasRunning.current && !running && current?.status === 'succeeded') setSource('file');
    wasRunning.current = running;
  }, [running, current?.status]);
  // Import réussi : le projet passe à l'étape « Plan » ; la page relit le statut.
  useStatusSignal(state === null ? undefined : current?.status ?? null);

  const send = async (file: File) => {
    setError('');
    setReplacing(null);
    setUploading(true);
    try {
      setState(await onboardingApi.uploadBase(projectId, file));
      setShowIgnored(false);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'NOTICE_NOT_ACCEPTED') { toast.error(err.message); reloadNotice(); }
      else setError(`Votre base n'a pas été importée : ${getErrorMessage(err)}`);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const pick = (files: File[]) => {
    if (files.length === 0 || uploading || running) return;
    const problem = checkBaseFile(files);
    if (problem) { setError(problem); return; }
    // Une base déjà importée : la remplacer efface son plan et ce qui y a été modifié.
    if (current !== null && current.status === 'succeeded') { setReplacing(files[0]); return; }
    void send(files[0]);
  };

  if (state === null || notice === null) return <><Skeleton className="obp-skeleton-block" /><ActionBarContent hidden /></>;
  if (state === 'unavailable') {
    return (
      <>
        <p className="obp-alert" role="status">L'import d'une base existante n'est pas encore disponible. Réessayez dans quelques minutes.</p>
        <ActionBarContent hidden />
      </>
    );
  }

  const summary = current?.status === 'succeeded' ? current.summary : null;
  const ready = current?.status === 'succeeded' && state.planId !== null;
  const empty = summary ? emptyPagesLine(summary.emptyPages) : null;

  const dropzone = (
    <section aria-label="Importer votre base" className="obp-upload">
      <div
        className={cn('obp-dropzone', dragOver && 'is-drag-over', (uploading || running) && 'is-busy', summary && 'bi-dropzone--small')}
        onDragOver={e => { e.preventDefault(); if (!uploading) setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={e => { e.preventDefault(); setDragOver(false); pick([...e.dataTransfer.files]); }}
        onClick={() => { if (!uploading && !running) inputRef.current?.click(); }}
        onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !uploading && !running) { e.preventDefault(); inputRef.current?.click(); } }}
        role="button" tabIndex={0} aria-disabled={uploading || running}
      >
        <input
          ref={inputRef} type="file" accept={BASE_ACCEPT} className="obp-dropzone__input" tabIndex={-1} aria-hidden="true"
          data-testid="base-file" onChange={e => pick([...(e.target.files ?? [])])}
        />
        {uploading || running ? (
          <span className="obp-dropzone__main" aria-live="polite">{uploading ? 'Envoi en cours…' : 'Import de votre base en cours…'}</span>
        ) : (
          <>
            <Upload size={24} className="obp-dropzone__icon" aria-hidden="true" />
            <span className="obp-dropzone__main">
              {summary ? 'Déposer une autre version de votre base' : 'Déposez votre base ici ou cliquez pour la choisir'}
            </span>
            <span className="obp-dropzone__hint">{BASE_FORMATS_TEXT}</span>
          </>
        )}
      </div>
      {error && <p className="obp-alert" role="alert">{error}</p>}
    </section>
  );

  return (
    <>
      {current?.status === 'failed' && !(zendesk?.status === 'failed') && !(zoho?.status === 'failed') && (current.source === 'zendesk' ? (
        // KD-27 : un import Zendesk ne parle jamais de fichier ; il dit de relancer l'import.
        <p className="obp-alert" role="alert">L'import depuis Zendesk n'a pas abouti. {current.message ?? ZENDESK_IMPORT_FAILED_MESSAGE}</p>
      ) : current.source === 'zoho' ? (
        <p className="obp-alert" role="alert">L'import depuis Zoho Desk n'a pas abouti. {current.message ?? ZOHO_IMPORT_FAILED_MESSAGE}</p>
      ) : (
        <p className="obp-alert" role="alert">{current.errorCode === 'page_too_large' ? PAGE_TOO_LARGE_MESSAGE : IMPORT_FAILED_MESSAGE}</p>
      ))}
      {zendesk?.status === 'failed' && (
        <p className="obp-alert" role="alert">L'import depuis Zendesk n'a pas abouti. {zendesk.message}</p>
      )}
      {zoho?.status === 'failed' && (
        <p className="obp-alert" role="alert">L'import depuis Zoho Desk n'a pas abouti. {zoho.message}</p>
      )}
      {fetchingZendesk && (
        <p className="bi-progress" role="status" aria-live="polite">
          Import depuis « {zendesk!.subdomain}.zendesk.com » en cours : KnowDesk lit les articles publiés, leurs images et leurs pièces jointes.
        </p>
      )}
      {fetchingZoho && (
        <p className="bi-progress" role="status" aria-live="polite">
          Import depuis Zoho Desk{zoho!.organization ? ` (« ${zoho!.organization} »)` : ''} en cours : KnowDesk lit vos articles et leurs images.
          Cela peut prendre quelques minutes ; vous pouvez quitter cette page.
        </p>
      )}

      {summary && (
        <section className="bi-summary" aria-labelledby="bi-summary-title">
          <h2 id="bi-summary-title" className="bi-summary__title">
            <CheckCircle2 size={20} aria-hidden="true" className="bi-summary__icon" />
            {current?.filename}
          </h2>
          {withDocuments && state.counts && (
            <p className="bi-summary__counts">{baseCountsLine(state.counts)}</p>
          )}
          <p className="bi-summary__line">
            {baseSummaryLine(summary, current?.source)}
            {summary.ignored.length > 0 && (
              <>
                {' '}
                <button type="button" className="obp-link" aria-expanded={showIgnored} onClick={() => setShowIgnored(v => !v)}>
                  {showIgnored ? 'Masquer la liste' : 'Voir la liste'}
                </button>
              </>
            )}
          </p>
          {showIgnored && (
            <ul className="bi-ignored" aria-label="Fichiers ignorés">
              {summary.ignored.map(f => (
                <li key={f.path}><span className="bi-ignored__path">{f.path}</span> <span className="obp-muted">· {IGNORED_REASON_LABEL[f.reason]}</span></li>
              ))}
            </ul>
          )}
          {empty && <p className="obp-muted">{empty}</p>}
          {(summary.indexPages?.length ?? 0) > 0 && (
            <SummaryList label={indexPagesLine(summary.indexPages!.length)} listLabel="Pages non reprises">
              {summary.indexPages!.map(p => (
                <li key={p.title}><strong>{p.title}</strong>{p.text && <span className="obp-muted"> · « {p.text} »</span>}</li>
              ))}
            </SummaryList>
          )}
          {(summary.attached?.length ?? 0) > 0 && (
            <SummaryList label={attachedLine(summary.attached!.length)} listLabel="Passages rattachés à l'article précédent">
              {summary.attached!.map((p, i) => <li key={i}><strong>{p.article}</strong> <span className="obp-muted">· « {p.excerpt} »</span></li>)}
            </SummaryList>
          )}
          {current?.source === 'zoho' && zoho?.status === 'done' && zohoReportLine(zoho) && (
            <p className="bi-summary__line">{zohoReportLine(zoho)}.</p>
          )}
          {current?.source === 'zoho' && (zoho?.filesNotKept.length ?? 0) > 0 && (
            <SummaryList label={zoho!.filesNotKept.length > 1 ? `${zoho!.filesNotKept.length} pièces jointes non importées` : '1 pièce jointe non importée'}
              listLabel="Pièces jointes non importées" help="Les pièces jointes des articles Zoho Desk ne sont pas reprises : ajoutez-les pendant la vérification si elles sont utiles.">
              {zoho!.filesNotKept.map((f, k) => <li key={k}><strong>{f.article}</strong> <span className="obp-muted">· {f.name}</span></li>)}
            </SummaryList>
          )}
          {(zendesk?.filesNotKept.length ?? 0) > 0 && current?.source === 'zendesk' && (
            <SummaryList label={filesNotKeptLine(zendesk!.filesNotKept.length)} listLabel="Pièces jointes non reprises">
              {zendesk!.filesNotKept.map((f, i) => <li key={i}><strong>{f.article}</strong> <span className="obp-muted">· {f.name}</span></li>)}
            </SummaryList>
          )}
          {(summary.imagesNotKept?.length ?? 0) > 0 && (
            <SummaryList label={imagesNotKeptLine(summary.imagesNotKept!.length)} listLabel="Images non reprises"
              help="Elles n'apparaissent pas dans les articles : ajoutez-les à la vérification si elles sont utiles.">
              {summary.imagesNotKept!.map(i => (
                <li key={`${i.page}-${i.target}`}><strong>{i.page}</strong> <span className="obp-muted bi-ignored__path">· {i.target}</span></li>
              ))}
            </SummaryList>
          )}
        </section>
      )}

      {notice.acceptedAt ? (
        <>
          <div className="bi-sources" role="radiogroup" aria-label="Comment importer votre base">
            <button type="button" role="radio" aria-checked={source === 'file'} className={cn('bi-source', source === 'file' && 'bi-source--on')}
              onClick={() => setSource('file')}>Déposer un fichier</button>
            <button type="button" role="radio" aria-checked={source === 'zendesk'} className={cn('bi-source', source === 'zendesk' && 'bi-source--on')}
              onClick={() => setSource('zendesk')}>Importer depuis Zendesk</button>
            {zohoAvailable && (
              <button type="button" role="radio" aria-checked={source === 'zoho'} className={cn('bi-source', source === 'zoho' && 'bi-source--on')}
                onClick={() => setSource('zoho')}>Importer depuis Zoho Desk</button>
            )}
          </div>
          {source === 'file' ? dropzone : source === 'zoho' && zohoAvailable ? !running && (
            <ZohoImport projectId={projectId} connection={zoho} replacing={current?.status === 'succeeded'}
              onConfirmReplace={run => { setReplaceSource('Zoho Desk'); setReplacingZendesk(() => run); }}
              onReload={() => { load().catch(err => toast.error(getErrorMessage(err))); }}
              onState={next => { setError(''); setState(next); }} />
          ) : !running && (
            <ZendeskImport projectId={projectId} replacing={current?.status === 'succeeded'}
              onConfirmReplace={run => { setReplaceSource('Zendesk'); setReplacingZendesk(() => run); }}
              onStarted={next => { setError(''); setState(next); }} />
          )}
          <NoticeReminder notice={notice} />
        </>
      ) : <NoticeGate notice={notice} onChange={setNotice} />}

      {withDocuments ? (
        <ActionBarContent note={ready ? 'Votre base est reprise telle quelle. Ajoutez ensuite les documents qui la mettront à jour.' : undefined}>
          <Button variant="primary" size="md" disabled={!ready} onClick={onContinue}>
            Continuer vers les documents<ArrowRight size={16} aria-hidden="true" />
          </Button>
        </ActionBarContent>
      ) : (
        <ActionBarContent note={ready ? 'Le plan reprend la structure de votre base. Aucune rédaction : le texte est gardé tel quel.' : undefined}>
          <Button variant="primary" size="md" disabled={!ready} onClick={onContinue}>
            Continuer vers le plan<ArrowRight size={16} aria-hidden="true" />
          </Button>
        </ActionBarContent>
      )}

      {replacingZendesk && (
        <ConfirmDialog
          title="Remplacer votre base ?"
          description={withDocuments
            ? `La base importée sera remplacée par le contenu de votre ${replaceSource === 'Zendesk' ? 'centre d\'aide Zendesk' : 'base Zoho Desk'}.`
            : `La base importée et son plan, avec vos modifications, seront remplacés par le contenu de votre ${replaceSource === 'Zendesk' ? 'centre d\'aide Zendesk' : 'base Zoho Desk'}.`}
          confirmLabel="Remplacer"
          cancelLabel="Annuler"
          variant="danger"
          onConfirm={() => { const run = replacingZendesk; setReplacingZendesk(null); run(); }}
          onCancel={() => setReplacingZendesk(null)}
        />
      )}
      {replacing && (
        <ConfirmDialog
          title="Remplacer votre base ?"
          description={withDocuments
            ? 'La base importée sera remplacée par ce nouveau fichier.'
            : 'La base importée et son plan, avec vos modifications, seront remplacés par ce nouveau fichier.'}
          confirmLabel="Remplacer"
          cancelLabel="Annuler"
          variant="danger"
          loading={uploading}
          onConfirm={() => { void send(replacing); }}
          onCancel={() => setReplacing(null)}
        />
      )}
    </>
  );
}

/** Une ligne de la synthèse, dépliable en sa liste (même présentation que les fichiers ignorés). */
function SummaryList({ label, listLabel, help, children }: { label: string; listLabel: string; help?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="bi-line">
      <p className="bi-summary__line">
        {label}.{' '}
        <button type="button" className="obp-link" aria-expanded={open} onClick={() => setOpen(v => !v)}>
          {open ? 'Masquer la liste' : 'Voir la liste'}
        </button>
      </p>
      {open && (
        <>
          {help && <p className="obp-muted">{help}</p>}
          <ul className="bi-ignored" aria-label={listLabel}>{children}</ul>
        </>
      )}
    </div>
  );
}
