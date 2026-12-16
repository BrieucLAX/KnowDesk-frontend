import { create } from 'zustand';
import type { ArticleStatus } from '../types';
import type { ContentKind, Goal } from './contentKinds';

/**
 * « Article publié · Annuler » pendant 10 secondes (KD-74), y compris sur l'article suivant et de
 * retour sur la liste : l'état vit hors des écrans. Le back contrôle l'annulation (30 s, même
 * personne, article inchangé).
 */
export const UNDO_SHOWN_MS = 10_000;

/** `kind` absent : un article ; `articleId` et `title` sont ceux de la FAQ (sa question) sinon. */
export interface PublicationNotice { kind?: ContentKind; articleId: string; title: string; publicationId: string; previousStatus: ArticleStatus }

interface NoticeState {
  notice: PublicationNotice | null;
  /** La dernière annulation : l'écran qui montre cet article, ou la liste, se relit. */
  undone: { articleId: string; status: ArticleStatus; at: number } | null;
  /** « Plus aucun article à publier. » (ou « en relecture »), dit par la liste au retour du dernier ; les FAQ et les articles ne se suivent jamais. */
  nothingLeft: Partial<Record<ContentKind, Goal>>;
  show:  (n: PublicationNotice) => void;
  hold:  () => void;
  clear: () => void;
  setUndone: (articleId: string, status: ArticleStatus) => void;
  setNothingLeft: (kind: ContentKind, goal: Goal | undefined) => void;
}

let timer: ReturnType<typeof setTimeout> | null = null;
const stop = () => { if (timer) clearTimeout(timer); timer = null; };

export const usePublicationNotice = create<NoticeState>(set => ({
  notice: null, undone: null, nothingLeft: {},
  show: notice => {
    stop();
    set({ notice });
    timer = setTimeout(() => set({ notice: null }), UNDO_SHOWN_MS);
  },
  /** Annulation demandée : le message reste jusqu'à la réponse. */
  hold: stop,
  clear: () => { stop(); set({ notice: null }); },
  setUndone: (articleId, status) => set({ undone: { articleId, status, at: Date.now() } }),
  setNothingLeft: (kind, goal) => set(st => ({ nothingLeft: { ...st.nothingLeft, [kind]: goal } })),
}));
