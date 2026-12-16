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
  alreadyValidated: string;
  perPage:          number;
  published:        string;
  sent:             string;
  undone:           (state: string) => string;
  backTo:           string;
  willBeVisible:    string;
  /** Au dernier : « Publier et passer au suivant », « Valider et passer au suivant ». */
  nothingLeft:      Readonly<Record<Goal, string>>;
  validated:        string;
  returned:         string;
  /** Enregistré après une modification : la validation ne vaut plus. */
  backInReview:     string;
  /** Sous les actions : ce que « Valider » fait, pour qui ne publie pas ; un contenu déjà validé. */
  reviewerNote:     string;
  alreadyValid:     string;
  /** « Article 13 sur 31 ». */
  position:         string;
}

/** Ce qu'on enchaîne : les contenus à publier (En relecture et Validé), ou ceux à valider (En relecture). */
export type Goal = 'publish' | 'review';

export const KIND: Readonly<Record<ContentKind, KindTexts>> = {
  article: {
    path: '/articles', alreadyPublished: 'ARTICLE_ALREADY_PUBLISHED', stateChanged: 'ARTICLE_STATE_CHANGED', alreadyValidated: 'ARTICLE_ALREADY_VALIDATED', perPage: 200,
    published: 'Article publié', sent: 'Article envoyé en relecture.',
    undone: s => `Publication annulée : l'article est de nouveau « ${s} ».`,
    backTo: 'Revenir à l\'article', willBeVisible: 'Cet article sera visible',
    nothingLeft: { publish: 'Plus aucun article à publier.', review: 'Plus aucun article en relecture.' }, position: 'Article',
    validated: 'Article validé', returned: 'Article remis en relecture.',
    backInReview: 'Article enregistré. Il a changé depuis sa validation : il est de nouveau « En relecture ».',
    reviewerNote: 'L\'article passera « Validé ». Une personne habilitée le publiera.', alreadyValid: 'Déjà validé par votre équipe.',
  },
  faq: {
    path: '/faqs', alreadyPublished: 'FAQ_ALREADY_PUBLISHED', stateChanged: 'FAQ_STATE_CHANGED', alreadyValidated: 'FAQ_ALREADY_VALIDATED', perPage: 100,
    published: 'FAQ publiée', sent: 'FAQ envoyée en relecture.',
    undone: s => `Publication annulée : la FAQ est de nouveau « ${s} ».`,
    backTo: 'Revenir à la FAQ', willBeVisible: 'Cette FAQ sera visible',
    nothingLeft: { publish: 'Plus aucune FAQ à publier.', review: 'Plus aucune FAQ en relecture.' }, position: 'FAQ',
    validated: 'FAQ validée', returned: 'FAQ remise en relecture.',
    backInReview: 'FAQ enregistrée. Elle a changé depuis sa validation : elle est de nouveau « En relecture ».',
    reviewerNote: 'La FAQ passera « Validé ». Une personne habilitée la publiera.', alreadyValid: 'Déjà validée par votre équipe.',
  },
};
