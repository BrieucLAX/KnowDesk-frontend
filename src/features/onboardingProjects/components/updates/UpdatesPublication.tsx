import React, { useCallback, useEffect, useState } from 'react';
import { ActionBarContent } from '../../../../shared/components/ui/ActionBar';
import { Button } from '../../../../shared/components/ui/Button';
import { EmptyState } from '../../../../shared/components/ui/EmptyState';
import { Skeleton } from '../../../../shared/components/ui/Skeleton';
import { useToast } from '../../../../shared/lib/useToast';
import { getErrorMessage } from '../../../../shared/lib/apiErrors';
import { onboardingApi } from '../../api/onboardingApi';
import { endingHead, type PublicationState } from '../../lib/publication';
import { isReady, updatesChips, withArticles, type UpdatesState } from '../../lib/updates';
import { NextStepScreen } from '../review/NextStepScreen';
import { PublishedScreen } from '../review/Publication';
import '../review/review.css';
import './updates.css';

/*
 * KD-20, lot 3b (KD-31) et KD-79 : l'étape « Publication » du parcours 3. L'écran de choix des trois
 * parcours, sur toute la base : mises à jour acceptées et nouveaux articles ajoutés. Accepter, modifier ou
 * refuser une mise à jour, c'est avoir vérifié l'article ; une mise à jour non traitée n'est pas appliquée,
 * et ne bloque rien.
 */

interface Props {
  projectId: string;
  knowledgeEnabled: boolean;
  onOpenKnowledge?: () => void;
  onGoToUpdates: () => void;
  onHead?: (head: { title: string; lead: string } | null) => void;
}

export function UpdatesPublication({ projectId, knowledgeEnabled, onOpenKnowledge, onGoToUpdates, onHead }: Props) {
  const toast = useToast();
  const [updates, setUpdates] = useState<UpdatesState | null>(null);
  const [publication, setPublication] = useState<PublicationState | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await onboardingApi.getUpdates(projectId);
      setUpdates(next);
      if (next.planId && isReady(next)) setPublication(await onboardingApi.getPublication(projectId, next.planId));
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }, [projectId, toast]);
  useEffect(() => { void load(); }, [load]);

  const done = publication?.creation?.status === 'succeeded' && publication.summary !== null;
  useEffect(() => {
    if (!onHead) return;
    onHead(endingHead(publication, true));
    return () => onHead(null);
  }, [publication, onHead]);

  if (!updates) return <Skeleton className="obp-skeleton-block" />;
  if (!isReady(updates) || !updates.planId || !updates.summary) {
    return (
      <>
        <EmptyState title="Préparez d'abord les mises à jour" description="La publication reprend votre base avec les mises à jour que vous avez acceptées." />
        <ActionBarContent>
          <Button variant="primary" size="md" onClick={onGoToUpdates}>Aller aux mises à jour</Button>
        </ActionBarContent>
      </>
    );
  }
  if (!publication) return <Skeleton className="obp-skeleton-block" />;
  if (done && publication.summary) {
    return (
      <>
        <PublishedScreen projectId={projectId} state={publication} chips={publication.summary.tally ? undefined : updatesChips(updates.summary)}
          knowledgeEnabled={knowledgeEnabled} onOpenKnowledge={onOpenKnowledge} />
      </>
    );
  }
  const s = withArticles(updates.summary);
  return (
    <NextStepScreen projectId={projectId} planId={updates.planId} state={publication} onReviewLeft={onGoToUpdates}
      onOpenKnowledge={knowledgeEnabled ? onOpenKnowledge : undefined} onState={setPublication}>
      <section className="up-recap" aria-labelledby="up-recap-title">
        <h2 id="up-recap-title" className="up-intro__title">Votre base mise à jour</h2>
        <ul className="up-recap__list">
          <li><strong>{s.accepted}</strong> {s.accepted > 1 ? 'articles mis à jour' : 'article mis à jour'}</li>
          <li><strong>{s.addedToBase}</strong> {s.addedToBase > 1 ? 'nouveaux articles' : 'nouvel article'}</li>
          <li><strong>{s.untreated}</strong> {s.untreated > 1 ? 'mises à jour non traitées' : 'mise à jour non traitée'} : non {s.untreated > 1 ? 'appliquées' : 'appliquée'}</li>
          <li>Tous les autres articles de votre base sont repris tels quels.</li>
        </ul>
        {s.untreated > 0 && <button type="button" className="rv-link" onClick={onGoToUpdates}>Revenir aux mises à jour</button>}
      </section>
    </NextStepScreen>
  );
}
