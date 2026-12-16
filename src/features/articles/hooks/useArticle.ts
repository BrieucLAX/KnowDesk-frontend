import { useReducer, useEffect, useCallback } from 'react';
import { apiClient }   from '../../../shared/lib/apiClient';
import type { Article } from '../types';
import { readReview } from '../api/reviewApi';
import { takePrefetched } from '../api/publicationApi';
import { readEssentiel } from '../lib/essentiel';
import { readMcpDraft } from '../lib/mcpDraft';
import { readMissing, readPassages, readStateMark } from '../lib/states';
import type { AsyncState } from '../../../shared/types';

type State  = AsyncState<Article>;
type Action =
  | { type: 'LOADING' }
  | { type: 'SUCCESS'; data: Article }
  | { type: 'ERROR';   message: string };

function reducer(_: State, action: Action): State {
  switch (action.type) {
    case 'LOADING': return { status: 'loading' };
    case 'SUCCESS': return { status: 'success', data: action.data };
    case 'ERROR':   return { status: 'error',   message: action.message };
  }
}

function adaptArticle(raw: any): Article {
  return {
    ...raw,
    // Extraire le HTML du JSONB content
    content: typeof raw.content === 'object' && raw.content !== null
      ? (raw.content.html ?? raw.content.text ?? JSON.stringify(raw.content))
      : (raw.content ?? ''),
    // Normaliser les champs de nom
    authorName:   raw.author_email ?? raw.authorName ?? '',
    updatedAt:    raw.updated_at ?? raw.updatedAt ?? '',
    stateMark:    readStateMark(raw.stateMark),
    categoryName: raw.category_name ?? raw.categoryName ?? '',
    faqs:         raw.faqs     ?? [],
    versions:     raw.versions ?? [],
    review:       readReview(raw.review),
    essentiel:    readEssentiel(raw.essentiel),
    mcpDraft:     readMcpDraft(raw.mcpDraft),
    missing:      readMissing(raw.missing),
    toComplete:   readPassages(raw.toComplete),
  };
}

export function useArticle(articleId: string | undefined) {
  const [state, dispatch] = useReducer(reducer, { status: 'idle' });

  /** `silent` : relu après un changement d'état, sans écran de chargement (ni saut de page). */
  const load = useCallback(async (id: string, silent = false) => {
    if (!silent) dispatch({ type: 'LOADING' });
    try {
      const raw = (silent ? null : takePrefetched(id)) ?? await apiClient.get<any>(`/articles/${id}`);
      dispatch({ type: 'SUCCESS', data: adaptArticle(raw) });
    } catch (err) {
      dispatch({
        type:    'ERROR',
        message: err instanceof Error ? err.message : 'Article introuvable.',
      });
    }
  }, []);

  useEffect(() => {
    if (articleId) load(articleId);
  }, [articleId, load]);

  const reload = useCallback(() => { if (articleId) void load(articleId); }, [articleId, load]);
  const refresh = useCallback(() => { if (articleId) void load(articleId, true); }, [articleId, load]);
  return { state, reload, refresh };
}
