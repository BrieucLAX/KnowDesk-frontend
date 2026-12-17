import React, { useEffect, useState } from 'react';
import { Alert } from '../../../shared/components/ui/Alert';
import { Modal } from '../../../shared/components/ui/Modal';
import { Button } from '../../../shared/components/ui/Button';
import { failedHint, failedTitle, resultText } from '../../onboardingProjects/lib/ending';
import { onboardingResult } from '../lib/onboardingResult';
import './publication.css';

/**
 * À l'arrivée sur Articles après « Les publier maintenant » : le résultat, en haut de la page tant qu'on y
 * reste ; ce qui n'est pas parti est nommé d'abord, dans une fenêtre.
 */
export function OnboardingResultMessage() {
  const [result] = useState(onboardingResult.peek);
  const [closed, setClosed] = useState(false);
  useEffect(() => { onboardingResult.clear(); }, []);
  if (!result) return null;
  const text = resultText(result, result.tally);
  const { failed } = result;
  return (
    <>
      <Alert tone={failed.length > 0 ? 'warning' : 'success'} className="onboarding-result">
        {text}{failed.length > 0 && ` ${failedTitle(failed.length)}.`}
      </Alert>
      {failed.length > 0 && !closed && (
        <Modal title={failedTitle(failed.length)} size="lg" onClose={() => setClosed(true)} showCloseButton={false}
          footer={<Button variant="primary" size="md" onClick={() => setClosed(true)}>Fermer</Button>}>
          <p className="bulk-publish__text">{failedHint(failed.length)}</p>
          <ul className="bulk-publish__failures">
            {failed.map(f => <li key={f.id}><strong>{f.title}</strong><span>{f.message}</span></li>)}
          </ul>
        </Modal>
      )}
    </>
  );
}
