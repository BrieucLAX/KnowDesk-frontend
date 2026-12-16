import React, { useCallback, useState } from 'react';
import { useToast } from '../../../shared/lib/useToast';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { INFO_TO_COMPLETE, publicationApiOf } from '../api/publicationApi';
import { KIND, type ContentKind } from '../lib/contentKinds';
import type { ToCompletePassage } from '../lib/states';
import { setSequenceStatus } from '../lib/sequence';
import { PublishAlert } from '../components/PublishAlert';

interface UseValidationOptions {
  kind?: ContentKind;
  /** Validé ; `next` : « Valider et passer au suivant ». */
  onValidated: (id: string, next: boolean) => void;
  /** De nouveau en relecture, ou changé par quelqu'un d'autre : l'écran se relit. */
  onChanged: (id: string) => void;
}

const codeOf = (err: unknown) => (err as { code?: unknown } | null)?.code;

/**
 * « Valider » et « Remettre en relecture » (KD-75), le même geste pour un article et une FAQ : sans
 * mettre en ligne, sans confirmation, avec la même alerte que « Publier » s'il reste une information à
 * compléter. Les refus du back (« … vient d'être validé par Camille R. ») sont dits tels quels.
 */
export function useValidation({ kind = 'article', onValidated, onChanged }: UseValidationOptions) {
  const toast = useToast();
  const [working, setWorking] = useState<'validate' | 'next' | 'return' | null>(null);
  const [alert, setAlert] = useState<{ id: string; title: string; next: boolean; passages: ToCompletePassage[]; isPublic: boolean } | null>(null);

  const refused = useCallback((id: string, err: unknown) => {
    setAlert(null);
    toast.error(getErrorMessage(err));
    const k = KIND[kind];
    if ([k.alreadyValidated, k.alreadyPublished, k.stateChanged].includes(codeOf(err) as string)) onChanged(id);
  }, [kind, onChanged, toast]);

  const validate = useCallback(async (target: { id: string; title: string }, opts: { next?: boolean; accept?: boolean } = {}) => {
    const next = opts.next === true;
    setWorking(next ? 'next' : 'validate');
    try {
      await publicationApiOf(kind).validate(target.id, opts.accept === true);
      setAlert(null);
      setSequenceStatus(target.id, 'validated', kind);
      toast.success(next ? `${KIND[kind].validated} : « ${target.title} »` : `${KIND[kind].validated}.`);
      onValidated(target.id, next);
    } catch (err) {
      if (codeOf(err) !== INFO_TO_COMPLETE) refused(target.id, err);
      else try { setAlert({ ...target, next, ...await publicationApiOf(kind).toComplete(target.id) }); } catch (e) { toast.error(getErrorMessage(e)); }
    } finally {
      setWorking(null);
    }
  }, [kind, onValidated, refused, toast]);

  const returnToReview = useCallback(async (id: string) => {
    setWorking('return');
    try {
      await publicationApiOf(kind).returnToReview(id);
      setSequenceStatus(id, 'in_review', kind);
      toast.success(KIND[kind].returned);
      onChanged(id);
    } catch (err) {
      refused(id, err);
    } finally {
      setWorking(null);
    }
  }, [kind, onChanged, refused, toast]);

  const alertDialog = alert && (
    <PublishAlert
      kind={kind} action="validate" passages={alert.passages} isPublic={alert.isPublic} loading={working !== null}
      onBack={() => setAlert(null)}
      onConfirm={() => { void validate(alert, { next: alert.next, accept: true }); }}
    />
  );
  return { validate, returnToReview, working, alertDialog };
}
