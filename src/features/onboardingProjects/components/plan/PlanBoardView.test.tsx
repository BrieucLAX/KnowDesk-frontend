import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('../../api/onboardingApi', () => ({
  onboardingApi: {
    getPlanBoard: vi.fn(), updateBoardArticle: vi.fn(), moveBoardArticle: vi.fn(), mergeBoardArticle: vi.fn(),
    splitBoardArticle: vi.fn(), deleteBoardArticle: vi.fn(), addBoardArticle: vi.fn(), addBoardCategory: vi.fn(),
    renameBoardCategory: vi.fn(), suggestBoardArticles: vi.fn(), acceptBoardSuggestion: vi.fn(), validatePlan: vi.fn(),
    listDocuments: vi.fn(),
  },
}));

import { onboardingApi } from '../../api/onboardingApi';
import { ApiError } from '../../../../shared/lib/apiClient';
import { PlanBoardView } from './PlanBoardView';
import { BOARD_POLL_MS, type PlanBoard } from '../../lib/planBoard';
import { boards, refusals } from '../../fixtures';

/**
 * Étape 4 « Le plan de votre base » (lot 4) : les scénarios d'acceptance de US 4.1 à 4.5, sur les
 * réponses réelles du back local (fixtures/plan-*.response.json, 2026-11-29). Quand aucune réponse
 * enregistrée ne correspond à une écriture (renommer, déplacer, supprimer), la réponse simulée est
 * la planche réelle modifiée comme le back la rend, compteurs recomptés comme lui.
 */
const api = vi.mocked(onboardingApi);
const PLAN_ID = boards.propose().planId;

function recount(b: PlanBoard): PlanBoard {
  const all = b.categories.flatMap(c => c.articles);
  for (const c of b.categories) c.articleCount = c.articles.length;
  b.summary = {
    total: all.length,
    allAudiences: all.filter(a => a.audience === null).length,
    byAudience: b.audiences.map(audience => ({ audience, count: all.filter(a => a.audience === audience).length })),
  };
  return b;
}
const find = (b: PlanBoard, title: string) => b.categories.flatMap(c => c.articles).find(a => a.title === title)!;
const esc = (t: string) => t.replace(/[?()]/g, '\\$&');
const category = (name: RegExp) => screen.getByRole('region', { name });
/** La ligne d'un article : celle dont le bouton qui la déplie commence par son titre. */
const articleRow = (title: string, index = 0) => screen.getAllByRole('button', { name: new RegExp(`^${esc(title)}`) })[index].closest('li')!;
const openMenu = (title: string) => fireEvent.click(within(articleRow(title)).getByRole('button', { name: `Actions pour « ${title} »` }));
const menuItem = (label: string) => fireEvent.click(screen.getByRole('menuitem', { name: label }));
/** Les catégories sont toujours ouvertes : il suffit d'attendre la planche. */
async function openAll() {
  await screen.findAllByRole('region');
}

const onValidated = vi.fn();
const onLead = vi.fn();
const show = () => render(
  <PlanBoardView projectId="p1" planId={PLAN_ID} onLead={onLead} onValidated={onValidated} onOpenArticles={() => {}} />,
);
const showAll = async () => { const r = show(); await openAll(); return r; };

const DELAI = 'Quel est le délai de mise en service ?';
const PAIEMENT = 'Quels moyens de paiement sont acceptés ?';
const RESILIER = 'Comment résilier mon contrat ?';
const COLLECTIVITE = 'Comment une collectivité souscrit-elle ?';

beforeEach(() => {
  api.getPlanBoard.mockResolvedValue(boards.propose());
  api.listDocuments.mockResolvedValue([]);
});
afterEach(() => { vi.clearAllMocks(); vi.useRealTimers(); });

