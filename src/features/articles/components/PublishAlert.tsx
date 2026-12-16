import React from 'react';
import { Modal } from '../../../shared/components/ui/Modal';
import { Button } from '../../../shared/components/ui/Button';
import { KIND, type ContentKind } from '../lib/contentKinds';
import type { ToCompletePassage } from '../lib/states';
import './publication.css';

interface PublishAlertProps {
  kind:      ContentKind;
  /** « Publier quand même » ou « Valider quand même ». */
  action?:   'publish' | 'validate';
  passages:  ToCompletePassage[];
  /** Visible des clients aussi (« Public »), ou des conseillers seulement. */
  isPublic:  boolean;
  loading:   boolean;
  onBack:    () => void;
  onConfirm: () => void;
}

/** Ce qui reste à compléter, avant de publier ou de valider (KD-74, KD-75, maquette 12c) : le passage, et qui verra l'article. */
export function PublishAlert({ kind, action = 'publish', passages, isPublic, loading, onBack, onConfirm }: PublishAlertProps) {
  const many = passages.length > 1;
  return (
    <Modal
      title={many ? `Il reste ${passages.length} informations à compléter` : 'Il reste une information à compléter'}
      onClose={onBack} showCloseButton={false} closeOnBackdrop={!loading} closeOnEscape={!loading}
      footer={(
        <>
          <Button variant="secondary" size="md" loading={loading} onClick={onConfirm}>{action === 'validate' ? 'Valider' : 'Publier'} quand même</Button>
          <Button variant="primary" size="md" disabled={loading} onClick={onBack} autoFocus>{KIND[kind].backTo}</Button>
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
        {KIND[kind].willBeVisible} par vos conseillers{isPublic ? ' et par vos clients' : ''} dès sa publication.
      </p>
    </Modal>
  );
}
