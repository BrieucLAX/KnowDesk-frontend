import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('../../api/onboardingApi', () => ({
  onboardingApi: {
    getUpdates: vi.fn(), prepareUpdates: vi.fn(), acceptUpdate: vi.fn(), refuseUpdate: vi.fn(), undoUpdate: vi.fn(),
    saveUpdateText: vi.fn(), addNewArticle: vi.fn(), discardNewArticle: vi.fn(), updateReviewArticle: vi.fn(),
    validatePhrase: vi.fn(), correctPhrase: vi.fn(), getPublication: vi.fn(), publish: vi.fn(), inviteReviewers: vi.fn(),
  },
}));

import { onboardingApi } from '../../api/onboardingApi';
import { ApiError } from '../../../../shared/lib/apiClient';
import { ActionBarHost } from '../../../../shared/components/ui/ActionBar';
import { mockViewportWidth } from '../../../../test/matchMedia';
import { readSources } from '../../../../test/readSources';
import { UpdatesStep } from './UpdatesStep';
import { UpdatesPublication } from './UpdatesPublication';
import { progressLabel, type UpdatesState } from '../../lib/updates';
import type { PublicationState } from '../../lib/publication';
import BEFORE_ANSWERS from '../../fixtures/base-updates/updates-avant-reponses.json';
import READY from '../../fixtures/base-updates/updates-pretes.json';
import TREATED from '../../fixtures/base-updates/updates-traitees.json';
import BEFORE_PUBLICATION from '../../fixtures/base-updates/updates-avant-publication.json';
import PUBLICATION_BEFORE from '../../fixtures/base-updates/publication-avant.json';
import PUBLICATION_DONE from '../../fixtures/base-updates/publication-mises-a-jour.json';

/**
 * KD-20, lot 3b : parcours 3, étapes « Mises à jour » (KD-30) et « Publication » (KD-31), sur les
 * réponses réelles du back local (`fixtures/base-updates/*.json` : base fictive « Ondine Eau »,
 * analyse « Ondine 2027 », réponses du porteur du 11/12, mises à jour réelles du pipeline).
 */
const api = vi.mocked(onboardingApi);
const clone = <T,>(v: unknown): T => JSON.parse(JSON.stringify(v)) as T;
const JANUARY = 'à partir du 1er janvier 2027';

function renderStep(state: unknown) {
  api.getUpdates.mockResolvedValue(clone<UpdatesState>(state));
  const onContinue = vi.fn();
  render(<ActionBarHost><UpdatesStep projectId="p1" onContinue={onContinue} /></ActionBarHost>);
  return { onContinue };
}
const list = () => screen.getByRole('complementary', { name: 'Mises à jour' });
const block = (name: RegExp) => within(list()).getByRole('group', { name });
const open = (title: string) => fireEvent.click(within(list()).getByRole('button', { name: new RegExp(`^${title}`) }));

let restore: () => void = () => {};
beforeEach(() => {
  restore = mockViewportWidth(1440);
  for (const fn of Object.values(api)) fn.mockReset();
});
afterEach(() => restore());

