import React, { useEffect, useState } from 'react';
import { publicationApi, type TimelineEntry } from '../api/publicationApi';
import { changedLabel } from '../lib/states';
import './publication.css';

const WHEN = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** « Publié sans validation par Sophie Martin ». */
export function timelineText(e: TimelineEntry): string {
  switch (e.type) {
    case 'created':        return `Créé par ${e.by}`;
    case 'sent_to_review': return `Envoyé en relecture par ${e.by}`;
    case 'validated':      return `Validé par ${e.by}`;
    case 'returned_to_review': {
      const what = changedLabel(e.changed);
      return `Remis en relecture par ${e.by}${e.reason === 'modification' ? ` : modifié après la validation${what ? ` (${what})` : ''}` : e.reason === 'publication_relecture' ? ' : nouvelle base envoyée en relecture' : ''}`;
    }
    case 'published':      return e.republished ? `Modifications publiées par ${e.by}` : `${e.withoutValidation ? 'Publié sans validation' : 'Publié'} par ${e.by}`;
    case 'unpublished':    return e.reason === 'annulation' ? `Publication annulée par ${e.by}`
      : e.reason === 'publication_relecture' ? `Repassé en relecture par ${e.by}` : `Retiré de la publication par ${e.by}`;
    case 'restored':       return `Ancienne version restaurée par ${e.by}`;
    case 'archived':       return `Archivé par ${e.by}`;
    case 'unarchived':     return `Désarchivé par ${e.by}`;
    case 'verified':       return `Vérifié par ${e.by}, pendant l'onboarding`;
  }
}

/** L'historique des états : qui, quoi, quand (KD-80). Un échec ne montre rien : la page reste lisible. */
export function ArticleTimeline({ articleId, version }: { articleId: string; /** Relu quand l'article change d'état. */ version: string }) {
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  useEffect(() => {
    let alive = true;
    publicationApi.history(articleId).then(e => { if (alive) setEntries(Array.isArray(e) ? e : []); }).catch(() => {});
    return () => { alive = false; };
  }, [articleId, version]);
  if (entries.length === 0) return null;
  return (
    <section className="article-timeline" aria-labelledby="article-timeline-title">
      <h2 id="article-timeline-title" className="article-timeline__title">Historique</h2>
      <ul className="article-timeline__list">
        {entries.map(e => (
          <li key={e.id}>
            <strong>{timelineText(e)}</strong>
            <time dateTime={e.at}>{WHEN.format(new Date(e.at))}</time>
          </li>
        ))}
      </ul>
    </section>
  );
}
