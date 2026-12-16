/**
 * Articles et FAQ suivent les mêmes règles (KD-73, lot 2) : mêmes états, mêmes gestes, mêmes refus.
 * Ce qui change d'un type à l'autre est ici et nulle part ailleurs : l'adresse au back, ses codes de
 * refus, et l'accord des phrases.
 */
export type ContentKind = 'article' | 'faq';

interface KindTexts {
  path:             string;
  alreadyPublished: string;
  stateChanged:     string;
  perPage:          number;
  published:        string;
  sent:             string;
  undone:           (state: string) => string;
  backTo:           string;
  willBeVisible:    string;
  nothingLeft:      string;
  /** « Article 13 sur 31 ». */
  position:         string;
}

export const KIND: Readonly<Record<ContentKind, KindTexts>> = {
  article: {
    path: '/articles', alreadyPublished: 'ARTICLE_ALREADY_PUBLISHED', stateChanged: 'ARTICLE_STATE_CHANGED', perPage: 200,
    published: 'Article publié', sent: 'Article envoyé en relecture.',
    undone: s => `Publication annulée : l'article est de nouveau « ${s} ».`,
    backTo: 'Revenir à l\'article', willBeVisible: 'Cet article sera visible',
    nothingLeft: 'Plus aucun article à publier.', position: 'Article',
  },
  faq: {
    path: '/faqs', alreadyPublished: 'FAQ_ALREADY_PUBLISHED', stateChanged: 'FAQ_STATE_CHANGED', perPage: 100,
    published: 'FAQ publiée', sent: 'FAQ envoyée en relecture.',
    undone: s => `Publication annulée : la FAQ est de nouveau « ${s} ».`,
    backTo: 'Revenir à la FAQ', willBeVisible: 'Cette FAQ sera visible',
    nothingLeft: 'Plus aucune FAQ à publier.', position: 'FAQ',
  },
};
