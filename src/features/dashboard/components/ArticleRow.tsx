import React from 'react';
import { ArticleStatusBadge } from '../../articles/components/ReviewMarks';
import { STATE_LABEL } from '../../articles/lib/states';
import { formatRelative } from '../../../shared/lib/formatDate';
import type { RecentArticle } from '../types';

interface ArticleRowProps {
  article:  RecentArticle;
  onClick:  (id: string) => void;
}

export function ArticleRow({ article, onClick }: ArticleRowProps) {
  return (
    <li
      className="article-row"
      role="button"
      tabIndex={0}
      onClick={() => onClick(article.id)}
      onKeyDown={e => e.key === 'Enter' && onClick(article.id)}
      aria-label={`${article.title}, ${STATE_LABEL[article.status]}, version ${article.version}`}
    >
      <div className="article-row__main">
        <span className="article-row__title">{article.title}</span>
        <span className="article-row__meta">
          {article.category} · v{article.version} · {article.authorName}
        </span>
        {article.tags && article.tags.length > 0 && (
          <div className="article-row__tags">
            {article.tags.map(tag => (
              <span key={tag} className="chip chip--readonly">{tag}</span>
            ))}
          </div>
        )}
      </div>
      <div className="article-row__right">
        <ArticleStatusBadge status={article.status} />
        <time
          className="article-row__time"
          dateTime={article.updatedAt}
          title={new Date(article.updatedAt).toLocaleString('fr-FR')}
        >
          {formatRelative(article.updatedAt)}
        </time>
      </div>
    </li>
  );
}
