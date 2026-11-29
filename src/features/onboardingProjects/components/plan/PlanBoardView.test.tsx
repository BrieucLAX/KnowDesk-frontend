import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('../../api/onboardingApi', () => ({
  onboardingApi: {
    getPlanBoard: vi.fn(), updateBoardArticle: vi.fn(), moveBoardArticle: vi.fn(), mergeBoardArticle: vi.fn(),
    splitBoardArticle: vi.fn(), deleteBoardArticle: vi.fn(), addBoardArticle: vi.fn(), addBoardCategory: vi.fn(),
    renameBoardCategory: vi.fn(), suggestBoardArticles: vi.fn(), acceptBoardSuggestion: vi.fn(), validatePlan: vi.fn(),
  },
}));

import { onboardingApi } from '../../api/onboardingApi';
import { ApiError } from '../../../../shared/lib/apiClient';
import { PlanBoardView } from './PlanBoardView';
import { BOARD_POLL_MS, type BoardArticle, type BoardCategory, type PlanBoard } from '../../lib/planBoard';
import BOARD from '../../fixtures/plan-board-0.3.0.response.json';

/**
 * Étape 4 « Le plan de votre base » (lot 4) : les scénarios d'acceptance de US 4.1 à 4.5, sur la
 * planche que le back rend. Chaque écriture rend la planche entière : les réponses simulées sont
 * celles du back après l'écriture (compteurs compris).
 */
const base = BOARD as unknown as PlanBoard;
const clone = (b: PlanBoard = base): PlanBoard => JSON.parse(JSON.stringify(b)) as PlanBoard;
const api = vi.mocked(onboardingApi);

/** Recompte comme le back : articles par catégorie, synthèse par public. */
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
const category = (name: RegExp | string) => screen.getByRole('region', { name });
const esc = (t: string) => t.replace(/[?()]/g, '\\$&');
/** La ligne d'un article : celle dont le bouton qui la déplie commence par son titre. */
const articleRow = (title: string) => screen.getByRole('button', { name: new RegExp(`^${esc(title)}`) }).closest('li')!;
/** Les catégories repliées (toutes sauf la première) : dépliées pour le test. */
async function openAll() {
  await screen.findAllByRole('region');
  for (const b of screen.queryAllByRole('button', { expanded: false }).filter(x => x.className.includes('pb-cat__toggle'))) fireEvent.click(b);
}
const openMenu = (title: string) => fireEvent.click(within(articleRow(title)).getByRole('button', { name: `Actions pour « ${title} »` }));
const menuItem = (label: string) => fireEvent.click(screen.getByRole('menuitem', { name: label }));

const onValidated = vi.fn();
const onLead = vi.fn();
const show = () => render(
  <PlanBoardView projectId="p1" planId={base.planId} onLead={onLead} onValidated={onValidated} onOpenArticles={() => {}} />,
);
const showAll = async () => { const r = show(); await openAll(); return r; };

beforeEach(() => { api.getPlanBoard.mockResolvedValue(clone()); });
afterEach(() => { vi.clearAllMocks(); vi.useRealTimers(); });

