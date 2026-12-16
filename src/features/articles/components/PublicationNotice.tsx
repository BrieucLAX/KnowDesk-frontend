import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { useToast } from '../../../shared/lib/useToast';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { publicationApiOf } from '../api/publicationApi';
import { KIND } from '../lib/contentKinds';
import { usePublicationNotice } from '../lib/publicationNotice';
import { setSequenceStatus } from '../lib/sequence';
import { STATE_LABEL } from '../lib/states';
import './publication.css';

/** « Article publié · Annuler » (KD-74, maquette 12b), sur la liste, l'article publié et le suivant ; « FAQ publiée » de même. */
export function PublicationNotice({ currentArticleId }: { currentArticleId?: string }) {
  const toast = useToast();
  const { notice, hold, clear, setUndone } = usePublicationNotice();
  const [undoing, setUndoing] = useState(false);
  if (!notice) return null;
  const kind = notice.kind ?? 'article';

  const undo = async () => {
    hold();
    setUndoing(true);
    try {
      const article = await publicationApiOf(kind).undo(notice.articleId, notice.publicationId);
      setSequenceStatus(notice.articleId, article.status, kind);
      setUndone(notice.articleId, article.status);
      toast.success(KIND[kind].undone(STATE_LABEL[article.status]));
    } catch (err) {
      // Refusé (modifié entre-temps, délai passé) : le back dit pourquoi, l'article reste publié.
      toast.error(getErrorMessage(err));
    } finally {
      setUndoing(false);
      clear();
    }
  };

  return (
    <div className="publication-notice" role="status">
      <span className="publication-notice__text">
        <Check size={20} aria-hidden="true" />
        {notice.articleId === currentArticleId ? KIND[kind].published : <>{KIND[kind].published} : « {notice.title} »</>}
      </span>
      <button type="button" className="publication-notice__undo" onClick={() => { void undo(); }} disabled={undoing}>Annuler</button>
    </div>
  );
}
