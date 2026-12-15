import React, { useCallback, useEffect, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { Button } from '../../../shared/components/ui/Button';
import { Modal } from '../../../shared/components/ui/Modal';
import { usePolling } from '../../../shared/lib/usePolling';
import { onboardingApi } from '../api/onboardingApi';
import {
  AI_LOG_POLL_MS, EMPTY_AI_LOG, aiLogLines, retryText, showsDetail, type AiLog,
} from '../lib/aiLog';
import './AiActivity.css';

/**
 * KD-68 : le journal des appels à l'IA d'une tâche, relu tant qu'elle tourne, une fois sinon.
 * Une erreur de lecture (back d'avant) donne un journal vide : rien ne s'affiche.
 */
export function useAiLog(projectId: string, taskId: string | null, active: boolean): AiLog {
  const [log, setLog] = useState<AiLog>(EMPTY_AI_LOG);
  const load = useCallback(async () => {
    if (taskId === null) { setLog(EMPTY_AI_LOG); return; }
    try {
      setLog(await onboardingApi.getAiLog(projectId, taskId));
    } catch {
      setLog(EMPTY_AI_LOG);
    }
  }, [projectId, taskId]);
  // Relu à chaque changement de tâche ou d'état (fin d'une tâche : son journal final).
  useEffect(() => { void load(); }, [load, active]);
  usePolling(load, AI_LOG_POLL_MS, active && taskId !== null);
  return log;
}

/**
 * KD-68, suite : « Voir le détail » du pré-remplissage de la fiche (Contexte métier), lu une fois
 * qu'il est fini (réussi ou en échec) ; rien s'il ne s'est rien passé.
 */
export function PrefillActivity({ projectId, status }: { projectId: string; status: string }) {
  const [log, setLog] = useState<AiLog>(EMPTY_AI_LOG);
  const ended = status === 'termine' || status === 'echec';
  useEffect(() => {
    if (!ended) return;
    let cancelled = false;
    // Un back d'avant (ou un test sans cette route) : rien ne s'affiche.
    Promise.resolve().then(() => onboardingApi.getPrefillAiLog(projectId))
      .then(l => { if (!cancelled && l) setLog(l); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [projectId, ended]);
  if (!ended) return null;
  return (
    <div className="ai-activity">
      <AiDetailButton log={log} status={status === 'echec' ? 'failed' : 'succeeded'} what="la préparation du contexte métier" />
    </div>
  );
}

/** « Mistral ne répond pas, nouvel essai dans 30 s » : le compte à rebours, seconde par seconde. */
export function AiRetryNotice({ log }: { log: AiLog }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!log.retry) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [log.retry]);
  const text = retryText(log.retry, now);
  if (!text) return null;
  return (
    <p className="ai-retry" role="status">
      <RotateCw size={16} aria-hidden="true" className="ai-retry__icon" />
      <span>{text}</span>
    </p>
  );
}

interface AiDetailProps {
  log:        AiLog;
  status:     string;
  /** L'étape, dans le titre de la fenêtre : « la préparation du plan ». */
  what:       string;
  errorCode?: string | null;
  finishedAt?: string | null;
}

/**
 * « Voir le détail » : bouton discret, en échec toujours, et en cas de réussite seulement s'il y a eu
 * un incident (essai supplémentaire, image ignorée). Il ouvre le journal de l'étape, horodaté.
 */
export function AiDetailButton({ log, status, what, errorCode = null, finishedAt = null }: AiDetailProps) {
  const [open, setOpen] = useState(false);
  if (!showsDetail(log, status)) return null;
  const lines = aiLogLines(log, status === 'failed' ? { errorCode, finishedAt } : null);
  return (
    <>
      <Button variant="ghost" size="sm" className="ai-detail__open" onClick={() => setOpen(true)}>Voir le détail</Button>
      {open && (
        <Modal title={`Détail de ${what}`} onClose={() => setOpen(false)} size="md">
          {log.taskId && <p className="ai-detail__task">Tâche : <code>{log.taskId}</code></p>}
          {lines.length === 0 ? (
            <p className="obp-muted">Aucun incident lors des appels à l'IA. {status === 'failed' ? 'L\'arrêt ne vient pas de Mistral.' : ''}</p>
          ) : (
            <ol className="ai-detail__list">
              {lines.map(line => (
                <li key={line.key} className={`ai-detail__line ai-detail__line--${line.tone}`}>
                  {line.time && <span className="ai-detail__time">{line.time}</span>}
                  <span className="ai-detail__text">
                    {line.text}
                    {line.technical && <span className="ai-detail__tech"> [{line.technical}]</span>}
                  </span>
                </li>
              ))}
            </ol>
          )}
          {log.omitted > 0 && (
            <p className="obp-muted">{log.omitted} autre{log.omitted > 1 ? 's' : ''} évènement{log.omitted > 1 ? 's' : ''} non détaillé{log.omitted > 1 ? 's' : ''}.</p>
          )}
        </Modal>
      )}
    </>
  );
}

/** Le bandeau d'attente et « Voir le détail », pour un écran de progression. */
export function AiActivity({ projectId, taskId, status, what, errorCode = null, finishedAt = null }: {
  projectId: string; taskId: string | null; status: string; what: string;
  errorCode?: string | null; finishedAt?: string | null;
}) {
  const active = status === 'queued' || status === 'running';
  const log = useAiLog(projectId, taskId, active);
  return (
    <div className="ai-activity">
      {active && <AiRetryNotice log={log} />}
      <AiDetailButton log={log} status={status} what={what} errorCode={errorCode} finishedAt={finishedAt} />
    </div>
  );
}
