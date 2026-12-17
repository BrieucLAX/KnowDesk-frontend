import { apiClient } from '../../../shared/lib/apiClient';

/**
 * « L'essentiel » d'un article publié (KD-49 ; `docs/essentiel.md` du back). Le back décide de tout
 * (origine, état, raison) ; l'écran ne fait que lire. Un conseiller reçoit `{ text }` seul.
 */
export type EssentielOrigin = 'knowdesk' | 'relu';
export type EssentielState = 'en_attente' | 'affiche' | 'a_revoir' | 'retire' | 'refuse' | 'sans_objet' | 'echec';

export interface Essentiel {
  text:            string | null;
  /** Absents pour un conseiller : le back ne les rend qu'à l'administrateur et au responsable. */
  origin?:         EssentielOrigin;
  state?:          EssentielState;
  reason?:         string | null;
  articleVersion?: number;
  editedBy?:       string | null;
}

export const ESSENTIEL_MAX_CHARS = 600;
export const ESSENTIEL_MAX_SENTENCES = 3;

export const ESSENTIEL_TEXT = {
  title:     'L\'essentiel',
  written:   'Rédigé par KnowDesk à partir du texte de l\'article',
  reviewed:  'Vérifié',
  toReview:  'À revoir',
  toReviewNote: (version?: number) => `L'article a changé depuis cette relecture${version ? ` (version ${version})` : ''}. Vérifiez que le résumé est toujours juste.`,
  pending:   'KnowDesk rédige le résumé de cette version…',
  removed:   'Résumé retiré. KnowDesk en rédigera un à la prochaine publication de l\'article.',
  none:      (reason?: string | null) => `Pas de résumé${reason ? ` : ${reason}` : ''}.`,
  help:      '3 phrases au plus. Vos conseillers le lisent en haut de l\'article, dans l\'extension.',
  confirmRemove: 'Retirer le résumé ?',
  confirmRemoveText: 'Vos conseillers ne le verront plus. KnowDesk n\'en rédigera pas d\'autre avant la prochaine publication de l\'article.',
} as const;

/** Les phrases d'un texte, comme le back les compte (« . », « ! », « ? », « … » suivis d'un blanc). */
export function sentenceCount(text: string): number {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!t) return 0;
  return t.split(/(?<=[.!?…])\s+/).filter(s => /[\p{L}\d]/u.test(s) && !/^\d{1,2}\.$/.test(s)).length;
}

/** Le résumé est-il affiché aux conseillers ? */
export const isShown = (e: Essentiel | null | undefined) =>
  Boolean(e?.text) && (e?.state === undefined || e.state === 'affiche' || e.state === 'a_revoir');

export function readEssentiel(raw: unknown): Essentiel | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  return {
    text: typeof r.text === 'string' ? r.text : null,
    ...(typeof r.origin === 'string' && { origin: r.origin as EssentielOrigin }),
    ...(typeof r.state === 'string' && { state: r.state as EssentielState }),
    ...('reason' in r && { reason: (r.reason as string | null) ?? null }),
    ...(typeof r.articleVersion === 'number' && { articleVersion: r.articleVersion }),
    ...('editedBy' in r && { editedBy: (r.editedBy as string | null) ?? null }),
  };
}

export const essentielApi = {
  save:   async (articleId: string, text: string) => readEssentiel(await apiClient.put<unknown>(`/articles/${articleId}/essentiel`, { text })),
  remove: async (articleId: string) => readEssentiel(await apiClient.delete<unknown>(`/articles/${articleId}/essentiel`)),
};