describe('US 4.1 – Voir le plan proposé', () => {
  it('synthèse adaptée aux publics du client : tous les publics, puis un segment par public, avec leurs noms', async () => {
    show();
    expect(await screen.findByText('2 articles pour tous les publics · 1 pour Particuliers · 1 pour Professionnels · 0 pour Collectivités')).toBeInTheDocument();
    // Aucun filtre, aucun public prédéfini qui ne soit pas dans la fiche.
    expect(screen.queryByRole('group', { name: /Filtrer/ })).not.toBeInTheDocument();
    expect(onLead).toHaveBeenLastCalledWith(expect.stringMatching(/^4 articles répartis en 2 catégories\. Renommez, déplacez, fusionnez ou ajoutez/));
  });

  it('le plan par catégorie, avec le nombre d\'articles ; ni statistique, ni « préparer à nouveau »', async () => {
    const { container } = show();
    const first = await screen.findByRole('region', { name: /Présentation de l'entreprise/ });
    expect(within(first).getByText('2 articles')).toBeInTheDocument();
    expect(within(first).getByText('Qui est Elyra Énergie ?')).toBeInTheDocument();
    expect(within(first).getByText('2 documents sources')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/passages couverts|à nouveau|Version|commentaire/i);
  });

  it('passages écartés : une seule ligne, avec « Voir les passages » qui les déplie', async () => {
    show();
    const line = await screen.findByText('2 passages de vos documents ne sont repris dans aucun article.');
    expect(screen.getAllByText(/ne sont repris dans aucun article/)).toHaveLength(1);
    fireEvent.click(within(line.closest('section')!).getByRole('button', { name: 'Voir les passages' }));
    expect(screen.getByText('CGV_2024.pdf · page 1')).toBeInTheDocument();
    expect(screen.getByText('Présents : l\'équipe qualité et la direction.')).toBeInTheDocument();
  });

  it('déplier un article : « Cet article répondra à » et « Documents sources »', async () => {
    show();
    await screen.findByText('Qui est Elyra Énergie ?');
    fireEvent.click(screen.getByRole('button', { name: /^Qui est Elyra Énergie \?/ }));
    const row = articleRow('Qui est Elyra Énergie ?');
    expect(within(row).getByText('Cet article répondra à')).toBeInTheDocument();
    expect(within(row).getByText('Depuis quand existe-t-elle ?')).toBeInTheDocument();
    expect(within(row).getByText('Documents sources')).toBeInTheDocument();
    expect(within(row).getByText('Presentation_Elyra.pdf')).toBeInTheDocument();
    expect(within(row).getByText('Elyra Énergie est un fournisseur d\'électricité et de gaz.')).toBeInTheDocument();
  });
});

describe('US 4.2 – Modifier le plan directement', () => {
  it('renommer un article : le nouveau titre s\'affiche dans le plan', async () => {
    const after = clone();
    find(after, 'Qui est Elyra Énergie ?').title = 'Qui sommes-nous ?';
    api.updateBoardArticle.mockResolvedValue(after);
    await showAll();
    await screen.findByText('Qui est Elyra Énergie ?');
    openMenu('Qui est Elyra Énergie ?');
    menuItem('Renommer');
    const field = screen.getByLabelText('Nouveau titre');
    fireEvent.change(field, { target: { value: 'Qui sommes-nous ?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Qui sommes-nous ?')).toBeInTheDocument();
    expect(api.updateBoardArticle).toHaveBeenCalledWith('p1', base.planId, find(base, 'Qui est Elyra Énergie ?').id, { title: 'Qui sommes-nous ?' });
  });

  /** L'article « Quels sont les horaires… » passe de « Présentation » à « Offres et prix ». */
  const moved = () => {
    const after = clone();
    const [from, to] = after.categories;
    const a = from.articles.splice(1, 1)[0];
    to.articles.push(a);
    return recount(after);
  };

  it('déplacer un article par « Déplacer vers une catégorie… » : il apparaît dans B, les deux compteurs bougent', async () => {
    api.moveBoardArticle.mockResolvedValue(moved());
    await showAll();
    await screen.findByText('Quels sont les horaires du service client ?');
    openMenu('Quels sont les horaires du service client ?');
    menuItem('Déplacer vers une catégorie…');
    fireEvent.change(screen.getByLabelText('Déplacer vers la catégorie'), { target: { value: base.categories[1].id } });
    fireEvent.click(screen.getByRole('button', { name: 'Déplacer' }));
    await waitFor(() => expect(within(category(/Offres et prix/)).getByText('3 articles')).toBeInTheDocument());
    expect(within(category(/Présentation/)).getByText('1 article')).toBeInTheDocument();
    expect(within(category(/Offres et prix/)).getByText('Quels sont les horaires du service client ?')).toBeInTheDocument();
    expect(api.moveBoardArticle).toHaveBeenCalledWith('p1', base.planId, find(base, 'Quels sont les horaires du service client ?').id, { categoryId: base.categories[1].id });
  });

  it('déplacer un article par glisser-déposer, à la place d\'un autre article', async () => {
    api.moveBoardArticle.mockResolvedValue(moved());
    await showAll();
    const moving = find(base, 'Quels sont les horaires du service client ?');
    fireEvent.dragStart(await screen.findByTestId(`glisser-${moving.id}`), { dataTransfer: { setData: () => {} } });
    const target = articleRow('Comment résilier un contrat professionnel ?');
    fireEvent.dragOver(target);
    fireEvent.drop(target);
    await waitFor(() => expect(within(category(/Offres et prix/)).getByText('3 articles')).toBeInTheDocument());
    expect(api.moveBoardArticle).toHaveBeenCalledWith('p1', base.planId, moving.id, { categoryId: base.categories[1].id, position: 1 });
  });

  it('supprimer un article : il disparaît, le compteur de sa catégorie diminue', async () => {
    const after = clone();
    after.categories[0].articles.splice(1, 1);
    api.deleteBoardArticle.mockResolvedValue(recount(after));
    await showAll();
    await screen.findByText('Quels sont les horaires du service client ?');
    openMenu('Quels sont les horaires du service client ?');
    const item = screen.getByRole('menuitem', { name: 'Supprimer l\'article' });
    expect(item.className).toMatch(/danger/);
    fireEvent.click(item);
    await waitFor(() => expect(screen.queryByText('Quels sont les horaires du service client ?')).not.toBeInTheDocument());
    expect(within(category(/Présentation/)).getByText('1 article')).toBeInTheDocument();
    expect(api.deleteBoardArticle).toHaveBeenCalledWith('p1', base.planId, expect.any(String), false);
  });

  it('supprimer un article qui porte une réponse de l\'étape 3 : l\'utilisateur est prévenu avant', async () => {
    const message = 'Cet article porte 1 réponse de l\'étape Questions. Si vous le supprimez, elle ne sera reprise dans aucun article.';
    const after = clone();
    after.categories[1].articles.splice(0, 1);
    api.deleteBoardArticle
      .mockRejectedValueOnce(new ApiError('ARTICLE_HAS_ANSWERS', message, 409))
      .mockResolvedValueOnce(recount(after));
    await showAll();
    const title = 'Quel est le prix de l\'offre Gaz Indexé ?';
    await screen.findByText(title);
    openMenu(title);
    menuItem('Supprimer l\'article');
    const dialog = await screen.findByRole('dialog', { name: 'Supprimer l\'article ?' });
    expect(within(dialog).getByText(message)).toBeInTheDocument();
    expect(screen.getByText(title)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer l\'article' }));
    await waitFor(() => expect(screen.queryByText(title)).not.toBeInTheDocument());
    expect(api.deleteBoardArticle).toHaveBeenLastCalledWith('p1', base.planId, find(base, title).id, true);
  });

  it('séparer un article fusionné par KnowDesk : deux articles, chacun avec ses sources', async () => {
    const after = clone();
    const [first] = after.categories[0].articles;
    const twin: BoardArticle = { ...first, id: '11111111-1111-4111-8111-000000000009', title: 'Depuis quand Elyra existe-t-elle ?',
      questions: ['Depuis quand existe-t-elle ?'], passagesCount: 1, documentsCount: 1, documents: [first.documents[1]], canSplit: false };
    Object.assign(first, { questions: ['Qui est Elyra Énergie ?'], passagesCount: 1, documentsCount: 1, documents: [first.documents[0]], canSplit: false });
    after.categories[0].articles.splice(1, 0, twin);
    api.splitBoardArticle.mockResolvedValue(recount(after));
    await showAll();
    await screen.findByText('Qui est Elyra Énergie ?');
    openMenu('Qui est Elyra Énergie ?');
    menuItem('Séparer en deux articles');
    expect(await screen.findByText('Depuis quand Elyra existe-t-elle ?')).toBeInTheDocument();
    expect(within(category(/Présentation/)).getByText('3 articles')).toBeInTheDocument();
    expect(within(articleRow('Qui est Elyra Énergie ?')).getByText('1 document source')).toBeInTheDocument();
    expect(within(articleRow('Depuis quand Elyra existe-t-elle ?')).getByText('1 document source')).toBeInTheDocument();
  });

  it('« Séparer » n\'est proposé qu\'à un article réuni ; fusionner et changer le public', async () => {
    const merged = clone();
    const [from, to] = merged.categories;
    const horaires = from.articles.splice(1, 1)[0];
    Object.assign(to.articles[1], { canSplit: true, questions: [...to.articles[1].questions, ...horaires.questions] });
    api.mergeBoardArticle.mockResolvedValue(recount(merged));
    await showAll();
    await screen.findByText('Quels sont les horaires du service client ?');
    openMenu('Quels sont les horaires du service client ?');
    expect(screen.queryByRole('menuitem', { name: 'Séparer en deux articles' })).not.toBeInTheDocument();
    menuItem('Fusionner avec un article…');
    const into = find(base, 'Comment résilier un contrat professionnel ?').id;
    fireEvent.change(screen.getByLabelText('Fusionner avec l\'article'), { target: { value: into } });
    fireEvent.click(screen.getByRole('button', { name: 'Fusionner' }));
    await waitFor(() => expect(screen.queryByText('Quels sont les horaires du service client ?')).not.toBeInTheDocument());
    expect(api.mergeBoardArticle).toHaveBeenCalledWith('p1', base.planId, horaires.id, into);

    const publics = recount(clone(merged));
    find(publics, 'Qui est Elyra Énergie ?').audience = 'Collectivités';
    api.updateBoardArticle.mockResolvedValue(recount(publics));
    openMenu('Qui est Elyra Énergie ?');
    menuItem('Changer le public');
    const select = screen.getByLabelText('Public de l\'article');
    expect(within(select).getAllByRole('option').map(o => o.textContent)).toEqual(['Tous les publics', 'Particuliers', 'Professionnels', 'Collectivités']);
    fireEvent.change(select, { target: { value: 'Collectivités' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText(/1 pour Collectivités/)).toBeInTheDocument();
  });

  it('renommer une catégorie', async () => {
    const after = clone();
    after.categories[1].name = 'Nos offres';
    after.categories[1].modifiedByUser = true;
    api.renameBoardCategory.mockResolvedValue(after);
    await showAll();
    await screen.findByText('Offres et prix');
    fireEvent.click(screen.getByRole('button', { name: 'Renommer la catégorie « Offres et prix »' }));
    fireEvent.change(screen.getByLabelText('Nouveau nom de la catégorie'), { target: { value: 'Nos offres' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('region', { name: /Nos offres/ })).toBeInTheDocument();
    expect(api.renameBoardCategory).toHaveBeenCalledWith('p1', base.planId, base.categories[1].id, 'Nos offres');
  });
});

describe('US 4.3 – Ajouter un article', () => {
  const added = (over: Partial<BoardArticle>): PlanBoard => {
    const b = clone();
    b.categories[0].articles.push({
      id: '11111111-1111-4111-8111-000000000010', title: 'Comment résilier mon contrat ?', audience: null,
      questions: ['Comment résilier mon contrat ?'], covers: 'délais, frais', origin: 'utilisateur', originDetail: 'user',
      modifiedByUser: false, sourcesStatus: 'en_cours', passagesCount: 0, documentsCount: 0, documents: [], answersCount: 0,
      canSplit: false, ...over,
    });
    return recount(b);
  };
  const fill = async () => {
    show();
    const section = await screen.findByRole('region', { name: /Présentation/ });
    fireEvent.click(within(section).getByRole('button', { name: '+ Ajouter un article' }));
    fireEvent.change(screen.getByLabelText('Titre, formulé comme la question du client'), { target: { value: 'Comment résilier mon contrat ?' } });
    fireEvent.change(screen.getByLabelText('Ce que l\'article doit couvrir (facultatif)'), { target: { value: 'délais, frais' } });
  };

  it('sources trouvées : « Ajouté par vous » et « N passages trouvés dans N documents »', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.addBoardArticle.mockResolvedValue(added({}));
    api.getPlanBoard.mockResolvedValueOnce(clone()).mockResolvedValue(added({
      sourcesStatus: 'trouvees', passagesCount: 3, documentsCount: 2,
      documents: [base.categories[0].articles[0].documents[0], base.categories[1].articles[0].documents[0]],
    }));
    await fill();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter l\'article' }));
    const row = () => articleRow('Comment résilier mon contrat ?');
    await waitFor(() => expect(within(row()).getByText('Recherche des sources…')).toBeInTheDocument());
    expect(within(row()).getByText('Ajouté par vous')).toBeInTheDocument();
    expect(api.addBoardArticle).toHaveBeenCalledWith('p1', base.planId,
      { categoryId: base.categories[0].id, title: 'Comment résilier mon contrat ?', covers: 'délais, frais', audience: null });
    await vi.advanceTimersByTimeAsync(BOARD_POLL_MS + 10);
    await waitFor(() => expect(within(row()).getByText('3 passages trouvés dans 2 documents')).toBeInTheDocument());
  });

  it('aucune source trouvée : « Aucune source trouvée · à rédiger par vous », en jaune', async () => {
    api.addBoardArticle.mockResolvedValue(added({ sourcesStatus: 'aucune' }));
    await fill();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter l\'article' }));
    const label = await screen.findByText('Aucune source trouvée · à rédiger par vous');
    expect(label).toHaveClass('badge--warning');
  });

  it('titre manquant : l\'article n\'est pas ajouté, « Ajoutez un titre pour créer l\'article. »', async () => {
    show();
    const section = await screen.findByRole('region', { name: /Présentation/ });
    fireEvent.click(within(section).getByRole('button', { name: '+ Ajouter un article' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter l\'article' }));
    expect(await screen.findByText('Ajoutez un titre pour créer l\'article.')).toBeInTheDocument();
    expect(api.addBoardArticle).not.toHaveBeenCalled();
  });
});

