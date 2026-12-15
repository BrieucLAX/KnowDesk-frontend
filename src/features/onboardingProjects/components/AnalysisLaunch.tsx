import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '../../../shared/components/ui/Button';
import { ConfirmDialog } from '../../../shared/components/ui/ConfirmDialog';
import { ActionBarContent } from '../../../shared/components/ui/ActionBar';
import { useToast } from '../../../shared/lib/useToast';
import { ApiError } from '../../../shared/lib/apiClient';
import { onboardingApi } from '../api/onboardingApi';
import { AiActivity } from './AiActivity';
import { analysisFailureMessage, isAnalysisActive } from '../lib/analysisStatus';
import { isCorpusTooLarge } from '../lib/volume';
import { ANALYSIS_NOTE, type ContextSectionKey, type ContextSheet } from '../lib/context';
import type { OnboardingAnalysis, OnboardingProject } from '../types';

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** US 3.4 : relancer l'analyse efface l'étape 3, et les réponses déjà données. */
function answersNotice(count: number | null): string {
  if (count === 0) return '';
  if (count === null) return 'Vos réponses aux questions actuelles seront effacées. ';
  return `${count > 1 ? `Vos ${count} réponses aux questions seront effacées` : 'Votre réponse aux questions sera effacée'}. `;
}

/** Suite du message d'échec, sans quota (règle transverse 4). */
function failureNote(code: string | null): string {
  if (code === 'corpus_too_large') return 'Retirez des documents à l\'étape « Documents » avant de la relancer.';
  if (code === 'provider_auth' || code === 'pipeline_invalid_error_code') return 'Nous sommes prévenus.';
  return 'Vous pouvez la relancer.';
}

interface AnalysisLaunchProps {
  project:    OnboardingProject;
  /** La fiche telle que le back la rend : elle dit si le lancement est possible, et sinon pourquoi. */
  sheet:      Pick<ContextSheet, 'launch' | 'prefill'>;
  /** Une rubrique obligatoire est à valider : l'écran y amène, sans rien lancer. */
  onBlocked:  (section: ContextSectionKey) => void;
  /** « Finir plus tard » : la fiche est déjà enregistrée, on revient à « Mes projets ». */
  onLater:    () => void;
  /** Le back a refusé le lancement au nom de la fiche : l'écran la relit. */
  onRefused:  () => void;
  /** L'analyse est lancée : la page relit le projet et ouvre l'étape 3. */
  onLaunched: () => void;
}

/**
 * Étape 2, barre d'action (US 2.1, maquette Main) : « Finir plus tard » (secondaire) et « Valider et
 * lancer l'analyse » (principale). Tant qu'une rubrique obligatoire est à valider, le bouton amène à
 * elle sans rien lancer (`launch.section`, lu dans la fiche du back) ; sinon la confirmation, puis le
 * lancement : le back fige une copie de la fiche. Ni quota, ni historique, ni appels à l'IA (règle
 * transverse 4). Une analyse interrompue se dit ici, d'où l'on relance.
 */
export function AnalysisLaunch({ project, sheet, onBlocked, onLater, onRefused, onLaunched }: AnalysisLaunchProps) {
  const toast = useToast();
  const [analyses,   setAnalyses]   = useState<OnboardingAnalysis[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [checking,   setChecking]   = useState(false);
  const [launching,  setLaunching]  = useState(false);
  const [launchError, setLaunchError] = useState('');
  /** Réponses sur l'analyse actuelle, relues à l'ouverture de la confirmation ; null : inconnu. */
  const [answersCount, setAnswersCount] = useState<number | null>(0);
  useEffect(() => { setLaunchError(''); }, [project.documentsCount, project.textChars]);

  const load = useCallback(async () => {
    const { data } = await onboardingApi.listAnalyses(project.id);
    setAnalyses(data);
  }, [project.id]);

  useEffect(() => {
    load().catch(() => setAnalyses([]));   // la barre reste utilisable ; le back refusera s'il le faut
  }, [load]);

  const latest = analyses?.[0] ?? null;
  const active = latest !== null && isAnalysisActive(latest);

  const askLaunch = async () => {
    if (sheet.launch.section) { onBlocked(sheet.launch.section); return; }
    const audited = analyses?.find(a => a.status === 'succeeded');
    if (!audited) { setAnswersCount(0); setConfirming(true); return; }
    setChecking(true);
    try {
      setAnswersCount((await onboardingApi.answersCount(project.id)).answers);
    } catch {
      setAnswersCount(null);
    } finally {
      setChecking(false);
      setConfirming(true);
    }
  };

  const launch = async () => {
    setLaunching(true);
    setLaunchError('');
    try {
      // La confirmation vient de dire ce qui sera effacé : c'est l'accord explicite de US 3.4.
      await onboardingApi.launchAnalysis(project.id, { resetAnswers: answersCount !== 0 });
      setConfirming(false);
      onLaunched();
    } catch (err) {
      setConfirming(false);
      if (err instanceof ApiError && err.code === 'CORPUS_TOO_LARGE') setLaunchError(err.message);
      else if (err instanceof ApiError && err.code.startsWith('CONTEXT_')) { toast.error(err.message); onRefused(); }
      else toast.error(err instanceof Error ? err.message : 'Impossible de lancer l\'analyse. Réessayez.');
      void load().catch(() => {});
    } finally {
      setLaunching(false);
    }
  };

  const blocker =
    project.documentsCount === 0 ? 'Importez au moins un document pour lancer l\'analyse.'
    : active ? 'L\'analyse est en cours : nous vous prévenons par e-mail quand elle est terminée.'
    : isCorpusTooLarge(project) ? 'Les documents dépassent ce qu\'une analyse peut lire : retirez-en à l\'étape « Documents ».'
    // Un refus de la fiche autre qu'une rubrique à valider (pré-remplissage en cours…) : son message.
    : !sheet.launch.allowed && !sheet.launch.section ? (sheet.launch.message ?? 'La fiche n\'est pas prête.')
    : null;

  return (
    <>
      {latest?.status === 'failed' && (
        <>
          <p className="obp-alert" role="alert">
            La dernière analyse n'a pas abouti. {analysisFailureMessage(latest.errorCode)} {failureNote(latest.errorCode)}
          </p>
          {/* KD-68 : le journal des appels à l'IA de l'analyse en échec ; la relance est le bouton de la barre. */}
          <AiActivity
            projectId={project.id} taskId={latest.id} status={latest.status} what="l'analyse"
            errorCode={latest.errorCode} finishedAt={latest.finishedAt}
          />
        </>
      )}
      {launchError && <p className="obp-alert" role="alert">{launchError}</p>}
      <ActionBarContent note={blocker ?? ANALYSIS_NOTE}>
          <Button variant="secondary" size="md" onClick={onLater}>Finir plus tard</Button>
          <Button
            variant="primary" size="md" disabled={blocker !== null || analyses === null}
            loading={checking} onClick={() => void askLaunch()}
          >
            Valider et lancer l'analyse<ArrowRight size={16} aria-hidden="true" />
          </Button>
      </ActionBarContent>

      {confirming && (
        <ConfirmDialog
          title="Lancer l'analyse ?"
          description={
            answersNotice(answersCount)
            + `Les ${plural(project.documentsCount, 'document', 'documents')} du projet et votre contexte métier seront figés : `
            + 'vous ne pourrez plus retirer ces documents. '
            + ANALYSIS_NOTE
          }
          confirmLabel="Lancer l'analyse"
          variant="primary"
          loading={launching}
          onConfirm={launch}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}
