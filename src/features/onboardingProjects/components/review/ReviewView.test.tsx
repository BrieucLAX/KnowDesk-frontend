import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('../../api/onboardingApi', () => ({
  onboardingApi: {
    getReview: vi.fn(), validatePhrase: vi.fn(), correctPhrase: vi.fn(), markReviewed: vi.fn(), saveReviewText: vi.fn(),
    updateReviewArticle: vi.fn(), moveReviewArticle: vi.fn(), deleteReviewArticle: vi.fn(), addReviewArticle: vi.fn(), reopenPlan: vi.fn(),
    getPublication: vi.fn(), publish: vi.fn(), inviteReviewers: vi.fn(),
  },
}));
// L'éditeur TipTap ne se saisit pas sous jsdom : un champ simple le remplace ici. L'éditeur réel,
// et ce qu'il garde de l'encadré et des marques, est testé dans `ReviewEditor.test.tsx`.
vi.mock('../../../editor/components/RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) => (
    <textarea aria-label="Texte de l'article" value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} />
  ),
}));

import { onboardingApi } from '../../api/onboardingApi';
import { ApiError } from '../../../../shared/lib/apiClient';
import { NEXT_ARTICLE_MS, ReviewView } from './ReviewView';
import { REVIEW_POLL_MS, type ReviewState } from '../../lib/review';
import { draftStore } from '../../lib/drafts';
import { advisorsRefusals, publication, refusals, reopen, reviews } from '../../fixtures';

/**
 * Étape 5 « Vérifiez vos articles » (lot 5a) : les scénarios d'acceptance de US 5.1 à 5.5, sur les
 * réponses réelles du back local (fixtures/review-*.response.json, 2026-11-29). Quand aucune réponse
 * enregistrée ne correspond à une écriture (marquer comme vérifié, déplacer, supprimer), la réponse
 * simulée est la relecture réelle modifiée comme le back la rend, compteurs recomptés comme lui.
 */
const api = vi.mocked(onboardingApi);
const PLAN_ID = reviews.initial().planId;

const RESILIER = 'Comment résilier mon contrat ?';
const DELAI = 'Quel est le délai de mise en service ?';
const PAIEMENT = 'Quels moyens de paiement sont acceptés ?';
const PARRAINER = 'Comment parrainer un proche ?';
const SOUSCRIRE = 'Comment souscrire en ligne ?';
const RECLAMATION = 'Sous quel délai répond-on à une réclamation écrite ?';
const BON = 'Comment obtenir un bon de commande ?';
const RESERVED = 'Pour les collectivités, la souscription passe par un bon de commande signé.';
/**
 * Ce qu'aucun écran de la relecture ne doit montrer : identifiants, codes, phrases techniques d'avant.
 * (« doc_base » est le nom de fichier de la base existante du jeu de test du back, montré comme source.)
 */
const TECHNICAL = /doc_(?!base)|card_|data-phrase|REVIEW_|Articles rédigés le|texte saisi par l'expert|phrases? à vérifier ·|modifié \(\d+ modifications?\)/;

const esc = (t: string) => t.replace(/[?()]/g, '\\$&');
const list = () => screen.getByRole('complementary', { name: 'Articles' });
const item = (title: string) => within(list()).getByRole('button', { name: new RegExp(`^${esc(title)}`) });
const category = (name: string) => within(list()).getByRole('heading', { name: new RegExp(`^${name}`) });
const article = () => screen.getByRole('article');
const open = async (title: string) => {
  await screen.findByRole('complementary', { name: 'Articles' });
  fireEvent.click(item(title));
  await screen.findByRole('heading', { level: 2, name: title });
};
const idOf = (r: ReviewState, title: string) => Object.values(r.articles).find(a => a.title === title)!.id;

/** La relecture avec un article passé à « Vérifié » (« Marquer comme vérifié »), compteurs recomptés. */
function markedReviewed(r: ReviewState, title: string): ReviewState {
  const id = idOf(r, title);
  r.articles[id] = { ...r.articles[id], status: 'relu', reviewedAt: '2026-11-29T16:00:00.000Z' };
  for (const c of r.categories) {
    for (const i of c.articles) if (i.id === id) i.status = 'relu';
    c.reviewed = c.articles.filter(i => i.status === 'relu').length;
  }
  r.summary.reviewed = r.categories.reduce((n, c) => n + c.reviewed, 0);
  return r;
}

