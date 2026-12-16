import React from 'react';
import { Modal } from '../../../shared/components/ui/Modal';
import { Button } from '../../../shared/components/ui/Button';
import type { ToCompletePassage } from '../lib/states';
import './publication.css';

interface PublishAlertProps {
  passages:  ToCompletePassage[];
  /** Visible des clients aussi (« Public »), ou des conseillers seulement. */
  isPublic:  boolean;
  loading:   boolean;
  onBack:    () => void;
  onPublish: () => void;
}

/** Ce qui reste à compléter, avant de publier (KD-74, maquette 12c) : le passage, et qui verra l'article. */
export function PublishAlert({ passages, isPublic, loading, onBack, onPublish }: PublishAlertProps) {
  const many = passages.length > 1;
  return (
    <Modal
      title={many ? `Il reste ${passages.length} informations à compléter` : 'Il reste une information à compléter'}
      onClose={onBack} showCloseButton={false} closeOnBackdrop={!loading} closeOnEscape={!loading}
      footer={(
        <>
          <Button variant="secondary" size="md" loading={loading} onClick={onPublish}>Publier quand même</Button>
          <Button variant="primary" size="md" disabled={loading} onClick={onBack} autoFocus>Revenir à l'article</Button>
        </>
      )}
    >
      <ul className="publish-alert__passages">
        {passages.map((p, i) => (
          <li key={i} className="publish-alert__passage">
            {p.section && <strong className="publish-alert__section">Dans « {p.section} »</strong>}
            <span>{p.text}</span>
          </li>
        ))}
      </ul>
      <p className="publish-alert__who">
        Cet article sera visible par vos conseillers{isPublic ? ' et par vos clients' : ''} dès sa publication.
      </p>
    </Modal>
  );
}
