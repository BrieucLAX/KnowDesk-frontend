/**
 * Réponses réelles du back local (lot 4 « Plan », 2026-11-29), telles que les routes …/board les
 * rendent (`{ data, error }`). Tests seulement.
 */
import type { PlanBoard } from '../lib/planBoard';
import type { PlanContent } from '../lib/plan';
import PROPOSE from './plan-board-propose.response.json';
import ADD_EN_COURS from './plan-board-add-en-cours.response.json';
import ADD_TROUVEES_AUCUNE from './plan-board-add-trouvees-aucune.response.json';
import NEW_CATEGORY from './plan-board-new-category.response.json';
import SUGGEST_EN_COURS from './plan-board-suggest-en-cours.response.json';
import SUGGESTIONS_PRET from './plan-board-suggestions-pret.response.json';
import SUGGESTION_ACCEPTED from './plan-board-suggestion-accepted.response.json';
import SPLIT from './plan-board-split.response.json';
import VALIDE from './plan-board-valide.response.json';
import CONTENT from './plan-content-0.3.0.response.json';
import HAS_ANSWERS from './plan-board-delete-has-answers.response.json';
import NO_TITLE from './plan-board-add-no-title.response.json';
import EDIT_VALIDATED from './plan-board-edit-validated.response.json';
import SOURCES_PENDING from './plan-validate-sources-pending.response.json';

const board = (r: { data: unknown }) => (): PlanBoard => JSON.parse(JSON.stringify(r.data)) as PlanBoard;

export const boards = {
  propose:            board(PROPOSE),
  addEnCours:         board(ADD_EN_COURS),
  addTrouveesAucune:  board(ADD_TROUVEES_AUCUNE),
  newCategory:        board(NEW_CATEGORY),
  suggestEnCours:     board(SUGGEST_EN_COURS),
  suggestionsPret:    board(SUGGESTIONS_PRET),
  suggestionAccepted: board(SUGGESTION_ACCEPTED),
  split:              board(SPLIT),
  valide:             board(VALIDE),
};

export const planContent03 = CONTENT.data as unknown as PlanContent;

/** Les refus du back : code et message, tels qu'il les rend. */
export const refusals = {
  hasAnswers:     HAS_ANSWERS.error,
  noTitle:        NO_TITLE.error,
  editValidated:  EDIT_VALIDATED.error,
  sourcesPending: SOURCES_PENDING.error,
};

// ── Relecture (lot 5a, 2026-11-29) ─────────────────────────────
/*
 * Réponses réelles du back local (`tests/integration/onboarding-review.test.ts`, KD_REVIEW_FIXTURES_DIR),
 * telles que les routes …/review rendent `data`. Chaque réponse vient d'un projet de test neuf : ses
 * identifiants (articles, catégories, phrases) sont ramenés à ceux de la relecture initiale, par titre
 * d'article, nom de catégorie et texte de phrase, pour enchaîner les écritures dans un même écran.
 * Rien d'autre ne change.
 */
import type { ReviewArticle, ReviewState } from '../lib/review';
import type { PlanBoard as Board } from '../lib/planBoard';
import type { BuildKnowledgeBaseCreation, BuildKnowledgeBasePreview, BuildKnowledgeBaseState } from '../lib/knowledgeBase';
import REVIEW_INITIAL from './review-initiale.response.json';
import REVIEW_VALIDATED from './review-apres-c-est-juste.response.json';
import REVIEW_CORRECTED from './review-apres-correction.response.json';
import REVIEW_TO_WRITE from './review-article-a-rediger.response.json';
import REVIEW_WRITTEN from './review-article-redige-par-vous.response.json';
import REVIEW_USAGE from './review-public-usage-enregistre.response.json';
import REVIEW_ADDING from './review-ajout-en-redaction.response.json';
import REVIEW_ADDED from './review-ajout-redige.response.json';
import REVIEW_REOPEN_409 from './review-revenir-au-plan-409.response.json';
import REVIEW_REOPEN_BOARD from './review-revenir-au-plan-planche.response.json';
import REVIEW_USAGE_REFUSED from './review-usage-refuse-conseillers.response.json';
import REVIEW_TEXT_REFUSED from './review-texte-refuse-encadre.response.json';

const INITIAL = REVIEW_INITIAL as unknown as ReviewState;

/** Les identifiants de `raw` ramenés à ceux de la relecture initiale (voir plus haut). */
function aligned<T>(raw: unknown): T {
  const ref = INITIAL;
  const data = raw as ReviewState;
  const ids = new Map<string, string>();
  const refArticles = Object.values(ref.articles);
  for (const c of data.categories ?? []) {
    const twin = ref.categories.find(r => r.name === c.name);
    if (twin) ids.set(c.id, twin.id);
  }
  for (const a of Object.values(data.articles ?? {})) {
    const twin = refArticles.find(r => r.title === a.title);
    if (!twin) continue;
    ids.set(a.id, twin.id);
    for (const p of a.phrases) {
      const same = twin.phrases.find(q => q.text === p.text);
      if (same) ids.set(p.id, same.id);
    }
  }
  let text = JSON.stringify(raw);
  for (const [from, to] of ids) text = text.split(from).join(to);
  return JSON.parse(text) as T;
}

const review = (raw: unknown) => (): ReviewState => aligned<ReviewState>(raw);

/** Un article à rédiger (réponse réelle seule, dans un autre projet) placé dans la relecture initiale. */
function withArticle(article: ReviewArticle, summary?: ReviewState['summary']): ReviewState {
  const state = aligned<ReviewState>(INITIAL);
  const twin = Object.values(state.articles).find(a => a.title === article.title)!;
  const placed = { ...article, id: twin.id, categoryId: twin.categoryId };
  state.articles[twin.id] = placed;
  for (const c of state.categories) {
    for (const item of c.articles) {
      if (item.id === twin.id) { item.status = placed.status; item.phrasesLeft = placed.phrasesLeft; }
    }
    c.reviewed = c.articles.filter(i => i.status === 'relu').length;
  }
  if (summary) state.summary = summary;
  return state;
}

