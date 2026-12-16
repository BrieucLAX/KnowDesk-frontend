import { Bot } from 'lucide-react';
import { Badge } from '../../../shared/components/ui/StatusBadge';
import type { ArticleStatus } from '../types';
import {
  MCP_CORRECTION_HOWTO, MCP_CORRECTION_SOURCE_GONE, MCP_DRAFT_REVIEW, mcpDraftBadge, mcpDraftOrigin, mcpDraftTitle,
  type McpDraftTrace,
} from '../lib/mcpDraft';
import { isUnpublished } from '../lib/states';
import './review.css';

/**
 * Trace d'un brouillon créé par un assistant IA (KD-45). Pas la prune d'`Origin.tsx` : ce n'est
 * pas KnowDesk qui l'a préparé, c'est l'assistant du membre.
 */

/** Pastille d'une ligne de la liste : « Créé par Claude » ; rien pour un article créé dans l'app. */
export function McpDraftBadge({ trace }: { trace?: McpDraftTrace | null }) {
  if (!trace) return null;
  return <Badge tone="info">{mcpDraftBadge(trace)}</Badge>;
}

/**
 * En haut de l'article : qui l'a fait créer, quand, depuis quelle application ; pour une
 * correction, l'article publié corrigé (inchangé) et comment appliquer la correction.
 */
export function McpDraftNote({ trace, status, onOpenArticle }: {
  trace?: McpDraftTrace | null;
  status: ArticleStatus;
  onOpenArticle?: (articleId: string) => void;
}) {
  if (!trace) return null;
  const draft = isUnpublished(status);
  const source = trace.sourceArticle;
  return (
    <div className="mcp-draft-note" role="note" aria-label={mcpDraftTitle(trace)}>
      <p className="mcp-draft-note__title"><Bot size={16} aria-hidden="true" />{mcpDraftTitle(trace)}</p>
      <p className="mcp-draft-note__text">{mcpDraftOrigin(trace)}</p>
      {trace.isCorrection && (
        source ? (
          <p className="mcp-draft-note__text">
            Corrige l'article publié{' '}:{' '}
            {onOpenArticle
              ? <button type="button" className="mcp-draft-note__link" onClick={() => onOpenArticle(source.id)}>« {source.title} »</button>
              : <a className="mcp-draft-note__link" href={`/articles/${source.id}`}>« {source.title} »</a>}
          </p>
        ) : <p className="mcp-draft-note__text">{MCP_CORRECTION_SOURCE_GONE}</p>
      )}
      {draft && <p className="mcp-draft-note__text">{trace.isCorrection && source ? MCP_CORRECTION_HOWTO : MCP_DRAFT_REVIEW}</p>}
    </div>
  );
}