describe('KD-30 : préparer les mises à jour', () => {
  it('tant qu\'une question obligatoire attend : « Préparer les mises à jour » grisé, avec le message du back', async () => {
    renderStep(BEFORE_ANSWERS);
    expect(await screen.findByRole('heading', { name: 'Préparer les mises à jour de votre base' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Préparer les mises à jour' })).toBeDisabled();
    expect(screen.getByText('2 questions obligatoires attendent votre réponse avant les mises à jour.')).toBeInTheDocument();
  });

  it('préparer de nouveau après des choix : confirmation qui dit ce qui sera effacé', async () => {
    const state = clone<UpdatesState>(TREATED);
    state.answersChanged = true;
    renderStep(state);
    api.prepareUpdates.mockRejectedValueOnce(new ApiError('UPDATES_WOULD_BE_ERASED', 'Préparer de nouveau les mises à jour ? Vous en avez déjà traité 2. Vos choix seront effacés.', 409));
    fireEvent.click(await screen.findByRole('button', { name: 'Préparer de nouveau les mises à jour' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Vous en avez déjà traité 2. Vos choix seront effacés.');
    api.prepareUpdates.mockResolvedValueOnce(clone(READY));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Préparer de nouveau' }));
    await waitFor(() => expect(api.prepareUpdates).toHaveBeenLastCalledWith('p1', true));
  });
});

describe('KD-30 : la liste en trois blocs, tous visibles', () => {
  it('articles modifiés, nouveaux articles proposés, articles inchangés ; « 0 mise à jour traitée sur 6 »', async () => {
    renderStep(READY);
    await screen.findByRole('complementary', { name: 'Mises à jour' });
    expect(within(block(/Articles modifiés/)).getAllByRole('button')).toHaveLength(4);
    expect(within(block(/Nouveaux articles proposés/)).getAllByRole('button')).toHaveLength(2);
    expect(within(block(/Articles inchangés/)).getAllByRole('button')).toHaveLength(35);
  });

  it('retours du 11/12, point 6 : les articles inchangés rangés par catégorie, la FAQ à part', async () => {
    renderStep(READY);
    await screen.findByRole('complementary', { name: 'Mises à jour' });
    const unchanged = block(/Articles inchangés/);
    expect(within(unchanged).getByRole('heading', { level: 3 })).toHaveTextContent('20 · 15 questions');
    const groups = within(unchanged).getAllByRole('heading', { level: 4 }).map(h => h.firstChild?.textContent);
    expect(groups).toEqual(['Abonnement et contrat', 'Facturation et paiement', 'Interventions et compteur', 'Service client', 'FAQ']);
    const faq = (() => { const h = within(unchanged).getAllByRole('heading', { level: 4 }); return h[h.length - 1]; })().closest('li')!;
    expect(within(faq).getAllByRole('button')).toHaveLength(15);
    expect(screen.getAllByText('0 mise à jour traitée sur 6').length).toBeGreaterThan(0);
    expect(within(block(/Articles modifiés/)).getAllByText('À traiter')).toHaveLength(4);
  });
});

describe('KD-30 : un article modifié', () => {
  it('texte actuel et texte proposé côte à côte, seul ce qui change surligné ; la valeur à venir à côté de l\'actuelle', async () => {
    renderStep(READY);
    await screen.findByRole('complementary', { name: 'Mises à jour' });
    open('Tarifs 2026');
    const current = screen.getByRole('region', { name: 'Texte actuel' });
    const proposed = screen.getByRole('region', { name: 'Texte proposé' });
    expect(current).toHaveTextContent('48,00 €');
    expect(current).not.toHaveTextContent('52,00');
    const added = proposed.querySelectorAll('mark.rv-change--new');
    expect([...added].map(m => m.textContent)).toEqual([`, puis 52,00 € ${JANUARY}`, `, puis 2,30 € ${JANUARY}`]);
    // Le reste mot pour mot.
    expect(proposed).toHaveTextContent('Les tarifs s\'appliquent aux consommations à partir du 1er janvier 2026.');
    expect(proposed).toHaveTextContent('Les montants sont exprimés TTC.');
  });

  it('chaque changement dit sa source : la question réglée par KnowDesk, l\'article de la base et le document', async () => {
    renderStep(READY);
    await screen.findByRole('complementary', { name: 'Mises à jour' });
    open('Tarifs 2026');
    const changes = screen.getByRole('region', { name: 'Changements' });
    const first = within(changes).getAllByRole('listitem')[0];
    expect(first).toHaveTextContent('Avant : Abonnement annuel · 48,00 €');
    expect(first).toHaveTextContent(`Après : Abonnement annuel · 48,00 €, puis 52,00 € ${JANUARY}`);
    expect(first).toHaveTextContent('Question « Prix de l\'abonnement annuel », réglée par KnowDesk selon vos règles');
    fireEvent.click(within(first).getByRole('button', { name: /Voir les sources/ }));
    expect(first).toHaveTextContent('article « Tarifs 2026 » de votre base');
    expect(first).toHaveTextContent('Grille tarifaire 2027.docx · Grille tarifaire 2027');
  });

  it('ce qu\'un document interne ajoute est dans l\'encadré « Réservé aux conseillers »', async () => {
    renderStep(READY);
    await screen.findByRole('complementary', { name: 'Mises à jour' });
    open('Traiter une réclamation');
    const proposed = screen.getByRole('region', { name: 'Texte proposé' });
    expect(within(proposed).getByText('Réservé aux conseillers')).toBeInTheDocument();
    expect(proposed).toHaveTextContent('intervention sur place');
    expect(screen.getByRole('region', { name: 'Changements' })).toHaveTextContent('Réservé aux conseillers');
  });

  it('« Accepter » : la progression avance ; « Refuser » ; « Revenir sur ma décision »', async () => {
    renderStep(READY);
    await screen.findByRole('complementary', { name: 'Mises à jour' });
    open('Tarifs 2026');
    const accepted = clone<UpdatesState>(READY);
    accepted.modified[2].status = 'acceptee';
    accepted.progress = { treated: 1, total: 6 };
    api.acceptUpdate.mockResolvedValue(accepted);
    fireEvent.click(screen.getByRole('button', { name: 'Accepter' }));
    await waitFor(() => expect(api.acceptUpdate).toHaveBeenCalledWith('p1', READY.modified[2].id));
    expect(await screen.findAllByText(progressLabel({ treated: 1, total: 6 }))).not.toHaveLength(0);
    expect(within(block(/Articles modifiés/)).getByRole('button', { name: /Tarifs 2026/ })).toHaveTextContent('Acceptée');
    api.undoUpdate.mockResolvedValue(clone(READY));
    fireEvent.click(screen.getByRole('button', { name: 'Revenir sur ma décision' }));
    await waitFor(() => expect(api.undoUpdate).toHaveBeenCalledWith('p1', READY.modified[2].id));
    api.refuseUpdate.mockResolvedValue(clone(READY));
    fireEvent.click(await screen.findByRole('button', { name: 'Refuser' }));
    await waitFor(() => expect(api.refuseUpdate).toHaveBeenCalledWith('p1', READY.modified[2].id));
  });

  it('« Modifier » : l\'éditeur sur le texte proposé ; « Enregistrer et accepter » ; « Modifiée par vous » ensuite', async () => {
    renderStep(READY);
    await screen.findByRole('complementary', { name: 'Mises à jour' });
    open('Difficultés de paiement');
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }));
    expect(await screen.findByRole('textbox')).toBeInTheDocument();
    api.saveUpdateText.mockResolvedValue(clone(TREATED));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer et accepter' }));
    await waitFor(() => expect(api.saveUpdateText).toHaveBeenCalledWith('p1', READY.modified[0].id, expect.stringContaining('échéancier')));
    expect(await within(block(/Articles modifiés/)).findByText('Modifiée par vous')).toBeInTheDocument();
  });
});

describe('KD-30 : un nouvel article proposé', () => {
  it('rédigé par KnowDesk à partir de ses documents ; « Ajouter à la base » dans la catégorie choisie, ou « Écarter »', async () => {
    renderStep(READY);
    await screen.findByRole('complementary', { name: 'Mises à jour' });
    open('Offre Ondine Sérénité');
    expect(screen.getByText('Rédigé par KnowDesk à partir de 1 document')).toBeInTheDocument();
    expect(screen.getByText(/catégorie proposée : Abonnement et contrat/)).toBeInTheDocument();
    const category = screen.getByRole('combobox', { name: 'Catégorie' }) as HTMLSelectElement;
    expect(category.selectedOptions[0].textContent).toBe('Abonnement et contrat');
    const service = READY.categories.find(c => c.name === 'Service client')!;
    fireEvent.change(category, { target: { value: service.id } });
    api.addNewArticle.mockResolvedValue(clone(READY));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter à la base' }));
    await waitFor(() => expect(api.addNewArticle).toHaveBeenCalledWith('p1', READY.added[0].id, service.id));
    open('Délai de remboursement d\'un trop-perçu');
    // Retours du 11/12, points 2 et 3 : phrases complètes, à vérifier, dans une catégorie de la base.
    expect(screen.getByText(/catégorie proposée : Facturation et paiement/)).toBeInTheDocument();
    expect(screen.getByText(/Le remboursement d'un trop-perçu .*sous 15 jours\./)).toBeInTheDocument();
    const refund = READY.added.find(a => a.title === 'Délai de remboursement d\'un trop-perçu')!;
    expect(refund.phrases.map(p => p.motive)).toEqual([
      'Rédigée par KnowDesk d\'après votre réponse : « 15 jours pour le moment, puis 30 jours à compter du 1er janvier 2027 ».',
      'Rédigée par KnowDesk d\'après votre réponse : « 15 jours pour le moment, puis 30 jours à compter du 1er janvier 2027 ».',
    ]);
    expect(document.querySelectorAll('.rv-detail mark[data-phrase-id]')).toHaveLength(2);
    api.discardNewArticle.mockResolvedValue(clone(READY));
    fireEvent.click(screen.getByRole('button', { name: 'Écarter' }));
    await waitFor(() => expect(api.discardNewArticle).toHaveBeenCalledWith('p1', READY.added[1].id));
  });

  it('un article inchangé est visible, sans repliage, et le dit', async () => {
    renderStep(READY);
    await screen.findByRole('complementary', { name: 'Mises à jour' });
    open('Changer de titulaire');
    expect(screen.getByText('Inchangé')).toBeInTheDocument();
    expect(screen.getByText(/sera publié tel qu'il est, sans être signalé aux relecteurs/)).toBeInTheDocument();
  });

  it('« Continuer vers la publication »', async () => {
    const { onContinue } = renderStep(READY);
    fireEvent.click(await screen.findByRole('button', { name: /Continuer vers la publication/ }));
    expect(onContinue).toHaveBeenCalled();
  });
});

describe('relecture indépendante', () => {
  it('base publiée : les mises à jour se lisent, sans bouton pour les traiter', async () => {
    const state = clone<UpdatesState>(BEFORE_PUBLICATION);
    state.published = true;
    renderStep(state);
    await screen.findByRole('complementary', { name: 'Mises à jour' });
    open('Tarifs 2026');
    expect(screen.getByText('La création de votre base est déjà lancée : ces mises à jour ne se modifient plus.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accepter' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Refuser' })).not.toBeInTheDocument();
    open('Délai de remboursement d\'un trop-perçu');
    expect(screen.queryByRole('button', { name: 'Ajouter à la base' })).not.toBeInTheDocument();
  });

  it('analyse relancée : il faut préparer de nouveau les mises à jour', async () => {
    const state = clone<UpdatesState>(READY);
    state.answersChanged = true;
    state.staleAnalysis = true;
    renderStep(state);
    expect(await screen.findByText(/Votre analyse a été relancée depuis la préparation de ces mises à jour/)).toBeInTheDocument();
  });
});

describe('KD-31 : publication', () => {
  it('l\'écran de choix : mises à jour décidées = vérifiées, non traitée = à vérifier, le reste repris tel quel ; jamais bloqué', async () => {
    api.getUpdates.mockResolvedValue(clone(BEFORE_PUBLICATION));
    api.getPublication.mockResolvedValue(clone<PublicationState>(PUBLICATION_BEFORE));
    const onGoToUpdates = vi.fn();
    const onHead = vi.fn();
    render(<ActionBarHost><UpdatesPublication projectId="p1" knowledgeEnabled onGoToUpdates={onGoToUpdates} onHead={onHead} /></ActionBarHost>);
    expect(await screen.findByText('4 articles vérifiés')).toBeInTheDocument();
    expect(screen.getByText('20 repris tels quels')).toBeInTheDocument();
    expect(screen.getByText('1 à vérifier')).toBeInTheDocument();
    expect(screen.getByText('15 FAQ reprises telles quelles')).toBeInTheDocument();
    // Une mise à jour non traitée et un nouvel article proposé se disent à part ; jamais un nombre nul.
    const recap = screen.getByRole('region', { name: 'Votre base mise à jour' });
    expect(within(recap).getAllByRole('listitem').map(li => li.textContent)).toEqual([
      '2 articles mis à jour', '1 nouvel article ajouté', '1 mise à jour non traitée, non appliquée',
      '1 nouvel article proposé, pas ajouté à votre base', 'Le reste de votre base est repris tel quel.',
    ]);
    expect(onHead).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Vos 25 articles et 15 FAQ sont prêts. Que voulez-vous en faire ?' }));
    fireEvent.click(screen.getByRole('button', { name: 'Revoir l\'article restant' }));
    expect(onGoToUpdates).toHaveBeenCalled();
    api.publish.mockResolvedValue(clone(PUBLICATION_DONE));
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer en relecture' }));
    await waitFor(() => expect(api.publish).toHaveBeenCalledWith('p1', BEFORE_PUBLICATION.planId, { next: 'review' }));
    expect(await screen.findByRole('heading', { name: 'Invitez vos relecteurs' })).toBeInTheDocument();
    // Point 5 : « Aller à ma base » une seule fois au plus.
    expect(screen.queryAllByRole('button', { name: 'Aller à ma base' }).length).toBeLessThan(2);
  });

  it('une base créée avant KD-79 garde les pastilles de ses mises à jour', async () => {
    api.getUpdates.mockResolvedValue(clone(BEFORE_PUBLICATION));
    const done = clone<PublicationState>(PUBLICATION_DONE);
    api.getPublication.mockResolvedValue({ ...done, summary: { ...done.summary!, tally: null } });
    render(<ActionBarHost><UpdatesPublication projectId="p1" knowledgeEnabled onOpenKnowledge={() => {}} onGoToUpdates={() => {}} /></ActionBarHost>);
    expect(await screen.findByText('2 articles mis à jour · signalés')).toBeInTheDocument();
    expect(screen.getByText('22 articles repris tels quels')).toBeInTheDocument();
  });
});

describe('retours du 11/12, point 7 : « 48,00 € , puis »', () => {
  it('le texte proposé : la marque d\'un changement n\'ajoute aucun espace avant ni après lui', () => {
    const css = Object.values(readSources(n => n === 'updates.css'))[0] ?? '';
    const rule = /\.rv-change \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/padding: 1px 0;/);
    // Le texte proposé du back colle la marque à la valeur : « 48,00 €<mark>, puis … ».
    const tariffs = READY.modified.find(m => m.title === 'Tarifs 2026')!;
    expect(tariffs.proposedHtml).toContain('48,00 €<mark data-change="chg_1">, puis 52,00 € à partir du 1er janvier 2027</mark>');
  });
});
