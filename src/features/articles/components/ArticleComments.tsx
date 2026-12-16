import React, { useEffect, useId, useState } from 'react';
import { Button } from '../../../shared/components/ui/Button';
import { useToast } from '../../../shared/lib/useToast';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { formatFull } from '../../../shared/lib/formatDate';
import { reviewApi, type ArticleComment } from '../api/reviewApi';
import './review.css';

export const COMMENT_REQUIRED = 'Écrivez votre commentaire.';

/**
 * Commentaires d'un article (lot 5b, US 6.2) : relecteurs et chargé qualité ; le chargé qualité est
 * prévenu par e-mail à chaque commentaire (par le back). Un texte vide est refusé sans appel.
 */
export function ArticleComments({ articleId, count, onAdded }: {
  articleId: string;
  /** Le nombre rendu avec l'article ; à 0, rien à demander au back. */
  count?: number;
  onAdded?: () => void;
}) {
  const toast = useToast();
  const inputId = useId();
  const [comments, setComments] = useState<ArticleComment[] | null>(null);
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (count === 0) { setComments(c => c ?? []); return; }
    let alive = true;
    reviewApi.listComments(articleId)
      .then(c => { if (alive) setComments(c); })
      .catch(() => { if (alive) setComments([]); });
    return () => { alive = false; };
  }, [articleId, count]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (body.trim() === '') { setError(COMMENT_REQUIRED); return; }
    setSending(true);
    try {
      setComments(await reviewApi.addComment(articleId, body.trim()));
      setBody('');
      setError(null);
      onAdded?.();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="article-comments" aria-labelledby={`${inputId}-title`}>
      <h2 id={`${inputId}-title`} className="article-comments__title">Commentaires</h2>
      {comments !== null && comments.length === 0 && <p className="article-comments__empty">Aucun commentaire pour l'instant.</p>}
      {comments !== null && comments.length > 0 && (
        <ul className="article-comments__list">
          {comments.map(c => (
            <li key={c.id} className="article-comments__item">
              <p className="article-comments__meta">{c.authorName} · <time dateTime={c.createdAt}>{formatFull(c.createdAt)}</time></p>
              <p className="article-comments__body">{c.body}</p>
            </li>
          ))}
        </ul>
      )}
      <form className="article-comments__form" onSubmit={submit} noValidate>
        <label htmlFor={inputId} className="sr-only">Votre commentaire</label>
        <textarea
          id={inputId} className="article-comments__input" value={body} maxLength={5000}
          placeholder="Votre commentaire sur cet article…"
          aria-invalid={error !== null} aria-describedby={error ? `${inputId}-error` : undefined}
          onChange={e => { setBody(e.target.value); setError(null); }}
        />
        {error && <p id={`${inputId}-error`} className="article-comments__error" role="alert">{error}</p>}
        <div className="article-comments__actions">
          <Button type="submit" variant="primary" size="md" loading={sending}>Commenter</Button>
        </div>
      </form>
    </section>
  );
}
