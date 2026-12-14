import { useState } from 'react';
import { Modal } from '../../../shared/components/ui/Modal';
import { Button } from '../../../shared/components/ui/Button';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { reportsApi } from '../api/reportsApi';
import { MESSAGE_MAX, othersLabel } from '../lib/texts';
import { ArticlePicker } from './ArticlePicker';

/** Ce que la fenêtre lit d'une demande (KD-48, puis le détail de KD-58). */
export interface Closable {
  id:               string;
  article:          { id: string; title: string; published: boolean } | null;
  customerQuestion: string | null;
  /** Autres demandes ouvertes sur le même article. */
  othersOpen:       number;
}

interface CloseReportDialogProps {
  report:   Closable;
  /** « Traiter », ou « Clôturer sans suite » : message obligatoire, pas d'article corrigé. */
  action:   'resolve' | 'dismiss';
  onClose:  () => void;
  /** Fermé, avec le nombre de signalements concernés. */
  onDone:   (closed: number) => void;
}

export function CloseReportDialog({ report, action, onClose, onDone }: CloseReportDialogProps) {
  const dismiss = action === 'dismiss';
  const [message, setMessage] = useState('');
  // Par défaut l'article signalé, s'il est encore publié.
  const [article, setArticle] = useState(report.article?.published ? { id: report.article.id, title: report.article.title } : null);
  const [others, setOthers] = useState(false);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving) return;
    const text = message.trim();
    if (dismiss && !text) { setMissing(true); return; }
    setError(null);
    setSaving(true);
    try {
      const { closed } = dismiss
        ? await reportsApi.dismiss(report.id, { message: text, applyToOthers: others })
        : await reportsApi.resolve(report.id, { ...(text && { message: text }), correctedArticleId: article?.id ?? null, applyToOthers: others });
      onDone(closed);
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Modal
      title={dismiss ? 'Clôturer sans suite' : 'Traiter le signalement'} onClose={onClose} closeOnBackdrop={false}
      asForm onSubmit={() => { void save(); }}
      footer={(
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>Annuler</Button>
          <Button type="submit" variant="primary" loading={saving}>{dismiss ? 'Clôturer sans suite' : 'Traiter'}</Button>
        </>
      )}
    >
      <div className="report-form">
        <p className="report-form__article">{report.article?.title ?? report.customerQuestion ?? 'Article supprimé'}</p>
        <div className="field">
          <label htmlFor="report-message" className="field-label">
            {dismiss ? 'Message au conseiller' : 'Message au conseiller (facultatif)'}
          </label>
          <textarea
            id="report-message" className={`field-input${missing ? ' field-input--error' : ''}`} rows={4} maxLength={MESSAGE_MAX}
            aria-invalid={missing} aria-describedby={missing ? 'report-message-error' : undefined}
            value={message} onChange={e => { setMessage(e.target.value); setMissing(false); }}
          />
          {missing && <p id="report-message-error" className="field-error" role="alert">Écrivez un message au conseiller.</p>}
        </div>
        {!dismiss && <ArticlePicker value={article} onChange={setArticle} />}
        {report.othersOpen > 0 && (
          <label className="report-form__others">
            <input type="checkbox" checked={others} onChange={e => setOthers(e.target.checked)} />
            {othersLabel(report.othersOpen)}
          </label>
        )}
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