describe('US 4.4 – Ajouter une catégorie', () => {
  const withNew = (suggestions: BoardCategory['suggestions'], articles: BoardArticle[] = []): PlanBoard => {
    const b = clone();
    b.categories.push({
      id: '22222222-2222-4222-8222-000000000009', name: 'Résiliation', position: 2, origin: 'utilisateur', isNew: true,
      modifiedByUser: false, articleCount: 0, suggestions, articles,
    });
    return recount(b);
  };

  it('créer une catégorie : vide, badge « Nouvelle » et le texte qui explique comment la remplir', async () => {
    api.addBoardCategory.mockResolvedValue(withNew(null));
    show();
    fireEvent.click(await screen.findByRole('button', { name: '+ Ajouter une catégorie' }));
    fireEvent.change(screen.getByLabelText('Nom de la nouvelle catégorie'), { target: { value: 'Résiliation' } });
    fireEvent.click(screen.getByRole('button', { name: 'Créer la catégorie' }));
    const section = await screen.findByRole('region', { name: /Résiliation/ });
    expect(within(section).getByText('Nouvelle')).toHaveClass('badge--primary');
    expect(within(section).getByText('0 article')).toBeInTheDocument();
    expect(within(section).getByText('Cette catégorie est vide. Glissez-y des articles existants, ajoutez-en, ou laissez KnowDesk vous en suggérer.')).toBeInTheDocument();
    expect(api.addBoardCategory).toHaveBeenCalledWith('p1', base.planId, 'Résiliation');
  });

  it('suggestions de KnowDesk : un encart « Suggéré par KnowDesk », « Ajouter » place l\'article et le retire des suggestions', async () => {
    const items = [
      { id: 's1', title: 'Quels frais en cas de résiliation anticipée ?', questions: ['Quels frais en cas de résiliation anticipée ?'], audience: null, passagesCount: 4, documentsCount: 2, fromDiscarded: true },
      { id: 's2', title: 'Quel délai de préavis ?', questions: ['Quel délai de préavis ?'], audience: 'Particuliers', passagesCount: 3, documentsCount: 1, fromDiscarded: false },
    ];
    api.getPlanBoard.mockResolvedValue(withNew(null));
    api.suggestBoardArticles.mockResolvedValue(withNew({ status: 'pret', items }));
    const placed: BoardArticle = { ...base.categories[0].articles[1], id: '11111111-1111-4111-8111-000000000011', title: items[0].title,
      questions: items[0].questions, origin: 'utilisateur', originDetail: 'suggestion', sourcesStatus: 'trouvees', passagesCount: 4, documentsCount: 2 };
    api.acceptBoardSuggestion.mockResolvedValue(withNew({ status: 'pret', items: [items[1]] }, [placed]));
    show();
    const section = await screen.findByRole('region', { name: /Résiliation/ });
    fireEvent.click(within(section).getByRole('button', { name: 'Suggérer des articles' }));
    const block = await screen.findByLabelText('Articles suggérés');
    expect(within(block).getByText('Suggéré par KnowDesk à partir de vos documents')).toBeInTheDocument();
    expect(within(block).getByText('Tous les publics · 4 passages dans 2 documents')).toBeInTheDocument();
    fireEvent.click(within(block).getByRole('button', { name: `Ajouter « ${items[0].title} »` }));
    await waitFor(() => expect(within(category(/Résiliation/)).getByText('1 article')).toBeInTheDocument());
    expect(within(screen.getByLabelText('Articles suggérés')).queryByText(items[0].title)).not.toBeInTheDocument();
    expect(within(category(/Résiliation/)).getByRole('button', { name: new RegExp(`^${esc(items[0].title)}`) })).toBeInTheDocument();
    expect(api.acceptBoardSuggestion).toHaveBeenCalledWith('p1', base.planId, '22222222-2222-4222-8222-000000000009', 's1');
  });
});

