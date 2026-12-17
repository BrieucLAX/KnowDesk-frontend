import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '../../../../shared/components/ui/Button';
import { Skeleton } from '../../../../shared/components/ui/Skeleton';
import { ActionBarContent } from '../../../../shared/components/ui/ActionBar';
import { ApiError } from '../../../../shared/lib/apiClient';
import { getErrorMessage } from '../../../../shared/lib/apiErrors';
import { useToast } from '../../../../shared/lib/useToast';
import { onboardingApi } from '../../api/onboardingApi';
import { BASE_IMPORT_UNAVAILABLE } from '../../lib/baseImport';
import { PlanBoardView } from '../plan/PlanBoardView';
import { ReviewView } from '../review/ReviewView';

interface ImportedBaseViewProps {
  projectId: string;
  /** `plan` : l'étape Plan ; `articles` : Relecture et Publication. */
  view:      'plan' | 'articles';
  knowledgeEnabled?: boolean;
  onOpenKnowledge?:  () => void;
  onOpenPlan:     () => void;
  onOpenArticles: () => void;
  onGoToBase:     () => void;
  /** Le plan validé : la page relit le statut du projet avant d'ouvrir la relecture. */
  onValidated:    () => void | Promise<void>;
  onLead?: (lead: string | null) => void;
  onHead?: (head: { title: string; lead: string } | null) => void;
}

/**
 * Plan, Relecture et Publication du parcours 1 (KD-20, US 3 à 6) : les écrans existants, sur le
 * plan repris de la base importée (`GET …/projects/:id/base` le désigne). Aucune analyse, aucune
 * rédaction.
 */
export function ImportedBaseView({
  projectId, view, knowledgeEnabled, onOpenKnowledge, onOpenPlan, onOpenArticles, onGoToBase, onValidated, onLead, onHead,
}: ImportedBaseViewProps) {
  const toast = useToast();
  const [planId, setPlanId] = useState<string | null | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      setPlanId((await onboardingApi.getBaseImport(projectId)).planId);
    } catch (err) {
      setPlanId(null);
      if (!(err instanceof ApiError && err.code === BASE_IMPORT_UNAVAILABLE)) toast.error(getErrorMessage(err));
    }
  }, [projectId, toast]);
  useEffect(() => { void load(); }, [load]);

  if (planId === undefined) return <><Skeleton className="obp-skeleton-block" /><ActionBarContent hidden /></>;
  if (planId === null) {
    return (
      <>
        <p className="obp-muted">Importez d'abord votre base : le plan reprend sa structure.</p>
        <ActionBarContent>
          <Button variant="primary" size="md" onClick={onGoToBase}>Importer ma base</Button>
        </ActionBarContent>
      </>
    );
  }

  if (view === 'plan') {
    return <PlanBoardView projectId={projectId} planId={planId} onLead={onLead} onValidated={onValidated} onOpenArticles={onOpenArticles} />;
  }
  return (
    <ReviewView
      projectId={projectId} planId={planId}
      fallback={(
        <>
          <p className="obp-muted">La vérification commence une fois le plan validé.</p>
          <ActionBarContent>
            <Button variant="primary" size="md" onClick={onOpenPlan}>Ouvrir le plan</Button>
          </ActionBarContent>
        </>
      )}
      knowledgeEnabled={knowledgeEnabled} onOpenKnowledge={onOpenKnowledge}
      onGoToClarify={() => {}} onOpenPlan={onOpenPlan} onHead={onHead}
    />
  );
}
