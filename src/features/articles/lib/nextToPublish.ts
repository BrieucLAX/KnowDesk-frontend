import { publicationApiOf } from '../api/publicationApi';
import type { ContentKind } from './contentKinds';
import { candidatesAfter, setSequenceStatus } from './sequence';

/**
 * Le prochain contenu à publier, du même type, ou null s'il n'en reste aucun. Chaque candidat est relu
 * au back : publié, archivé, supprimé ou renvoyé en brouillon par quelqu'un d'autre, on passe au suivant.
 */
export async function nextToPublish(id: string, kind: ContentKind = 'article'): Promise<string | null> {
  for (const candidate of candidatesAfter(id, kind)) {
    try {
      const current = await publicationApiOf(kind).prefetch(candidate);
      setSequenceStatus(candidate, current, kind);
      if (current === 'in_review' || current === 'validated') return candidate;
    } catch { setSequenceStatus(candidate, 'archived', kind); }
  }
  return null;
}
