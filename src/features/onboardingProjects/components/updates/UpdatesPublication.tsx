import React, { useCallback, useEffect, useState } from 'react';
import { ActionBarContent } from '../../../../shared/components/ui/ActionBar';
import { Button } from '../../../../shared/components/ui/Button';
import { EmptyState } from '../../../../shared/components/ui/EmptyState';
import { Skeleton } from '../../../../shared/components/ui/Skeleton';
import { useToast } from '../../../../shared/lib/useToast';
import { getErrorMessage } from '../../../../shared/lib/apiErrors';
import { onboardingApi } from '../../api/onboardingApi';
import { FIN_TITLE, finLead, type PublicationState } from '../../lib/publication';
import { isReady, publicationBanner, updatesChips, type UpdatesState } from '../../lib/updates';
import { PublicationBar, PublishedScreen } from '../review/Publication';
import '../review/review.css';
import './updates.css';

/*
 * KD-20, lot 3b (KD-31) : l'étape « Publication » du parcours 3. La publication et l'écran de fin
 * existants (US 6.1, 6.2) : toute la base, avec les mises à jour acceptées et les nouveaux articles
 * ajoutés ; seuls ceux-là sont signalés aux relecteurs. Le bandeau dit « N articles mis à jour, N
 * nouveaux articles, N mises à jour non traitées (non appliquées) » ; la publication n'est jamais
 * bloquée par une mise à jour non traitée.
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
    onHead(done && publication?.summary ? { title: FIN_TITLE, lead: finLead(publication.summary.total) } : null);
    return () => onHead(null);
  }, [done, publication, onHead]);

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
        <PublishedScreen projectId={projectId} summary={publication.summary} chips={updatesChips(updates.summary)}
          knowledgeEnabled={knowledgeEnabled} onOpenKnowledge={onOpenKnowledge} />
        <ActionBarContent>
          {knowledgeEnabled && onOpenKnowledge && <Button variant="primary" size="md" onClick={onOpenKnowledge}>Aller à ma base</Button>}
        </ActionBarContent>
      </>
    );
  }
  const s = updates.summary;
  return (
    <>
      <section className="up-recap" aria-labelledby="up-recap-title">
        <h2 id="up-recap-title" className="up-intro__title">Votre base mise à jour</h2>
        <ul className="up-recap__list">
          <li><strong>{s.accepted}</strong> {s.accepted > 1 ? 'articles mis à jour' : 'article mis à jour'}, signalé{s.accepted > 1 ? 's' : ''} aux relecteurs</li>
          <li><strong>{s.addedToBase}</strong> {s.addedToBase > 1 ? 'nouveaux articles' : 'nouvel article'}, signalé{s.addedToBase > 1 ? 's' : ''} aux relecteurs</li>
          <li><strong>{s.untreated}</strong> {s.untreated > 1 ? 'mises à jour non traitées' : 'mise à jour non traitée'} : non {s.untreated > 1 ? 'appliquées' : 'appliquée'}</li>
          <li>Tous les autres articles de votre base sont publiés tels quels, sans signalement.</li>
        </ul>
        {s.untreated > 0 && <button type="button" className="rv-link" onClick={onGoToUpdates}>Revenir aux mises à jour</button>}
      </section>
      <PublicationBar projectId={projectId} planId={updates.planId} state={publication} onState={next => { setPublication(next); if (next.creation?.status === 'succeeded') void load(); }}
        signals={publication.signals} text={publicationBanner(s)} />
    </>
  );
}
