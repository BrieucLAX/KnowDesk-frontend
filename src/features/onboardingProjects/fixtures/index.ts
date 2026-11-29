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