export const reviews = {
  initial:   review(REVIEW_INITIAL),
  validated: review(REVIEW_VALIDATED),
  corrected: review(REVIEW_CORRECTED),
  usage:     review(REVIEW_USAGE),
  adding:    review(REVIEW_ADDING),
  added:     review(REVIEW_ADDED),
  toWrite:   () => withArticle((REVIEW_TO_WRITE as unknown as { article: ReviewArticle }).article),
  written:   () => {
    const r = REVIEW_WRITTEN as unknown as { article: ReviewArticle; summary: ReviewState['summary'] };
    return withArticle(r.article, r.summary);
  },
};

/** « Revenir au plan » : le refus (409) et la planche rendue après la remise à zéro. */
export const reopen = {
  refusal: REVIEW_REOPEN_409.body.error,
  board:   () => JSON.parse(JSON.stringify(REVIEW_REOPEN_BOARD)) as Board,
};

/** 409 ADVISORS_PART_MISSING du back : sur le changement d'usage, et sur l'enregistrement du texte. */
export const advisorsRefusals = {
  usage: REVIEW_USAGE_REFUSED.body.error,
  text:  REVIEW_TEXT_REFUSED.body.error,
};

/*
 * « Créer la base de connaissance » sur une rédaction 0.4.0 relue (back fd2ebd5) : l'état avant,
 * l'aperçu, la création lancée, l'état après la création ; telles que les routes les rendent (`data`).
 */
import KB_BEFORE from './review-kb-etat-avant.response.json';
import KB_PREVIEW from './review-kb-apercu.response.json';
import KB_CREATED from './review-kb-creation-lancee.response.json';
import KB_AFTER from './review-kb-etat-apres-creation.response.json';

const kbData = <T,>(r: { body: { data: unknown } }) => (): T => JSON.parse(JSON.stringify(r.body.data)) as T;
export const reviewKnowledgeBase = {
  before:  kbData<BuildKnowledgeBaseState>(KB_BEFORE),
  preview: kbData<BuildKnowledgeBasePreview>(KB_PREVIEW),
  created: kbData<BuildKnowledgeBaseCreation>(KB_CREATED),
  after:   kbData<BuildKnowledgeBaseState>(KB_AFTER),
};

/*
 * Publication pour relecture (lot 5b, back 55e372d, `tests/integration/onboarding-publication.test.ts`,
 * KD_PUBLICATION_FIXTURES_DIR) : la relecture qui porte le bandeau (`publication`), l'état de la
 * publication avant, lancée, réussie (bilan), en échec, et les invitations, tels que les routes les
 * rendent (`data`). Identifiants ramenés à ceux de la relecture initiale (plan, articles, catégories).
 */
import PUB_REVIEW_INITIAL from './publication-relecture-initiale.response.json';
import PUB_REVIEW_ALL from './publication-relecture-tout-relu.response.json';
import PUB_INITIAL from './publication-etat-initial.response.json';
import PUB_LAUNCHED from './publication-lancee.response.json';
import PUB_DONE from './publication-reussie.response.json';
import PUB_FAILED from './publication-en-echec.response.json';
import PUB_ONLINE from './publication-publiee.response.json';
import PUB_PARTIAL from './publication-echec-partiel.response.json';
import PUB_PUBLISH_FAILED from './publication-publier-en-echec.response.json';
import CHOICE_39 from './choix/choix-39-articles.json';
import CHOICE_FAQS from './choix/choix-articles-et-faq.json';
import PUB_SENT from './publication-invitations-envoyees.response.json';
import PUB_INVALID from './publication-adresse-invalide.response.json';
import type { InvitationsResult, PublicationState } from '../lib/publication';

const withPlan = <T,>(raw: unknown) => (): T => ({ ...(JSON.parse(JSON.stringify(raw)) as object), planId: INITIAL.planId, buildId: INITIAL.buildId }) as T;
export const publication = {
  review:      () => ({ ...aligned<ReviewState>(PUB_REVIEW_INITIAL), planId: INITIAL.planId, buildId: INITIAL.buildId }),
  allReviewed: () => ({ ...aligned<ReviewState>(PUB_REVIEW_ALL), planId: INITIAL.planId, buildId: INITIAL.buildId }),
  initial:     withPlan<PublicationState>(PUB_INITIAL),
  launched:    withPlan<PublicationState>(PUB_LAUNCHED),
  done:        withPlan<PublicationState>(PUB_DONE),
  failed:      withPlan<PublicationState>(PUB_FAILED),
  /** KD-79 : publiée tout de suite ; trois articles refusés ; création interrompue avant de publier. */
  online:        withPlan<PublicationState>(PUB_ONLINE),
  partial:       withPlan<PublicationState>(PUB_PARTIAL),
  publishFailed: withPlan<PublicationState>(PUB_PUBLISH_FAILED),
  /** Parcours 1 : 39 articles dont 2 à vérifier et 1 vide ; 24 articles et 15 FAQ tous vérifiés. */
  choice39:      withPlan<PublicationState>(CHOICE_39),
  choiceFaqs:    withPlan<PublicationState>(CHOICE_FAQS),
  sent:        () => JSON.parse(JSON.stringify(PUB_SENT)) as InvitationsResult,
  invalid:     () => JSON.parse(JSON.stringify(PUB_INVALID)) as InvitationsResult,
};