const onGoToDocuments = vi.fn();
const onOpenPlan = vi.fn();
const onGoToClarify = vi.fn();
const show = (props: Partial<React.ComponentProps<typeof ReviewView>> = {}) => render(
  <ReviewView projectId="p1" planId={PLAN_ID} fallback={<p>Affichage d'avant</p>} onGoToClarify={onGoToClarify}
    onGoToDocuments={onGoToDocuments} onOpenPlan={onOpenPlan} {...props} />,
);

beforeEach(() => {
  api.getReview.mockResolvedValue(reviews.initial());
  // Lot 5b : la publication (le bandeau) ; son écran a ses tests (`Publication.test.tsx`).
  api.getPublication.mockResolvedValue(publication.initial());
});
afterEach(() => { vi.useRealTimers(); draftStore.clearProject('p1'); vi.clearAllMocks(); });

describe('US 5.1 – Suivre la relecture article par article', () => {
  it('progression en articles, catégories avec leur avancement, badge de statut par article ; aucune phrase technique', async () => {
    show();
    expect(await screen.findByText('0 article vérifié sur 9')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Articles vérifiés' })).toHaveAttribute('aria-valuemax', '9');
    expect(category('Votre contrat')).toHaveTextContent('0 / 3');
    expect(category('Contrat et tarifs')).toHaveTextContent('0 / 5');
    expect(item(DELAI)).toHaveTextContent('1 phrase à vérifier');
    expect(item(PARRAINER)).toHaveTextContent('Vide');
    expect(item(RESILIER)).toHaveTextContent('À vérifier');
    // L'article s'affiche à droite : le premier qui reste à traiter.
    expect(screen.getByRole('heading', { level: 2, name: RESILIER })).toBeInTheDocument();
    expect(item(RESILIER)).toHaveAttribute('aria-current', 'true');
    expect(document.body.textContent).not.toMatch(TECHNICAL);
    // Aucune réponse hors article : pas d'encart.
    expect(screen.queryByText(/ne figurent? dans aucun article/)).not.toBeInTheDocument();
  });

  it('aucun repli : toutes les catégories ouvertes, sans chevron ni bouton de catégorie', async () => {
    show();
    await screen.findByRole('complementary', { name: 'Articles' });
    expect(list().querySelector('[aria-expanded]')).toBeNull();
    expect(item(DELAI)).toBeInTheDocument();
    expect(item(PARRAINER)).toBeInTheDocument();
    expect(item(RESILIER)).toBeInTheDocument();
  });

  it('un article passe à « Vérifié » : sa dernière phrase traitée, sa catégorie et la progression gagnent 1', async () => {
    api.validatePhrase.mockResolvedValue(reviews.validated());
    show();
    await open(DELAI);
    fireEvent.click(within(article()).getByRole('button', { name: 'C\'est juste' }));
    await waitFor(() => expect(item(DELAI)).toHaveTextContent('Vérifié'));
    const initial = reviews.initial();
    expect(api.validatePhrase).toHaveBeenCalledWith('p1', PLAN_ID, initial.articles[idOf(initial, DELAI)].phrases[0].id);
    expect(category('Contrat et tarifs')).toHaveTextContent('1 / 5');
    expect(screen.getByText('1 article vérifié sur 9')).toBeInTheDocument();
  });

  it('marquer comme vérifié : l\'article passe à « Vérifié », le suivant de la liste s\'ouvre (KD-69)', async () => {
    api.markReviewed.mockResolvedValue(markedReviewed(reviews.initial(), RESILIER));
    show();
    await open(RESILIER);
    fireEvent.click(within(article()).getByRole('button', { name: 'Marquer comme vérifié' }));
    const order = within(list()).getAllByRole('button').map(b => b.textContent ?? '');
    const next = order[order.findIndex(t => t.startsWith(RESILIER)) + 1];
    await waitFor(() => expect(within(list()).getByRole('button', { current: true })).toHaveTextContent(next));
    expect(screen.getByText(`« ${RESILIER} » est vérifié.`)).toBeInTheDocument();
    expect(api.markReviewed).toHaveBeenCalledWith('p1', PLAN_ID, idOf(reviews.initial(), RESILIER));
    expect(item(RESILIER)).toHaveTextContent('Vérifié');
  });

  it('KD-69 dernière phrase traitée : l\'article reste affiché « Vérifié », puis le suivant s\'ouvre seul', async () => {
    api.validatePhrase.mockResolvedValue(reviews.validated());
    show();
    await open(DELAI);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(within(article()).getByRole('button', { name: 'C\'est juste' }));
    expect(await screen.findByText(/Article vérifié\. Le suivant s'ouvre dans un instant\./)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: DELAI })).toBeInTheDocument();
    expect(within(article()).getByText('Vérifié')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(NEXT_ARTICLE_MS + 50); });
    expect(screen.queryByRole('heading', { level: 2, name: DELAI })).not.toBeInTheDocument();
  });

  it('KD-69 agir dans l\'article pendant ce temps : le suivant ne s\'ouvre plus tout seul', async () => {
    api.validatePhrase.mockResolvedValue(reviews.validated());
    show();
    await open(DELAI);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(within(article()).getByRole('button', { name: 'C\'est juste' }));
    await screen.findByText(/Le suivant s'ouvre dans un instant/);
    fireEvent.pointerDown(within(article()).getByRole('button', { name: 'Modifier l\'article' }));
    act(() => { vi.advanceTimersByTime(NEXT_ARTICLE_MS * 2); });
    expect(screen.getByRole('heading', { level: 2, name: DELAI })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Article suivant' }));
    expect(screen.queryByRole('heading', { level: 2, name: DELAI })).not.toBeInTheDocument();
  });

  it('KD-69 au dernier : « Tous les articles sont vérifiés. » et « Choisir la suite » ouvre l\'écran de choix', async () => {
    const all = publication.allReviewed();
    const last = all.categories.flatMap(c => c.articles).slice(-1)[0];
    const before = JSON.parse(JSON.stringify(all)) as ReviewState;
    for (const c of before.categories) for (const i of c.articles) if (i.id === last.id) i.status = 'a_relire';
    before.articles[last.id].status = 'a_relire';
    api.getReview.mockResolvedValue(before);
    api.markReviewed.mockResolvedValue(all);
    show();
    expect(await screen.findByRole('heading', { level: 2, name: last.title })).toBeInTheDocument();
    fireEvent.click(within(article()).getByRole('button', { name: 'Marquer comme vérifié' }));
    const notice = (await screen.findByText('Tous les articles sont vérifiés.')).closest<HTMLElement>('.rv-done')!;
    expect(screen.getByRole('heading', { level: 2, name: last.title })).toBeInTheDocument();
    fireEvent.click(within(notice).getByRole('button', { name: 'Choisir la suite' }));
    expect(await screen.findByRole('radiogroup', { name: 'Que voulez-vous faire de votre base ?' })).toBeInTheDocument();
  });

  it('KD-69 une saisie dont l\'article est supprimé ne bloque pas la suite', async () => {
    const without = reviews.initial();
    const id = idOf(without, RESILIER);
    delete without.articles[id];
    for (const c of without.categories) c.articles = c.articles.filter(i => i.id !== id);
    api.deleteReviewArticle.mockResolvedValue(without);
    show();
    await open(RESILIER);
    fireEvent.click(within(article()).getByRole('button', { name: 'Modifier l\'article' }));
    fireEvent.change(within(article()).getByLabelText('Texte de l\'article'), { target: { value: '<p>En cours</p>' } });
    expect(draftStore.articles('p1')).toHaveLength(1);
    fireEvent.click(within(article()).getByRole('button', { name: 'Autres actions sur l\'article' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Supprimer l\'article' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Supprimer l\'article' }));
    await waitFor(() => expect(draftStore.articles('p1')).toEqual([]));
  });

  it('KD-69 une saisie non enregistrée n\'est jamais perdue : ni en changeant d\'article, ni en quittant l\'écran ; l\'article ne se vérifie pas par-dessus', async () => {
    const { unmount } = show();
    await open(DELAI);
    const bubble = within(article()).getByRole('group', { name: /^Phrase à vérifier/ });
    fireEvent.click(within(bubble).getByRole('button', { name: 'Modifier' }));
    fireEvent.change(within(bubble).getByLabelText('Phrase à corriger'), { target: { value: 'Quinze jours ouvrés.' } });
    fireEvent.click(within(article()).getByRole('button', { name: 'Marquer comme vérifié' }));
    expect(api.markReviewed).not.toHaveBeenCalled();
    await open(RESILIER);
    await open(DELAI);
    expect(within(article()).getByLabelText('Phrase à corriger')).toHaveValue('Quinze jours ouvrés.');
    await open(RESILIER);
    fireEvent.click(within(article()).getByRole('button', { name: 'Modifier l\'article' }));
    fireEvent.change(within(article()).getByLabelText('Texte de l\'article'), { target: { value: '<p>En cours</p>' } });
    unmount();
    show();
    await open(RESILIER);
    expect(within(article()).getByLabelText('Texte de l\'article')).toHaveValue('<p>En cours</p>');
    expect(within(article()).getByText('Votre texte pas encore enregistré a été gardé.')).toBeInTheDocument();
    // L'écran de choix nomme ce qui attend et ne laisse pas continuer.
    fireEvent.click(screen.getByRole('button', { name: 'Choisir la suite' }));
    expect(await screen.findByText(/Une modification n'est pas enregistrée dans/)).toHaveTextContent(`« ${RESILIER} »`);
    expect(screen.getByRole('button', { name: 'Envoyer en relecture' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Revenir aux articles' }));
    await open(RESILIER);
    fireEvent.click(within(article()).getByRole('button', { name: 'Annuler' }));
    expect(draftStore.articles('p1').map(a => a.title)).toEqual([DELAI]);
  });

  it('les réponses qu\'aucun article ne reprend : l\'encart seulement s\'il y en a, avec un lien vers chacune', async () => {
    const r = reviews.initial();
    r.unplacedAnswers = [{ cardId: 'card_1', title: 'Quel délai de rétractation ?' }];
    api.getReview.mockResolvedValue(r);
    show();
    expect(await screen.findByText('1 de vos réponses ne figure dans aucun article')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Quel délai de rétractation ?' }));
    expect(onGoToClarify).toHaveBeenCalledWith('card_1');
  });

  it('sans relecture (rédaction d\'avant, plan rouvert) : l\'affichage d\'avant', async () => {
    api.getReview.mockRejectedValue(new ApiError('REVIEW_NOT_FOUND', 'Aucune relecture pour ce plan.', 404));
    show();
    expect(await screen.findByText('Affichage d\'avant')).toBeInTheDocument();
  });
});

describe('US 5.2 – Vérifier une phrase', () => {
  it('la phrase est surlignée, avec sa bulle : le motif, « C\'est juste », « Modifier », « Voir les sources »', async () => {
    show();
    await open(DELAI);
    const mark = article().querySelector('mark')!;
    expect(mark).toHaveTextContent('La mise en service prend 45 jours, et la résiliation se fait sous 15 jours.');
    const bubble = within(article()).getByRole('group', { name: /^Phrase à vérifier/ });
    expect(bubble).toHaveTextContent('À vérifier : cette phrase réunit deux passages de vos documents.');
    expect(within(bubble).getByRole('button', { name: 'Modifier' })).toBeInTheDocument();
  });

  it('valider : le surlignage disparaît et la phrase compte comme vérifiée', async () => {
    api.validatePhrase.mockResolvedValue(reviews.validated());
    show();
    await open(DELAI);
    fireEvent.click(within(article()).getByRole('button', { name: 'C\'est juste' }));
    await waitFor(() => expect(article().querySelector('mark')).toBeNull());
    expect(within(article()).queryByRole('group', { name: /^Phrase à vérifier/ })).not.toBeInTheDocument();
    expect(article()).toHaveTextContent('La mise en service prend 45 jours, et la résiliation se fait sous 15 jours.');
  });

  it('corriger : « Modifier », la phrase corrigée sur place, Enregistrer ; elle remplace l\'ancienne et compte comme vérifiée', async () => {
    api.correctPhrase.mockResolvedValue(reviews.corrected());
    show();
    await open(PAIEMENT);
    fireEvent.click(within(article()).getByRole('button', { name: 'Modifier' }));
    const field = within(article()).getByLabelText('Phrase à corriger');
    expect(field).toHaveValue('Le prélèvement, la carte bancaire, le chèque et le virement sont acceptés.');
    fireEvent.change(field, { target: { value: 'Le prélèvement, la carte et le virement sont acceptés.' } });
    fireEvent.click(within(article()).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(article()).toHaveTextContent('Le prélèvement, la carte et le virement sont acceptés.'));
    const initial = reviews.initial();
    expect(api.correctPhrase).toHaveBeenCalledWith('p1', PLAN_ID, initial.articles[idOf(initial, PAIEMENT)].phrases[0].id,
      'Le prélèvement, la carte et le virement sont acceptés.');
    expect(article().querySelector('mark')).toBeNull();
    expect(item(PAIEMENT)).toHaveTextContent('Vérifié');
  });

  it('corriger puis Annuler : rien n\'est envoyé, la phrase reste à vérifier ; une phrase vide est refusée sans appel', async () => {
    show();
    await open(PAIEMENT);
    fireEvent.click(within(article()).getByRole('button', { name: 'Modifier' }));
    fireEvent.change(within(article()).getByLabelText('Phrase à corriger'), { target: { value: '  ' } });
    fireEvent.click(within(article()).getByRole('button', { name: 'Enregistrer' }));
    expect(await within(article()).findByText('La phrase corrigée est vide.')).toBeInTheDocument();
    fireEvent.click(within(article()).getByRole('button', { name: 'Annuler' }));
    expect(api.correctPhrase).not.toHaveBeenCalled();
    expect(article().querySelector('mark')).not.toBeNull();
  });

  it('voir les sources : les extraits, avec document et page, se déplient sous la phrase', async () => {
    show();
    await open(DELAI);
    const toggle = within(article()).getByRole('button', { name: 'Voir les sources' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const bubble = within(article()).getByRole('group', { name: /^Phrase à vérifier/ });
    expect(bubble).toHaveTextContent('« Frais de mise en service : 45 jours. »');
    expect(bubble).toHaveTextContent('« Résiliation sous 15 jours. »');
    expect(within(bubble).getAllByText('Grille_tarifaire_2026-09.pdf · page 2')).toHaveLength(2);
  });
});

describe('US 5.3 – Modifier un article', () => {
  it('le haut de l\'article : catégorie, « [Public] · [Usage] », mention KnowDesk ; ni badge « N phrases à vérifier » ; sources en bas', async () => {
    show();
    await open(DELAI);
    expect(within(article()).getByText('Contrat et tarifs')).toBeInTheDocument();
    expect(within(article()).getByRole('button', { name: /Tous les publics · Clients et conseillers/ })).toBeInTheDocument();
    expect(within(article()).getByText('Rédigé par KnowDesk à partir de 1 document')).toBeInTheDocument();
    expect(within(article()).queryByText(/phrases? à vérifier/)).not.toBeInTheDocument();
    expect(within(article()).queryByText('Vérifié')).not.toBeInTheDocument();
    expect(within(article()).getByText('Sources : Grille_tarifaire_2026-09.pdf')).toBeInTheDocument();
    // Le titre lisible d'un document passe avant son nom de fichier.
    fireEvent.click(item(SOUSCRIRE));
    expect(await within(article()).findByText('Sources : Presentation_gamme.pdf, Support de formation des conseillers')).toBeInTheDocument();
  });

  it('menu « ⋯ » : Déplacer vers une catégorie…, Supprimer l\'article ; pas de « Changer le public »', async () => {
    show();
    await open(DELAI);
    fireEvent.click(within(article()).getByRole('button', { name: 'Autres actions sur l\'article' }));
    expect(screen.getAllByRole('menuitem').map(m => m.textContent)).toEqual(['Déplacer vers une catégorie…', 'Supprimer l\'article']);
    expect(screen.queryByRole('menuitem', { name: /public/i })).not.toBeInTheDocument();
  });

  it('modifier tout l\'article : le nouveau texte s\'affiche', async () => {
    const after = markedReviewed(reviews.initial(), RESILIER);
    const id = idOf(after, RESILIER);
    after.articles[id] = { ...after.articles[id], html: '<p>La résiliation se demande depuis l\'espace client, sans frais.</p>', textOrigin: 'utilisateur', modifiedByUser: true };
    api.saveReviewText.mockResolvedValue(after);
    show();
    await open(RESILIER);
    fireEvent.click(within(article()).getByRole('button', { name: 'Modifier l\'article' }));
    const field = within(article()).getByLabelText('Texte de l\'article');
    expect(field).toHaveValue('<p>La résiliation se demande par courrier ou depuis l\'espace client.</p>');
    fireEvent.change(field, { target: { value: '<p>La résiliation se demande depuis l\'espace client, sans frais.</p>' } });
    fireEvent.click(within(article()).getByRole('button', { name: 'Enregistrer' }));
    expect(await within(article()).findByText('La résiliation se demande depuis l\'espace client, sans frais.')).toBeInTheDocument();
    expect(api.saveReviewText).toHaveBeenCalledWith('p1', PLAN_ID, id, '<p>La résiliation se demande depuis l\'espace client, sans frais.</p>');
    expect(within(article()).getByText('Rédigé par KnowDesk à partir de 1 document · modifié par vous')).toBeInTheDocument();
  });

  it('annuler une modification : le texte d\'origine est conservé', async () => {
    show();
    await open(RESILIER);
    fireEvent.click(within(article()).getByRole('button', { name: 'Modifier l\'article' }));
    fireEvent.change(within(article()).getByLabelText('Texte de l\'article'), { target: { value: '<p>Autre texte</p>' } });
    fireEvent.click(within(article()).getByRole('button', { name: 'Annuler' }));
    expect(within(article()).getByText('La résiliation se demande par courrier ou depuis l\'espace client.')).toBeInTheDocument();
    expect(within(article()).queryByText('Autre texte')).not.toBeInTheDocument();
    expect(api.saveReviewText).not.toHaveBeenCalled();
  });

  it('texte refusé (encadré conseillers retiré) : le message du back, l\'éditeur reste ouvert avec le texte saisi', async () => {
    api.saveReviewText.mockRejectedValue(new ApiError(advisorsRefusals.text.code, advisorsRefusals.text.message, 409));
    show();
    await open(SOUSCRIRE);
    fireEvent.click(within(article()).getByRole('button', { name: 'Modifier l\'article' }));
    fireEvent.change(within(article()).getByLabelText('Texte de l\'article'), { target: { value: `<p>La souscription en ligne prend 5 jours. ${RESERVED}</p>` } });
    fireEvent.click(within(article()).getByRole('button', { name: 'Enregistrer' }));
    expect(await within(article()).findByRole('alert')).toHaveTextContent(advisorsRefusals.text.message);
    expect(within(article()).getByLabelText('Texte de l\'article')).toHaveValue(`<p>La souscription en ligne prend 5 jours. ${RESERVED}</p>`);
  });

  it('modifier le public et l\'usage : l\'étiquette ouvre le panneau, Enregistrer ; l\'article n\'est plus montré aux clients', async () => {
    api.updateReviewArticle.mockResolvedValue(reviews.usage());
    show();
    await open(SOUSCRIRE);
    fireEvent.click(within(article()).getByRole('button', { name: /Tous les publics · Clients et conseillers/ }));
    const panel = screen.getByRole('dialog', { name: 'Public et usage de l\'article' });
    expect(within(panel).getByText('Un article réservé aux conseillers ne sera jamais montré aux clients.')).toBeInTheDocument();
    expect(within(panel).getAllByRole('option').map(o => o.textContent)).toEqual([
      'Tous les publics', 'Particuliers', 'Professionnels', 'Collectivités', 'Clients et conseillers', 'Réservé aux conseillers',
    ]);
    fireEvent.change(within(panel).getByLabelText('Public'), { target: { value: 'Professionnels' } });
    fireEvent.change(within(panel).getByLabelText('Usage'), { target: { value: 'conseillers' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(within(article()).getByRole('button', { name: /Professionnels · Réservé aux conseillers/ })).toBeInTheDocument());
    expect(api.updateReviewArticle).toHaveBeenCalledWith('p1', PLAN_ID, idOf(reviews.initial(), SOUSCRIRE), { audience: 'Professionnels', usage: 'conseillers' });
    expect(screen.queryByRole('dialog', { name: 'Public et usage de l\'article' })).not.toBeInTheDocument();
  });

  it('annuler la modification du public : le panneau se ferme, l\'étiquette garde l\'ancienne valeur', async () => {
    show();
    await open(SOUSCRIRE);
    fireEvent.click(within(article()).getByRole('button', { name: /Tous les publics · Clients et conseillers/ }));
    const panel = screen.getByRole('dialog', { name: 'Public et usage de l\'article' });
    fireEvent.change(within(panel).getByLabelText('Usage'), { target: { value: 'conseillers' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(article()).getByRole('button', { name: /Tous les publics · Clients et conseillers/ })).toBeInTheDocument();
    expect(api.updateReviewArticle).not.toHaveBeenCalled();
  });

  it('usage refusé (partie conseillers manquante) : le message du back dans le panneau, qui reste ouvert', async () => {
    api.updateReviewArticle.mockRejectedValue(new ApiError(advisorsRefusals.usage.code, advisorsRefusals.usage.message, 409));
    show();
    await open(RECLAMATION);
    fireEvent.click(within(article()).getByRole('button', { name: /Tous les publics · Réservé aux conseillers/ }));
    const panel = screen.getByRole('dialog', { name: 'Public et usage de l\'article' });
    fireEvent.change(within(panel).getByLabelText('Usage'), { target: { value: 'clients_conseillers' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Enregistrer' }));
    expect(await within(panel).findByRole('alert')).toHaveTextContent(advisorsRefusals.usage.message);
    expect(api.updateReviewArticle).toHaveBeenCalledWith('p1', PLAN_ID, idOf(reviews.initial(), RECLAMATION), { usage: 'clients_conseillers' });
  });

  it('déplacer vers une catégorie', async () => {
    const initial = reviews.initial();
    api.moveReviewArticle.mockResolvedValue(initial);
    show();
    await open(DELAI);
    fireEvent.click(within(article()).getByRole('button', { name: 'Autres actions sur l\'article' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Déplacer vers une catégorie…' }));
    const target = initial.categories.find(c => c.name === 'Réclamations')!;
    fireEvent.change(within(article()).getByLabelText('Déplacer vers la catégorie'), { target: { value: target.id } });
    fireEvent.click(within(article()).getByRole('button', { name: 'Déplacer' }));
    await waitFor(() => expect(api.moveReviewArticle).toHaveBeenCalledWith('p1', PLAN_ID, idOf(initial, DELAI), { categoryId: target.id }));
  });

  it('supprimer : confirmation en rouge, puis celle du back quand l\'article porte seul une réponse', async () => {
    const after = reviews.initial();
    const id = idOf(after, DELAI);
    delete after.articles[id];
    for (const c of after.categories) { c.articles = c.articles.filter(i => i.id !== id); c.total = c.articles.length; }
    after.summary.total = 8;
    api.deleteReviewArticle
      .mockRejectedValueOnce(new ApiError(refusals.hasAnswers.code, refusals.hasAnswers.message, 409))
      .mockResolvedValueOnce(after);
    show();
    await open(DELAI);
    fireEvent.click(within(article()).getByRole('button', { name: 'Autres actions sur l\'article' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Supprimer l\'article' }));
    let dialog = screen.getByRole('dialog', { name: 'Supprimer l\'article ?' });
    expect(dialog).toHaveTextContent(`L'article « ${DELAI} » et son texte seront supprimés.`);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer l\'article' }));
    dialog = await screen.findByRole('dialog', { name: 'Supprimer l\'article ?' });
    await waitFor(() => expect(dialog).toHaveTextContent(refusals.hasAnswers.message));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer l\'article' }));
    await waitFor(() => expect(screen.getByText('0 article vérifié sur 8')).toBeInTheDocument());
    expect(api.deleteReviewArticle.mock.calls.map(c => c[3])).toEqual([false, true]);
    expect(within(list()).queryByRole('button', { name: new RegExp(`^${esc(DELAI)}`) })).not.toBeInTheDocument();
  });
});

describe('Partie réservée aux conseillers', () => {
  it('le contenu de l\'encadré est rendu dans `InternalCard` « Réservé aux conseillers », et jamais hors de lui', async () => {
    show();
    await open(SOUSCRIRE);
    const card = article().querySelector('.internal-card')!;
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).getByText('Réservé aux conseillers')).toBeInTheDocument();
    expect(card).toHaveTextContent(RESERVED);
    const shown = within(article()).getAllByText(RESERVED);
    expect(shown).toHaveLength(1);
    expect(shown.every(el => el.closest('.internal-card') !== null)).toBe(true);
    // La partie publique reste hors de la carte.
    expect(within(article()).getByText('La souscription en ligne prend 5 jours.').closest('.internal-card')).toBeNull();
    expect(article().querySelector('[data-type="conseillers"]')).toBeNull();
  });

  it('une phrase à vérifier dans l\'encadré garde sa bulle dans la carte ; aucune balise hors liste blanche n\'est rendue', async () => {
    const r = reviews.initial();
    const id = idOf(r, SOUSCRIRE);
    const phrase = { ...r.articles[idOf(r, DELAI)].phrases[0], id: 'ph-x', text: RESERVED };
    r.articles[id] = {
      ...r.articles[id], status: 'a_verifier', phrases: [phrase],
      html: `<p>La souscription en ligne prend 5 jours.<script>alert(1)</script></p><div data-type="conseillers"><p><mark data-phrase-id="ph-x">${RESERVED}</mark></p><p><a href="javascript:alert(1)">piège</a></p></div>`,
    };
    api.getReview.mockResolvedValue(r);
    show();
    await open(SOUSCRIRE);
    const card = article().querySelector('.internal-card') as HTMLElement;
    expect(card.querySelector('mark')).toHaveTextContent(RESERVED);
    expect(within(card).getByRole('group', { name: /^Phrase à vérifier/ })).toBeInTheDocument();
    expect(article().querySelector('script')).toBeNull();
    expect(article().querySelector('a')).toBeNull();
    expect(within(article()).getAllByText(RESERVED).every(el => el.closest('.internal-card') !== null)).toBe(true);
  });
});

describe('US 5.4 – Rédiger un article sans source', () => {
  it('l\'article vide rappelle qu\'aucun passage ne répond et ce qu\'il doit couvrir, avec le repère « Vide »', async () => {
    show();
    await open(PARRAINER);
    expect(within(article()).getByText('Aucun passage de vos documents ne répond à cette question. Rédigez la réponse vous-même, ou ajoutez un document qui en parle.')).toBeInTheDocument();
    expect(within(article()).getByText(/Les conditions du parrainage et ce que reçoit le parrain\./).closest('span')).toHaveTextContent('Cet article doit couvrir : Les conditions du parrainage');
    expect(within(article()).getByText('S\'il reste vide, l\'article ne sera pas publié : il sera dans votre base, en relecture, avec le repère « Vide ».')).toBeInTheDocument();
    expect(within(article()).getByText('Vide')).toBeInTheDocument();
    expect(within(article()).queryByText(/Rédigé par KnowDesk/)).not.toBeInTheDocument();
    expect(within(article()).getByLabelText('Texte de l\'article')).toHaveAttribute('placeholder', 'Rédigez ici la réponse que les conseillers donneront au client.');
  });

  it('rédiger un article sans source : texte saisi, « Enregistrer l\'article » ; il passe à « Vérifié »', async () => {
    api.saveReviewText.mockResolvedValue(reviews.written());
    show();
    await open(PARRAINER);
    fireEvent.click(within(article()).getByRole('button', { name: 'Enregistrer l\'article' }));
    expect(await within(article()).findByRole('alert')).toHaveTextContent('Rédigez le texte de l\'article avant de l\'enregistrer.');
    expect(api.saveReviewText).not.toHaveBeenCalled();
    fireEvent.change(within(article()).getByLabelText('Texte de l\'article'), { target: { value: '<p>Le parrainage se fait depuis l\'espace client.</p>' } });
    fireEvent.click(within(article()).getByRole('button', { name: 'Enregistrer l\'article' }));
    await waitFor(() => expect(item(PARRAINER)).toHaveTextContent('Vérifié'));
    expect(api.saveReviewText).toHaveBeenCalledWith('p1', PLAN_ID, idOf(reviews.initial(), PARRAINER), '<p>Le parrainage se fait depuis l\'espace client.</p>');
    expect(within(article()).getByText('Le parrainage se fait depuis l\'espace client.')).toBeInTheDocument();
    expect(screen.getByText('1 article vérifié sur 9')).toBeInTheDocument();
  });

  it('« Ajouter un document à la place » mène à l\'étape 1', async () => {
    show();
    await open(PARRAINER);
    fireEvent.click(within(article()).getByRole('button', { name: 'Ajouter un document à la place' }));
    expect(onGoToDocuments).toHaveBeenCalled();
  });
});

describe('US 5.5 – Ajouter un article après la rédaction', () => {
  it('titre obligatoire, sans appel', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: '+ Ajouter un article' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter et rédiger' }));
    expect(await screen.findByText('Ajoutez un titre pour créer l\'article.')).toBeInTheDocument();
    expect(api.addReviewArticle).not.toHaveBeenCalled();
  });

  it('ajouter un article (titre, catégorie, public) : il apparaît « En rédaction » dans sa catégorie ; les autres restent ; on continue à relire ; puis « À vérifier »', async () => {
    const initial = reviews.initial();
    const adding = reviews.adding();
    api.addReviewArticle.mockResolvedValue(adding);
    show();
    fireEvent.click(await screen.findByRole('button', { name: '+ Ajouter un article' }));
    const form = screen.getByRole('form', { name: 'Nouvel article' });
    fireEvent.change(within(form).getByLabelText('Titre, formulé comme la question du client'), { target: { value: BON } });
    fireEvent.change(within(form).getByLabelText('Ce que l\'article doit couvrir (facultatif)'), { target: { value: 'Les étapes' } });
    const tarifs = initial.categories.find(c => c.name === 'Contrat et tarifs')!;
    fireEvent.change(within(form).getByLabelText('Catégorie'), { target: { value: tarifs.id } });
    fireEvent.change(within(form).getByLabelText('Public'), { target: { value: 'Collectivités' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Ajouter et rédiger' }));

    expect(await screen.findByRole('heading', { name: 'Rédaction en cours' })).toBeInTheDocument();
    expect(api.addReviewArticle).toHaveBeenCalledWith('p1', PLAN_ID, { title: BON, covers: 'Les étapes', categoryId: tarifs.id, audience: 'Collectivités' });
    expect(article()).toHaveTextContent(`Nous cherchons les sources et rédigeons « ${BON} ». Vous pouvez continuer à vérifier les autres articles.`);
    expect(item(BON)).toHaveTextContent('En rédaction');
    expect(category('Contrat et tarifs')).toHaveTextContent('0 / 6');
    expect(screen.getByText('0 article vérifié sur 10')).toBeInTheDocument();
    // Les autres articles restent tels quels ; on continue à relire.
    expect(item(DELAI)).toHaveTextContent('1 phrase à vérifier');
    fireEvent.click(item(DELAI));
    expect(await screen.findByRole('heading', { level: 2, name: DELAI })).toBeInTheDocument();

    // La relecture se relit tant qu'un article se rédige ; la rédaction finie, « À vérifier ».
    api.getReview.mockResolvedValue(reviews.added());
    await waitFor(() => expect(item(BON)).toHaveTextContent('À vérifier'), { timeout: REVIEW_POLL_MS * 2 });
    fireEvent.click(item(BON));
    expect(await within(article()).findByText('Collectivités · Clients et conseillers')).toBeInTheDocument();
    expect(within(article()).getByText('Ajouté par vous')).toBeInTheDocument();
    expect(within(article()).getByText('Rédigé par KnowDesk à partir de 2 documents')).toBeInTheDocument();
  });
});

describe('« Revenir au plan » (réorganisation complète)', () => {
  it('toujours une confirmation d\'abord, sans rouge ; « Annuler » ne rouvre rien', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Revenir au plan' }));
    const dialog = screen.getByRole('dialog', { name: 'Revenir au plan ?' });
    expect(dialog).toHaveTextContent('Le plan redeviendra modifiable. Quand vous le validerez de nouveau, tous les articles seront rédigés à nouveau.');
    expect(within(dialog).getByRole('button', { name: 'Revenir au plan' }).className).not.toMatch(/danger/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.reopenPlan).not.toHaveBeenCalled();
  });

  it('sans travail de relecture : après la confirmation, l\'étape 4', async () => {
    api.reopenPlan.mockResolvedValue(reopen.board());
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Revenir au plan' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Revenir au plan ?' })).getByRole('button', { name: 'Revenir au plan' }));
    await waitFor(() => expect(onOpenPlan).toHaveBeenCalled());
    expect(api.reopenPlan).toHaveBeenCalledTimes(1);
    expect(api.reopenPlan).toHaveBeenCalledWith('p1', PLAN_ID, false);
  });

  it('du travail serait effacé : le message du back, la confirmation d\'effacement, puis `resetReview`, puis l\'étape 4', async () => {
    api.reopenPlan
      .mockRejectedValueOnce(new ApiError(reopen.refusal.code, reopen.refusal.message, 409))
      .mockResolvedValueOnce(reopen.board());
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Revenir au plan' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Revenir au plan ?' })).getByRole('button', { name: 'Revenir au plan' }));
    const dialog = await screen.findByRole('dialog', { name: 'Effacer votre travail de vérification ?' });
    expect(dialog).toHaveTextContent(reopen.refusal.message);
    expect(onOpenPlan).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Effacer et revenir au plan' }));
    await waitFor(() => expect(onOpenPlan).toHaveBeenCalled());
    expect(api.reopenPlan.mock.calls.map(c => c[2])).toEqual([false, true]);
  });
});
