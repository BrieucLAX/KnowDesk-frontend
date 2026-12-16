import React, { useCallback, useState } from 'react';
import { useToast } from '../../../shared/lib/useToast';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import type { ArticleStatus } from '../types';
import { ALREADY_PUBLISHED, INFO_TO_COMPLETE, publicationApi, type PublishedArticle } from '../api/publicationApi';
import type { ToCompletePassage } from '../lib/states';
import { setSequenceStatus } from '../lib/sequence';
import { usePublicationNotice } from '../lib/publicationNotice';
import { PublishAlert } from '../components/PublishAlert';

export interface PublishTarget { id: string; title: string; status: ArticleStatus }

interface UsePublishOptions {
  /** L'article est en ligne ; `next` : « Publier et passer au suivant ». */
  onPublished: (article: PublishedArticle, next: boolean) => void;
  /** Publié ou archivé par quelqu'un d'autre : l'écran se relit. */
  onStale?: () => void;
}

const codeOf = (err: unknown) => (err as { code?: unknown } | null)?.code;

/**
 * Publier sans modifier (KD-74), le même geste sur la page de lecture, dans le menu de la liste et
 * dans l'éditeur : pas de confirmation, une alerte seulement s'il reste une information à compléter,
 * puis « Article publié · Annuler ». Les refus du back sont dits tels quels.
 */
export function usePublish({ onPublished, onStale }: UsePublishOptions) {
  const toast = useToast();
  const [publishing, setPublishing] = useState<'publish' | 'next' | null>(null);
  const [alert, setAlert] = useState<{ target: PublishTarget; next: boolean; summary?: string; passages: ToCompletePassage[]; isPublic: boolean } | null>(null);

  const publish = useCallback(async (target: PublishTarget, opts: { next?: boolean; accept?: boolean; summary?: string } = {}) => {
    const next = opts.next === true;
    setPublishing(next ? 'next' : 'publish');
    try {
      const article = await publicationApi.publish(target.id, target.status, opts.accept === true, opts.summary);
      setAlert(null);
      setSequenceStatus(target.id, 'published');
      if (article.publication) {
        usePublicationNotice.getState().show({
          articleId: target.id, title: article.title ?? target.title, publicationId: article.publication.id, previousStatus: article.publication.previousStatus,
        });
      }
      onPublished(article, next);
    } catch (err) {
      if (codeOf(err) === INFO_TO_COMPLETE) {
        try { setAlert({ target, next, summary: opts.summary, ...await publicationApi.toComplete(target.id) }); } catch (e) { toast.error(getErrorMessage(e)); }
      } else {
        setAlert(null);
        toast.error(getErrorMessage(err));
        if (codeOf(err) === ALREADY_PUBLISHED || codeOf(err) === 'ARTICLE_STATE_CHANGED') onStale?.();
      }
    } finally {
      setPublishing(null);
    }
  }, [onPublished, onStale, toast]);

  const alertDialog = alert && (
    <PublishAlert
      passages={alert.passages} isPublic={alert.isPublic} loading={publishing !== null}
      onBack={() => setAlert(null)}
      onPublish={() => { void publish(alert.target, { next: alert.next, accept: true, summary: alert.summary }); }}
    />
  );
  return { publish, publishing, alertDialog };
}

/** « Envoyer en relecture » ; rend l'article, ou null si le back refuse (il dit ce qui manque). */
export function useSendToReview() {
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const send = useCallback(async (id: string): Promise<PublishedArticle | null> => {
    setSending(true);
    try {
      const article = await publicationApi.sendToReview(id);
      setSequenceStatus(id, 'in_review');
      toast.success('Article envoyé en relecture.');
      return article;
    } catch (err) {
      toast.error(getErrorMessage(err));
      return null;
    } finally { setSending(false); }
  }, [toast]);
  return { send, sending };
}
