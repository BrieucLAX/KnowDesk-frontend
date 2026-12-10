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
  attachedLine, IGNORED_REASON_LABEL, imagesNotKeptLine, IMPORT_FAILED_MESSAGE, indexPagesLine, PAGE_TOO_LARGE_MESSAGE, type BaseImportState,
} from '../../lib/baseImport';
import { useStatusSignal } from '../../lib/steps';
import type { OnboardingNotice } from '../../types';
import { NoticeGate, NoticeReminder } from '../NoticeGate';
import './journey.css';

interface BaseImportStepProps {
  projectId:  string;
  /** « Continuer vers le plan » : la base est importée, son plan est prêt. */
  onContinue: () => void;
}

/**
 * Étape « Base existante » du parcours 1 (KD-20, US 2, KD-22) : un fichier .md, ou l'archive
 * .zip d'un export Notion. Le texte d'information est accepté au premier import seulement. Le
 * découpage se fait sans rédaction ; la synthèse vient du back, rien n'est compté ici.
 */
export function BaseImportStep({ projectId, onContinue }: BaseImportStepProps) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<BaseImportState | 'unavailable' | null>(null);
  const [notice, setNotice] = useState<OnboardingNotice | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [showIgnored, setShowIgnored] = useState(false);
  const [replacing, setReplacing] = useState<File | null>(null);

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
  const running = current !== null && (current.status === 'queued' || current.status === 'running');
  usePolling(load, BASE_POLL_MS, running);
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
      {current?.status === 'failed' && (
        <p className="obp-alert" role="alert">{current.errorCode === 'page_too_large' ? PAGE_TOO_LARGE_MESSAGE : IMPORT_FAILED_MESSAGE}</p>
      )}

      {summary && (
        <section className="bi-summary" aria-labelledby="bi-summary-title">
          <h2 id="bi-summary-title" className="bi-summary__title">
            <CheckCircle2 size={20} aria-hidden="true" className="bi-summary__icon" />
            {current?.filename}
          </h2>
          <p className="bi-summary__line">
            {baseSummaryLine(summary)}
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
            <SummaryList label={indexPagesLine(summary.indexPages!.length)} listLabel="Pages de sommaire non reprises">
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
          {(summary.imagesNotKept?.length ?? 0) > 0 && (
            <SummaryList label={imagesNotKeptLine(summary.imagesNotKept!.length)} listLabel="Images non reprises"
              help="Elles n'apparaissent pas dans les articles : ajoutez-les à la relecture si elles sont utiles.">
              {summary.imagesNotKept!.map(i => (
                <li key={`${i.page}-${i.target}`}><strong>{i.page}</strong> <span className="obp-muted bi-ignored__path">· {i.target}</span></li>
              ))}
            </SummaryList>
          )}
        </section>
      )}

      {notice.acceptedAt ? <>{dropzone}<NoticeReminder notice={notice} /></> : <NoticeGate notice={notice} onChange={setNotice} />}

      <ActionBarContent note={ready ? 'Le plan reprend la structure de votre base. Aucune rédaction : le texte est gardé tel quel.' : undefined}>
        <Button variant="primary" size="md" disabled={!ready} onClick={onContinue}>
          Continuer vers le plan<ArrowRight size={16} aria-hidden="true" />
        </Button>
      </ActionBarContent>

      {replacing && (
        <ConfirmDialog
          title="Remplacer votre base ?"
          description="La base importée et son plan, avec vos modifications, seront remplacés par ce nouveau fichier."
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