describe('US 4.5 – Valider le plan', () => {
  it('« Valider le plan et rédiger les articles » : la rédaction démarre, la page passe à l\'étape 5', async () => {
    api.validatePlan.mockResolvedValue({ build: { id: 'b1' } as never });
    show();
    expect(await screen.findByText('La rédaction prend quelques minutes. Vous pourrez encore ajouter ou supprimer des articles ensuite.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Valider le plan et rédiger les articles' }));
    await waitFor(() => expect(onValidated).toHaveBeenCalled());
    expect(api.validatePlan).toHaveBeenCalledWith('p1', base.planId);
  });

  it('grisé avec le message du back tant que KnowDesk cherche des sources', async () => {
    const busy = clone();
    busy.launch = { allowed: false, message: 'KnowDesk cherche encore les sources d\'un article : attendez la fin de la recherche.' };
    api.getPlanBoard.mockResolvedValue(busy);
    show();
    expect(await screen.findByText('KnowDesk cherche encore les sources d\'un article : attendez la fin de la recherche.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Valider le plan et rédiger les articles' })).toBeDisabled();
  });

  it('plan validé : plus rien ne se modifie, « Voir la rédaction »', async () => {
    const done = clone();
    Object.assign(done, { reviewStatus: 'valide', editable: false, launch: { allowed: false, message: 'Ce plan est validé.' } });
    api.getPlanBoard.mockResolvedValue(done);
    show();
    expect(await screen.findByRole('button', { name: 'Voir la rédaction' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Actions pour/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ Ajouter une catégorie' })).not.toBeInTheDocument();
  });
});
