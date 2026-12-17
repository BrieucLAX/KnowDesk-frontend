import React, { useCallback, useEffect, useState } from 'react';
import { requiredLeftLabel } from '../../lib/questions';
import { Button } from '../../../../shared/components/ui/Button';
import { ConfirmDialog } from '../../../../shared/components/ui/ConfirmDialog';
import { Skeleton } from '../../../../shared/components/ui/Skeleton';
import { ActionBarContent } from '../../../../shared/components/ui/ActionBar';
import { useToast } from '../../../../shared/lib/useToast';
import { getErrorMessage } from '../../../../shared/lib/apiErrors';
import { onboardingApi } from '../../api/onboardingApi';
import type { Decision } from '../../lib/decisions';
import { NO_BASE_TO_PREPARE, versionCardsWaiting, versionCardWaitingMessage, type ExistingBase, type ReadingCard } from '../../lib/reading';
import {
  blockingCardsLeft, blockingLeftLabel, CORRECTABLE_AUDIT_SCHEMAS, correctionFailureMessage, isCorrectionActive,
  type CorrectionQuota, type OnboardingCorrection,
} from '../../lib/correction';
import { ArrowRight } from 'lucide-react';
import { hasPlan } from '../../lib/plan';
import { PlanEntry } from './PlanEntry';

interface CorrectionEntryProps {
  projectId:     string;
  analysisId:    string;
  schemaVersion: string;
  cards:         ReadingCard[];
  current:       ReadonlyMap<string, Decision>;
  onOpenBase:    () => void;
  /** Lot 1 « Socle » : ouvre la relecture de la base prête (étape 5) ; sans elle, `onOpenBase`. */
  onOpenReview?: () => void;
  /** Audit 0.12.0 : la base existante repérée ; sans base (`build`), la préparation est refusée. */
  base?:         ExistingBase | null;
  /** Lot 3, audit 0.17.0 : les questions obligatoires sans réponse, comptées par le back. */
  requiredLeft?: number;
}

/**
 * Sur « À clarifier », sous le résumé : « Préparer la nouvelle base » quand toutes les cartes
 * bloquantes ont une décision (règle du back : la nature seule ; « Plus tard » ne tranche pas),
 * sinon le nombre de cartes qui restent. Une carte de versions sans vraie réponse (audit 0.16.0)
 * laisse le bouton grisé, avec un message qui la nomme. Une préparation en cours, ou une base prête, y renvoie.
 */
export function CorrectionEntry({ projectId, analysisId, schemaVersion, cards, current, onOpenBase, onOpenReview = onOpenBase, base = null, requiredLeft }: CorrectionEntryProps) {
  const toast = useToast();
  const [corrections, setCorrections] = useState<OnboardingCorrection[] | null>(null);
  const [quota,     setQuota]     = useState<CorrectionQuota | null>(null);
  const [launching, setLaunching] = useState(false);
  const [confirm,   setConfirm]   = useState(false);
  const noBase = base?.mode === 'build';
  const correctable = CORRECTABLE_AUDIT_SCHEMAS.includes(schemaVersion) && !noBase;

  const load = useCallback(async () => {
    const res = await onboardingApi.listCorrections(projectId, analysisId);
    setCorrections(res.data);
    setQuota(res.meta.quota);
  }, [projectId, analysisId]);

  useEffect(() => {
    if (!correctable) return;
    load().catch(() => setCorrections([]));
  }, [correctable, load]);

  // Mode construire sur un audit 0.16.0 : le plan (lot B) prend la place du message d'avant.
  if (hasPlan(schemaVersion, base)) {
    return <PlanEntry projectId={projectId} analysisId={analysisId} cards={cards} current={current} onOpenBase={onOpenBase} requiredLeft={requiredLeft} />;
  }
  if (noBase) {
    return <p className="obp-muted obp-correction-entry" role="status">{NO_BASE_TO_PREPARE}</p>;
  }
  if (!correctable) {
    return (
      <p className="obp-muted obp-correction-entry">
        Cet audit vient d'une version précédente de l'analyse : relancez une analyse pour préparer la nouvelle base.
      </p>
    );
  }
  if (corrections === null) return <Skeleton className="obp-arb-entry__loading" />;

  const questions = requiredLeft !== undefined;
  const left = questions ? { left: requiredLeft, later: 0 } : blockingCardsLeft(cards, current);
  const waiting = questions ? [] : versionCardsWaiting(cards, current);
  const latest = corrections[0] ?? null;
  const ready = corrections.some(c => c.status === 'succeeded');
  const quotaReached = quota !== null && quota.used >= quota.max;

  const launch = async () => {
    setConfirm(false);
    setLaunching(true);
    try {
      await onboardingApi.launchCorrection(projectId, analysisId);
      onOpenBase();
    } catch (err) {
      toast.error(getErrorMessage(err));
      void load().catch(() => {});
    } finally {
      setLaunching(false);
    }
  };

  if (latest && isCorrectionActive(latest)) {
    return (
      <div className="obp-arb-entry obp-correction-entry">
        <span>La nouvelle base est en préparation.</span>
        <Button variant="secondary" size="md" onClick={onOpenBase}>Voir l'avancement</Button>
      </div>
    );
  }

  return (
    <div className="obp-correction-entry">
      {latest?.status === 'failed' && (
        <p className="obp-analysis__error" role="status">{correctionFailureMessage(latest.errorCode)}</p>
      )}
      {waiting.length > 0 ? (
        <ActionBarContent
          note={(
            <div role="status">
              {waiting.map(c => <p key={c.id} className="obp-correction-entry__left">{versionCardWaitingMessage(c)}</p>)}
              {left.left > waiting.length && <p className="obp-correction-entry__left">{questions ? requiredLeftLabel(left.left) : blockingLeftLabel(left)}</p>}
            </div>
          )}
        >
          <Button variant="primary" size="md" disabled>Préparer la nouvelle base</Button>
        </ActionBarContent>
      ) : left.left > 0 ? (
        <p className="obp-correction-entry__left" role="status">{questions ? requiredLeftLabel(left.left) : blockingLeftLabel(left)}</p>
      ) : quotaReached ? (
        <p className="obp-muted" role="status">
          Votre organisation a atteint son nombre de préparations ({quota!.max}). Contactez-nous pour en obtenir d'autres.
        </p>
      ) : (
        <ActionBarContent note="Vos fiches sont reprises telles quelles ; seules vos réponses les modifient.">
          {ready ? (
            <>
              <Button variant="secondary" size="md" loading={launching} onClick={() => setConfirm(true)}>Préparer à nouveau</Button>
              <Button variant="primary" size="md" onClick={onOpenReview}>Vérifier la nouvelle base</Button>
            </>
          ) : (
            <Button variant="primary" size="md" loading={launching} onClick={launch}>Préparer la nouvelle base</Button>
          )}
        </ActionBarContent>
      )}
      {left.left > 0 && ready && (
        <p className="obp-muted">
          <button type="button" className="obp-link icon-label" onClick={onOpenReview}>Vérifier la nouvelle base déjà prête<ArrowRight size={16} /></button>
        </p>
      )}

      {confirm && (
        <ConfirmDialog
          title="Préparer à nouveau la nouvelle base ?"
          description="Une nouvelle version sera préparée avec vos réponses actuelles. La vérification de la version actuelle restera consultable, mais ne se modifiera plus."
          confirmLabel="Préparer à nouveau"
          cancelLabel="Annuler"
          variant="primary"
          onConfirm={() => { void launch(); }}
          onCancel={() => setConfirm(false)}
        />
      )}
    </div>
  );
}
