import { publicationApiOf } from '../api/publicationApi';
import type { ContentKind, Goal } from './contentKinds';
import { candidatesAfter, setSequenceStatus } from './sequence';

/**
 * Le prochain contenu à publier, ou à valider (`goal`), du même type, ou null s'il n'en reste aucun. Chaque candidat est relu
 * au back : validé, publié, archivé, supprimé ou renvoyé en brouillon par quelqu'un d'autre, on passe au suivant.
 */
export async function nextToPublish(id: string, kind: ContentKind = 'article', goal: Goal = 'publish'): Promise<string | null> {
  for (const candidate of candidatesAfter(id, kind, goal)) {
    try {
      const current = await publicationApiOf(kind).prefetch(candidate);
      setSequenceStatus(candidate, current, kind);
      if (current === 'in_review' || (goal === 'publish' && current === 'validated')) return candidate;
    } catch { setSequenceStatus(candidate, 'archived', kind); }
  }
  return null;
}
