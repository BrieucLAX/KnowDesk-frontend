import { useState, useSyncExternalStore } from 'react';
import { isEmptyHtml } from './review';

/**
 * Les saisies pas encore enregistrées de la relecture (KD-69) : texte d'un article, phrase corrigée,
 * nouvel article. Gardées hors des écrans : ouvrir un autre article, une autre étape ou un autre écran ne
 * les perd pas. En mémoire seulement, jamais dans le navigateur : c'est du contenu client. Recharger ou
 * fermer l'onglet demande une confirmation tant qu'il en reste une.
 */
interface Draft { value: string; projectId: string; articleId: string | null; title: string }

const drafts = new Map<string, Draft>();
const listeners = new Set<() => void>();
let version = 0;

const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
function changed() {
  version += 1;
  if (drafts.size > 0) window.addEventListener('beforeunload', warn);
  else window.removeEventListener('beforeunload', warn);
  listeners.forEach(l => l());
}

export const draftStore = {
  get: (key: string): string | undefined => drafts.get(key)?.value,
  has: (key: string): boolean => drafts.has(key),
  set(key: string, draft: Draft): void { drafts.set(key, draft); changed(); },
  clear(key: string): void { if (drafts.delete(key)) changed(); },
  clearProject(projectId: string): void {
    for (const [k, d] of drafts) if (d.projectId === projectId) drafts.delete(k);
    changed();
  },
  /** Oublie les saisies dont l'article ou la phrase n'existe plus à l'écran : rien ne permettrait plus de les finir. */
  prune(projectId: string, kept: ReadonlySet<string>): void {
    let gone = false;
    for (const [k, d] of drafts) if (d.projectId === projectId && d.articleId && !kept.has(k)) gone = drafts.delete(k) || gone;
    if (gone) changed();
  },
  /** Les articles qui ont une saisie en attente (un article pas encore créé n'en est pas un). */
  articles(projectId: string): Array<{ id: string; title: string }> {
    const found = new Map<string, string>();
    for (const d of drafts.values()) if (d.projectId === projectId && d.articleId) found.set(d.articleId, d.title);
    return [...found].map(([id, title]) => ({ id, title }));
  },
};

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
/** Relit l'écran quand une saisie commence, est enregistrée ou abandonnée. */
export function usePendingArticles(projectId: string): Array<{ id: string; title: string }> {
  useSyncExternalStore(subscribe, () => version);
  return draftStore.articles(projectId);
}

export const textDraftKey = (articleId: string) => `text:${articleId}`;
export const phraseDraftKey = (phraseId: string) => `phrase:${phraseId}`;
export const newArticleDraftKey = (planId: string) => `new:${planId}`;

export interface DraftOf { key: string; projectId: string; articleId: string; title: string }
export const RESTORED_NOTICE = 'Votre texte pas encore enregistré a été gardé.';

/** Un texte en cours d'écriture, repris s'il avait été laissé sans être enregistré. */
export function useDraftText({ key, ...of }: DraftOf, initial: string) {
  const [text, setText] = useState(() => draftStore.get(key) ?? initial);
  const [restored] = useState(() => draftStore.has(key));
  const write = (v: string) => {
    setText(v);
    if (v === initial || (initial === '' && isEmptyHtml(v))) draftStore.clear(key);
    else draftStore.set(key, { value: v, ...of });
  };
  /** Enregistré ou annulé. */
  const drop = () => { draftStore.clear(key); setText(initial); };
  return { text, write, drop, restored };
}
