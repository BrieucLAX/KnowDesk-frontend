import { useState } from 'react';
import { Modal } from '../../../shared/components/ui/Modal';
import { Button } from '../../../shared/components/ui/Button';
import { ApiError } from '../../../shared/lib/apiClient';
import { useToast } from '../../../shared/lib/useToast';
import { reportsApi } from '../api/reportsApi';
import { COMMENT_MAX, PROBLEMS, REPORT_TEXT } from '../lib/texts';
import type { ArticleProblem } from '../types';
import '../reports.css';

interface ReportDialogProps {
  article: { id: string; title: string; version: number };
  onClose: () => void;
}

/** KD-37 : signaler un problème sur un article, avec les textes et les règles de l'extension. */
export function ReportDialog({ article, onClose }: ReportDialogProps) {
  const toast = useToast();
  const [type, setType] = useState<ArticleProblem | null>(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (sending) return;
    if (!type) { setError(REPORT_TEXT.noType); return; }
    setError(null);
    setSending(true);
    try {
      const text = comment.trim();
      await reportsApi.reportArticle({ type, articleId: article.id, articleVersion: article.version, ...(text && { comment: text }) });
      toast.success(REPORT_TEXT.sent);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 404 ? REPORT_TEXT.gone : REPORT_TEXT.notSent);
      setSending(false);
    }
  };

  return (
    <Modal
      title="Signaler un problème" onClose={onClose} closeOnBackdrop={false} asForm onSubmit={() => { void send(); }}
      footer={(
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={sending}>Annuler</Button>
          <Button type="submit" variant="primary" loading={sending}>Envoyer le signalement</Button>
        </>
      )}
    >
      <div className="report-form">
        <p className="report-form__article">{article.title}</p>
        <fieldset className="report-form__types">
          <legend className="field-label">Quel est le problème ?</legend>
          {PROBLEMS.map(p => (
            <label key={p.id} className="report-form__type">
              <input type="radio" name="report-type" value={p.id} checked={type === p.id} onChange={() => { setType(p.id); setError(null); }} />
              {p.label}
            </label>
          ))}
        </fieldset>
        <div className="field">
          <label htmlFor="report-comment" className="field-label">Commentaire (facultatif)</label>
          <textarea
            id="report-comment" className="field-input" rows={4} maxLength={COMMENT_MAX}
            aria-describedby="report-named" value={comment} onChange={e => setComment(e.target.value)}
          />
          <p id="report-named" className="field-helper">{REPORT_TEXT.named}</p>
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