describe('US 4.1 – Voir le plan proposé', () => {
  it('synthèse adaptée aux publics du client : tous les publics, puis un segment par public saisi, avec son nom', async () => {
    show();
    expect(await screen.findByText('6 articles pour tous les publics · 0 pour Particuliers · 1 pour Professionnels · 1 pour Collectivités')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /Filtrer/ })).not.toBeInTheDocument();
    expect(onLead).toHaveBeenLastCalledWith(expect.stringMatching(/^8 articles répartis en 3 catégories\. Renommez, déplacez, fusionnez ou ajoutez/));
  });

  it('le plan par catégorie, avec le nombre d\'articles ; ni statistique, ni historique, ni « préparer à nouveau »', async () => {
    const { container } = await showAll();
    expect(within(category(/Contrat et tarifs/)).getByText('5 articles')).toBeInTheDocument();
    expect(within(category(/Votre contrat/)).getByText('2 articles')).toBeInTheDocument();
    const row = articleRow(COLLECTIVITE);
    expect(within(row).getByText('Collectivités')).toBeInTheDocument();
    expect(within(row).getByText('1 document source')).toBeInTheDocument();
    expect(within(articleRow(PAIEMENT)).getByText('2 documents sources')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/passages couverts|à nouveau|Version|[Cc]ommentaire|[Pp]articuliers et professionnels/);
  });

  it('aucun repli : toutes les catégories sont ouvertes, sans bouton ni chevron de catégorie', async () => {
    show();
    await screen.findAllByRole('region');
    for (const r of screen.getAllByRole('region').filter(x => x.classList.contains('pb-cat'))) {
      expect(r.querySelector('.pb-cat__head [aria-expanded]')).toBeNull();
    }
    expect(articleRow(COLLECTIVITE)).toBeTruthy();
    expect(articleRow(RESILIER)).toBeTruthy();
  });

  it('passages écartés : une seule ligne, avec « Voir les passages » qui les déplie', async () => {
    show();
    const line = await screen.findByText('15 passages de vos documents ne sont repris dans aucun article.');
    expect(screen.getAllByText(/repris dans aucun article/)).toHaveLength(1);
    fireEvent.click(within(line.closest('section')!).getByRole('button', { name: 'Voir les passages' }));
    expect((await screen.findAllByText('CGV 2024 · page 1')).length).toBeGreaterThan(0);
    expect(screen.getByText('Conditions générales de vente')).toBeInTheDocument();
  });

  it('passages écartés : le titre lisible du document (sa fiche, sinon le nom du fichier en clair), le texte sans « # » (retours du test du 29/11)', async () => {
    // La fiche des documents : un titre lisible pour l'un, aucun pour l'autre.
    api.listDocuments.mockResolvedValue([
      { id: 'd1', filename: 'Grille_tarifaire_2025-08.pdf', title: 'Grille tarifaire août 2025' },
      { id: 'd2', filename: 'Memo_equipe.md', title: null },
    ] as never);
    show();
    const line = await screen.findByText('15 passages de vos documents ne sont repris dans aucun article.');
    fireEvent.click(within(line.closest('section')!).getByRole('button', { name: 'Voir les passages' }));
    const list = line.closest('section')!.querySelector('ul')!;
    expect(await within(list).findAllByText('Grille tarifaire août 2025 · page 1')).toHaveLength(1);
    expect(api.listDocuments).toHaveBeenCalledWith('p1');
    expect(within(list).getByText('Memo equipe · Conditions')).toBeInTheDocument();
    expect(within(list).getByText('Procedure accueil telephonique · page 1')).toBeInTheDocument();
    expect(within(list).getByText('Votre contrat')).toBeInTheDocument();
    expect(list.textContent).not.toMatch(/#|\.pdf|\.md|_/);
  });

  it('déplier un article : « Cet article répondra à » et « Documents sources »', async () => {
    await showAll();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${esc(DELAI)}`) }));
    const row = articleRow(DELAI);
    expect(within(row).getByText('Cet article répondra à')).toBeInTheDocument();
    expect(within(row).getByText('Quels sont les délais de résiliation et de remboursement ?')).toBeInTheDocument();
    expect(within(row).getByText('Documents sources')).toBeInTheDocument();
    expect(within(row).getByText('Grille_tarifaire_2026-09.pdf')).toBeInTheDocument();
    expect(within(row).getByText('Frais de mise en service : 45 jours.')).toBeInTheDocument();
  });
});

describe('US 4.2 – Modifier le plan directement', () => {
  it('renommer un article : le nouveau titre s\'affiche dans le plan', async () => {
    const after = boards.propose();
    Object.assign(find(after, RESILIER), { title: 'Comment mettre fin à mon contrat ?', modifiedByUser: true });
    api.updateBoardArticle.mockResolvedValue(after);
    await showAll();
    openMenu(RESILIER);
    menuItem('Renommer');
    fireEvent.change(screen.getByLabelText('Nouveau titre'), { target: { value: 'Comment mettre fin à mon contrat ?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Comment mettre fin à mon contrat ?')).toBeInTheDocument();
    expect(within(articleRow('Comment mettre fin à mon contrat ?')).getByText('Modifié par vous')).toBeInTheDocument();
    expect(api.updateBoardArticle).toHaveBeenCalledWith('p1', PLAN_ID, find(boards.propose(), RESILIER).id, { title: 'Comment mettre fin à mon contrat ?' });
  });

  /** « Comment une collectivité souscrit-elle ? » passe de « Contrat et tarifs » à « Réclamations ». */
  const moved = (position?: number) => {
    const after = boards.propose();
    const [, from, to] = after.categories;
    const i = from.articles.findIndex(a => a.title === COLLECTIVITE);
    const [a] = from.articles.splice(i, 1);
    to.articles.splice(position ?? to.articles.length, 0, a);
    return recount(after);
  };

  it('déplacer un article par « Déplacer vers une catégorie… » : il apparaît dans B, les deux compteurs bougent', async () => {
    api.moveBoardArticle.mockResolvedValue(moved());
    await showAll();
    expect(within(category(/Réclamations/)).getByText('1 article')).toBeInTheDocument();
    openMenu(COLLECTIVITE);
    menuItem('Déplacer vers une catégorie…');
    const target = boards.propose().categories[2];
    fireEvent.change(screen.getByLabelText('Déplacer vers la catégorie'), { target: { value: target.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Déplacer' }));
    await waitFor(() => expect(within(category(/Réclamations/)).getByText('2 articles')).toBeInTheDocument());
    expect(within(category(/Contrat et tarifs/)).getByText('4 articles')).toBeInTheDocument();
    expect(within(category(/Réclamations/)).getByText(COLLECTIVITE)).toBeInTheDocument();
    expect(api.moveBoardArticle).toHaveBeenCalledWith('p1', PLAN_ID, find(boards.propose(), COLLECTIVITE).id, { categoryId: target.id });
  });

  it('déplacer un article par glisser-déposer, à la place d\'un autre article', async () => {
    api.moveBoardArticle.mockResolvedValue(moved(0));
    await showAll();
    const moving = find(boards.propose(), COLLECTIVITE);
    fireEvent.dragStart(screen.getByTestId(`glisser-${moving.id}`), { dataTransfer: { setData: () => {} } });
    const target = articleRow('Sous quel délai répond-on à une réclamation écrite ?');
    fireEvent.dragOver(target);
    fireEvent.drop(target);
    await waitFor(() => expect(within(category(/Réclamations/)).getByText('2 articles')).toBeInTheDocument());
    expect(api.moveBoardArticle).toHaveBeenCalledWith('p1', PLAN_ID, moving.id, { categoryId: boards.propose().categories[2].id, position: 0 });
  });

  it('supprimer un article : il disparaît, le compteur de sa catégorie diminue', async () => {
    const after = boards.propose();
    after.categories[0].articles = after.categories[0].articles.filter(a => a.title !== RESILIER);
    api.deleteBoardArticle.mockResolvedValue(recount(after));
    await showAll();
    openMenu(RESILIER);
    const item = screen.getByRole('menuitem', { name: 'Supprimer l\'article' });
    expect(item.className).toMatch(/danger/);
    fireEvent.click(item);
    await waitFor(() => expect(screen.queryByText(RESILIER)).not.toBeInTheDocument());
    expect(within(category(/Votre contrat/)).getByText('1 article')).toBeInTheDocument();
    expect(api.deleteBoardArticle).toHaveBeenCalledWith('p1', PLAN_ID, find(boards.propose(), RESILIER).id, false);
  });

  it('supprimer un article qui porte des réponses de l\'étape 3 : l\'utilisateur est prévenu avant la suppression', async () => {
    const after = boards.propose();
    after.categories[1].articles = after.categories[1].articles.filter(a => a.title !== DELAI);
    api.deleteBoardArticle
      .mockRejectedValueOnce(new ApiError(refusals.hasAnswers.code, refusals.hasAnswers.message, 409))
      .mockResolvedValueOnce(recount(after));
    await showAll();
    openMenu(DELAI);
    menuItem('Supprimer l\'article');
    const dialog = await screen.findByRole('dialog', { name: 'Supprimer l\'article ?' });
    expect(within(dialog).getByText('Cet article porte 4 réponses de l\'étape Questions. Si vous le supprimez, elles ne seront reprises dans aucun article.')).toBeInTheDocument();
    expect(screen.getByText(DELAI)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer l\'article' }));
    await waitFor(() => expect(screen.queryByText(DELAI)).not.toBeInTheDocument());
    expect(within(category(/Contrat et tarifs/)).getByText('4 articles')).toBeInTheDocument();
    expect(api.deleteBoardArticle).toHaveBeenLastCalledWith('p1', PLAN_ID, find(boards.propose(), DELAI).id, true);
  });

  it('séparer un article fusionné par KnowDesk : deux articles, chacun avec ses sources', async () => {
    api.getPlanBoard.mockResolvedValue(boards.suggestionAccepted());
    api.splitBoardArticle.mockResolvedValue(boards.split());
    await showAll();
    expect(within(category(/Votre contrat/)).getByText('3 articles')).toBeInTheDocument();
    expect(within(articleRow(PAIEMENT)).getByText('2 documents sources')).toBeInTheDocument();
    openMenu(PAIEMENT);
    menuItem('Séparer en deux articles');
    await waitFor(() => expect(within(category(/Votre contrat/)).getByText('4 articles')).toBeInTheDocument());
    expect(within(articleRow(PAIEMENT, 0)).getByText('1 document source')).toBeInTheDocument();
    expect(within(articleRow(PAIEMENT, 1)).getByText('2 documents sources')).toBeInTheDocument();
  });

  it('« Séparer » seulement pour un article réuni ; fusionner ; changer le public parmi ceux de la fiche', async () => {
    const merged = boards.propose();
    const [first] = merged.categories;
    const kept = find(merged, PAIEMENT);
    first.articles = first.articles.filter(a => a.title !== RESILIER);
    kept.questions = [...kept.questions, RESILIER];
    api.mergeBoardArticle.mockResolvedValue(recount(merged));
    await showAll();
    openMenu(RESILIER);
    expect(screen.queryByRole('menuitem', { name: 'Séparer en deux articles' })).not.toBeInTheDocument();
    menuItem('Fusionner avec un article…');
    fireEvent.change(screen.getByLabelText('Fusionner avec l\'article'), { target: { value: kept.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Fusionner' }));
    await waitFor(() => expect(screen.queryByText(RESILIER)).not.toBeInTheDocument());
    expect(api.mergeBoardArticle).toHaveBeenCalledWith('p1', PLAN_ID, find(boards.propose(), RESILIER).id, kept.id);

    const publics = recount(JSON.parse(JSON.stringify(merged)) as PlanBoard);
    find(publics, PAIEMENT).audience = 'Particuliers';
    api.updateBoardArticle.mockResolvedValue(recount(publics));
    openMenu(PAIEMENT);
    menuItem('Changer le public');
    const select = screen.getByLabelText('Public de l\'article');
    expect(within(select).getAllByRole('option').map(o => o.textContent)).toEqual(['Tous les publics', 'Particuliers', 'Professionnels', 'Collectivités']);
    fireEvent.change(select, { target: { value: 'Particuliers' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText(/1 pour Particuliers/)).toBeInTheDocument();
    expect(api.updateBoardArticle).toHaveBeenCalledWith('p1', PLAN_ID, kept.id, { audience: 'Particuliers' });
  });

  it('renommer une catégorie', async () => {
    const after = boards.propose();
    Object.assign(after.categories[2], { name: 'Réclamations et litiges', modifiedByUser: true });
    api.renameBoardCategory.mockResolvedValue(after);
    await showAll();
    fireEvent.click(screen.getByRole('button', { name: 'Renommer la catégorie « Réclamations »' }));
    fireEvent.change(screen.getByLabelText('Nouveau nom de la catégorie'), { target: { value: 'Réclamations et litiges' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('region', { name: /Réclamations et litiges/ })).toBeInTheDocument();
    expect(api.renameBoardCategory).toHaveBeenCalledWith('p1', PLAN_ID, after.categories[2].id, 'Réclamations et litiges');
  });

  it('un plan validé entre-temps : le refus se dit, la planche est relue', async () => {
    api.updateBoardArticle.mockRejectedValue(new ApiError(refusals.editValidated.code, refusals.editValidated.message, 409));
    await showAll();
    openMenu(RESILIER);
    menuItem('Renommer');
    fireEvent.change(screen.getByLabelText('Nouveau titre'), { target: { value: 'Autre titre' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(api.getPlanBoard).toHaveBeenCalledTimes(2));
  });
});

describe('US 4.3 – Ajouter un article', () => {
  const open = async (categoryName: RegExp, title: string) => {
    await showAll();
    fireEvent.click(within(category(categoryName)).getByRole('button', { name: '+ Ajouter un article' }));
    fireEvent.change(screen.getByLabelText('Titre, formulé comme la question du client'), { target: { value: title } });
  };

  it('sources trouvées : « Ajouté par vous » et « N passages trouvés dans N documents », rédigé avec les autres', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const RAPPEL = 'Sous quel délai rappelle-t-on un client ?';
    api.addBoardArticle.mockResolvedValue(boards.addEnCours());
    await open(/Réclamations/, RAPPEL);
    api.getPlanBoard.mockResolvedValue(boards.addTrouveesAucune());
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter l\'article' }));
    await waitFor(() => expect(within(articleRow(RAPPEL)).getByText('Recherche des sources…')).toBeInTheDocument());
    expect(within(articleRow(RAPPEL)).getByText('Ajouté par vous')).toBeInTheDocument();
    // Tant que KnowDesk cherche, la validation attend, avec le message du back.
    expect(screen.getByRole('button', { name: 'Valider le plan et rédiger les articles' })).toBeDisabled();
    expect(screen.getByText('KnowDesk cherche encore les sources d\'un article : attendez la fin de la recherche.')).toBeInTheDocument();
    expect(api.addBoardArticle).toHaveBeenCalledWith('p1', PLAN_ID,
      { categoryId: boards.propose().categories[2].id, title: RAPPEL, covers: null, audience: null });
    await vi.advanceTimersByTimeAsync(BOARD_POLL_MS + 10);
    await waitFor(() => expect(within(articleRow(RAPPEL)).getByText('2 passages trouvés dans 2 documents')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Valider le plan et rédiger les articles' })).toBeEnabled();
  });

  it('aucune source trouvée : « Aucune source trouvée · à rédiger par vous » en jaune', async () => {
    api.addBoardArticle.mockResolvedValue(boards.addTrouveesAucune());
    await open(/Votre contrat/, 'Peut-on payer en espèces ?');
    fireEvent.change(screen.getByLabelText('Ce que l\'article doit couvrir (facultatif)'), { target: { value: 'montant maximum' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter l\'article' }));
    const row = await waitFor(() => articleRow('Peut-on payer en espèces ?'));
    expect(within(row).getByText('Aucune source trouvée · à rédiger par vous')).toHaveClass('badge--warning');
    expect(api.addBoardArticle).toHaveBeenCalledWith('p1', PLAN_ID,
      { categoryId: boards.propose().categories[0].id, title: 'Peut-on payer en espèces ?', covers: 'montant maximum', audience: null });
  });

  it('titre manquant : l\'article n\'est pas ajouté, « Ajoutez un titre pour créer l\'article. » (le message du back)', async () => {
    await showAll();
    fireEvent.click(within(category(/Votre contrat/)).getByRole('button', { name: '+ Ajouter un article' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter l\'article' }));
    expect(await screen.findByText(refusals.noTitle.message)).toBeInTheDocument();
    expect(api.addBoardArticle).not.toHaveBeenCalled();
  });
});

describe('US 4.4 – Ajouter une catégorie', () => {
  it('créer une catégorie : vide, badge « Nouvelle » et le texte qui explique comment la remplir', async () => {
    api.getPlanBoard.mockResolvedValue(boards.addTrouveesAucune());
    api.addBoardCategory.mockResolvedValue(boards.newCategory());
    show();
    fireEvent.click(await screen.findByRole('button', { name: '+ Ajouter une catégorie' }));
    fireEvent.change(screen.getByLabelText('Nom de la nouvelle catégorie'), { target: { value: 'Démarches en ligne' } });
    fireEvent.click(screen.getByRole('button', { name: 'Créer la catégorie' }));
    const section = await screen.findByRole('region', { name: /Démarches en ligne/ });
    expect(within(section).getByText('Nouvelle')).toHaveClass('badge--primary');
    expect(within(section).getByText('0 article')).toBeInTheDocument();
    expect(within(section).getByText('Cette catégorie est vide. Glissez-y des articles existants, ajoutez-en, ou laissez KnowDesk vous en suggérer.')).toBeInTheDocument();
    expect(api.addBoardCategory).toHaveBeenCalledWith('p1', PLAN_ID, 'Démarches en ligne');
  });

  it('suggestions de KnowDesk : encart « Suggéré par KnowDesk » ; « Ajouter » place l\'article et le retire des suggestions', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.getPlanBoard.mockResolvedValue(boards.newCategory());
    api.suggestBoardArticles.mockResolvedValue(boards.suggestEnCours());
    api.acceptBoardSuggestion.mockResolvedValue(boards.suggestionAccepted());
    show();
    const section = await screen.findByRole('region', { name: /Démarches en ligne/ });
    fireEvent.click(within(section).getByRole('button', { name: 'Suggérer des articles' }));
    expect(await screen.findByText('KnowDesk cherche des articles dans vos documents…')).toBeInTheDocument();
    api.getPlanBoard.mockResolvedValue(boards.suggestionsPret());
    await vi.advanceTimersByTimeAsync(BOARD_POLL_MS + 10);
    const block = await screen.findByLabelText('Articles suggérés');
    expect(within(block).getByText('Suggéré par KnowDesk à partir de vos documents')).toBeInTheDocument();
    expect(within(block).getByText('Professionnels · 1 passage dans 1 document')).toBeInTheDocument();
    const first = 'Que contient l\'ordre du jour de la réunion d\'équipe ?';
    fireEvent.click(within(block).getByRole('button', { name: `Ajouter « ${first} »` }));
    await waitFor(() => expect(within(category(/Démarches en ligne/)).getByText('1 article')).toBeInTheDocument());
    expect(within(screen.getByLabelText('Articles suggérés')).queryByText(first)).not.toBeInTheDocument();
    expect(within(articleRow(first)).getByText('Ajouté par vous')).toBeInTheDocument();
    expect(api.acceptBoardSuggestion).toHaveBeenCalledWith('p1', PLAN_ID, boards.newCategory().categories[3].id, 's1');
  });
});

describe('US 4.5 – Valider le plan', () => {
  it('« Valider le plan et rédiger les articles » : la rédaction démarre, la page passe à l\'étape 5', async () => {
    api.validatePlan.mockResolvedValue({ build: { id: 'b1' } as never });
    show();
    expect(await screen.findByText('La rédaction prend quelques minutes. Vous pourrez encore ajouter ou supprimer des articles ensuite.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Valider le plan et rédiger les articles' }));
    await waitFor(() => expect(onValidated).toHaveBeenCalled());
    expect(api.validatePlan).toHaveBeenCalledWith('p1', PLAN_ID);
  });

  it('refus du back (recherche en cours) : rien ne part, la planche est relue', async () => {
    api.validatePlan.mockRejectedValue(new ApiError(refusals.sourcesPending.code, refusals.sourcesPending.message, 409));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Valider le plan et rédiger les articles' }));
    await waitFor(() => expect(api.getPlanBoard).toHaveBeenCalledTimes(2));
    expect(onValidated).not.toHaveBeenCalled();
  });

  it('plan validé : plus rien ne se modifie, « Voir la rédaction »', async () => {
    api.getPlanBoard.mockResolvedValue(boards.valide());
    show();
    expect(await screen.findByRole('button', { name: 'Voir la rédaction' })).toBeInTheDocument();
    expect(screen.getByText('Le plan est validé : la rédaction des articles est lancée.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Actions pour/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ Ajouter une catégorie' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Valider le plan et rédiger les articles' })).not.toBeInTheDocument();
  });
});
