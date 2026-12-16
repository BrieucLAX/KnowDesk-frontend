import { useEffect, useState } from 'react';
import { apiClient } from '../../../shared/lib/apiClient';
import type { ArticleVersion } from '../types';

interface RawVersion { version: number; summary: string | null; created_at: string; author_email: string | null }

/**
 * Les versions passées d'un article, de la plus récente à la plus ancienne. `GET /articles/:id` ne les
 * rend pas : elles ont leur route. Relues quand l'article change de version (restauration).
 */
export function useArticleHistory(articleId: string, currentVersion: number | null, enabled: boolean): ArticleVersion[] {
  const [versions, setVersions] = useState<ArticleVersion[]>([]);

  useEffect(() => {
    // Version 1 : jamais publié depuis sa création, aucune version gardée.
    if (!enabled || currentVersion === null || currentVersion <= 1) { setVersions([]); return; }
    let current = true;
    apiClient.get<RawVersion[]>(`/articles/${articleId}/versions`)
      .then(rows => {
        if (current) setVersions(rows.map(v => ({ version: v.version, updatedAt: v.created_at, authorName: v.author_email ?? '', summary: v.summary ?? undefined })));
      })
      // Un complément de la page : sans lui, l'article se lit quand même.
      .catch(() => { if (current) setVersions([]); });
    return () => { current = false; };
  }, [articleId, currentVersion, enabled]);

  return versions;
}
