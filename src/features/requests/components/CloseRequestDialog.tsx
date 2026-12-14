import { useState } from 'react';
import { Alert } from '../../../shared/components/ui/Alert';
import { Button } from '../../../shared/components/ui/Button';
import { Modal } from '../../../shared/components/ui/Modal';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { requestsApi } from '../api/requestsApi';
import { CLOSE_MESSAGE_MAX, CLOSE_REASONS, MESSAGE_REQUIRED } from '../lib/texts';
import type { CloseReason, RequestDetail } from '../types';

interface CloseRequestDialogProps {
  request: RequestDetail;
  title:   string;
  onClose: () => void;
  onDone:  () => void;
}

/** KD-61 : « Clôturer sans modifier l'article » (maquette 5c). */
export function CloseRequestDialog({ request: d, title, onClose, onDone }: CloseRequestDialogProps) {
  const [reason, setReason] = useState<CloseReason | null>(null);
  const [message, setMessage] = useState('');
  const [missing, setMissing] = useState<{ reason?: boolean; message?: boolean }>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const author = d.author?.name ?? 'le conseiller';

  const save = async () => {
    if (saving) return;
    const text = message.trim();
    const gaps = { reason: !reason, message: !text };
    setMissing(gaps);
    if (gaps.reason || gaps.message) return;
    setError(null);
    setSaving(true);
    try {
      await requestsApi.close(d.id, reason!, text);
      onDone();
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Clôturer sans modifier l'article" onClose={onClose} closeOnBackdrop={false}
      asForm onSubmit={() => { void save(); }}
      footer={(
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>Annuler</Button>
          <Button type="submit" variant="primary" loading={saving}>Clôturer la demande</Button>
        </>
      )}
    >
      <div className="close-request">
        <p className="close-request__subtitle">{title} · signalée par {d.author?.name ?? 'un compte supprimé'}</p>
        <fieldset className="close-request__reasons" aria-describedby={missing.reason ? 'close-reason-error' : undefined}>
          <legend className="field-label">Motif</legend>
          {CLOSE_REASONS.map(r => (
            <label key={r.id} className="close-request__reason">
              <input type="radio" name="close-reason" value={r.id} checked={reason === r.id} onChange={() => { setReason(r.id); setMissing(m => ({ ...m, reason: false })); }} />
              <span>
                <span className="close-request__reason-label">{r.label}</span>
                <span className="close-request__reason-help">{r.help}</span>
              </span>
            </label>
          ))}
          {missing.reason && <p id="close-reason-error" className="field-error" role="alert">Choisissez un motif.</p>}
        </fieldset>
        <div className="field">
          <label htmlFor="close-message" className="field-label">
            {d.fromAdvisor ? `Message pour ${author} · obligatoire` : 'Message (gardé dans la demande)'}
          </label>
          <textarea
            id="close-message" className={`field-input${missing.message ? ' field-input--error' : ''}`} rows={4} maxLength={CLOSE_MESSAGE_MAX}
            aria-invalid={missing.message} aria-describedby={missing.message ? 'close-message-error' : d.fromAdvisor ? 'close-message-help' : undefined}
            value={message} onChange={e => { setMessage(e.target.value); setMissing(m => ({ ...m, message: false })); }}
          />
          {missing.message
            ? <p id="close-message-error" className="field-error" role="alert">{MESSAGE_REQUIRED}</p>
            : d.fromAdvisor && <p id="close-message-help" className="field-helper">Le conseiller le recevra dans son extension.</p>}
        </div>
        <Alert tone="warning"><p>Une demande clôturée ne peut plus être rouverte.</p></Alert>
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
