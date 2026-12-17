import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('../../api/onboardingApi', () => ({
  onboardingApi: {
    getProject: vi.fn(), renameProject: vi.fn(), setJourney: vi.fn(), getBaseImport: vi.fn(), uploadBase: vi.fn(),
    getNotice: vi.fn(), acceptNotice: vi.fn(),
    getPlanBoard: vi.fn(), updateBoardArticle: vi.fn(), moveBoardArticle: vi.fn(), mergeBoardArticle: vi.fn(),
    splitBoardArticle: vi.fn(), deleteBoardArticle: vi.fn(), addBoardArticle: vi.fn(), addBoardCategory: vi.fn(),
    renameBoardCategory: vi.fn(), suggestBoardArticles: vi.fn(), acceptBoardSuggestion: vi.fn(), validatePlan: vi.fn(),
    listDocuments: vi.fn(), listDocumentTypes: vi.fn(), uploadDocuments: vi.fn(), deleteDocument: vi.fn(), updateDocument: vi.fn(),
    getReview: vi.fn(), updateReviewArticle: vi.fn(), markReviewed: vi.fn(), saveReviewText: vi.fn(),
    getPublication: vi.fn(), publish: vi.fn(), inviteReviewers: vi.fn(),
  },
}));
vi.mock('../../../editor/components/RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea aria-label="Texte de l'article" value={value} onChange={e => onChange(e.target.value)} />
  ),
}));

import { onboardingApi } from '../../api/onboardingApi';
import { ApiError } from '../../../../shared/lib/apiClient';
import { useAuthStore } from '../../../../store/authStore';
import { mockViewportWidth } from '../../../../test/matchMedia';
import type { AuthSession } from '../../../auth/types';
import { canChangeJourney, OnboardingProjectPage, type ProjectTab } from '../OnboardingProjectPage';
import { BaseImportStep } from './BaseImportStep';
import { PlanBoardView } from '../plan/PlanBoardView';
import { ReviewView } from '../review/ReviewView';
import type { OnboardingProject } from '../../types';
import type { BaseImportState } from '../../lib/baseImport';
import type { PlanBoard } from '../../lib/planBoard';
import type { ReviewState } from '../../lib/review';
import type { PublicationState } from '../../lib/publication';
import NEW_PROJECT from '../../fixtures/base/projet-nouveau.json';
import BASE_PROJECT from '../../fixtures/base/projet-parcours-base.json';
import IMPORTED from '../../fixtures/base/base-importee.json';
import PLAN from '../../fixtures/base/plan-base-importee.json';
import REVIEW from '../../fixtures/base/relecture-base-importee.json';
import { publication } from '../../fixtures';
import PUBLISHED from '../../fixtures/base/publication-base-importee.json';
import RESET_REFUSED from '../../fixtures/base/parcours-changement-refuse.json';

/**
 * KD-20, parcours 1 « Intégrer ma base existante » (US 1 à 6, KD-21 à KD-26) : les scénarios
 * d'acceptance, sur les réponses réelles du back local (fixtures/base/*.json, export Notion fictif
 * « Ondine Eau », 2026-12-10). Rien n'y est inventé, sauf un intertitre ajouté pour « Séparer ».
 */
const api = vi.mocked(onboardingApi);
const clone = <T,>(v: unknown): T => JSON.parse(JSON.stringify(v)) as T;
const session: AuthSession = {
  user:         { id: 'u1', email: 'admin@fixtures.local', role: 'admin', onboardingDone: true, emailVerified: true },
  organization: { id: 'o1', name: 'Ondine Eau', slug: 'ondine', plan: 'free', enabledModules: ['onboarding', 'knowledge', 'faqs'] },
};
const NOTICE = { version: 'v', text: 'Texte', sha256: 'h', acceptedAt: '2026-12-10T08:00:00Z' };

function renderPage(project: unknown, tab: ProjectTab | null = null) {
  api.getProject.mockResolvedValue(clone<OnboardingProject>(project));
  const onTabChange = vi.fn();
  render(<OnboardingProjectPage projectId={(project as OnboardingProject).id} tab={tab} onTabChange={onTabChange} onBack={() => {}} />);
  return { onTabChange };
}
const stepNames = () => within(screen.getByRole('navigation', { name: 'Étapes du projet' })).getAllByRole('button').map(b => b.textContent?.trim());

let restore: () => void = () => {};
beforeEach(() => {
  restore = mockViewportWidth(1440);
  useAuthStore.setState({ session, isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null });
  for (const fn of Object.values(api)) fn.mockReset();
  api.getNotice.mockResolvedValue(NOTICE);
  api.getBaseImport.mockResolvedValue(clone<BaseImportState>(IMPORTED));
  api.listDocuments.mockResolvedValue([]);
  api.listDocumentTypes.mockResolvedValue([]);
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => restore());

describe('US 1 (KD-21) : choisir son parcours', () => {
  it('un nouveau projet ouvre le choix : trois cartes (module « parcours3 » retiré le 11/12), « Continuer » mène à la base existante', async () => {
    api.setJourney.mockResolvedValue({ journey: 'base' });
    const { onTabChange } = renderPage(NEW_PROJECT);
    await screen.findByRole('heading', { name: 'Que voulez-vous faire ?' });
    const cards = screen.getAllByRole('radio');
    expect(cards.map(c => c.textContent)).toEqual([
      expect.stringContaining('Intégrer ma base existante'), expect.stringContaining('Créer ma base à partir de mes documents'),
      expect.stringContaining('Intégrer ma base et la mettre à jour avec mes documents'),
    ]);
    expect(screen.queryByRole('navigation', { name: 'Étapes du projet' })).not.toBeInTheDocument();
    const go = screen.getByRole('button', { name: /Continuer/ });
    expect(go).toBeDisabled();
    fireEvent.click(cards[0]);
    fireEvent.click(go);
    await waitFor(() => expect(api.setJourney).toHaveBeenCalledWith(NEW_PROJECT.id, 'base', false));
    await waitFor(() => expect(onTabChange).toHaveBeenCalledWith('base'));
  });

  it('parcours 1 : le stepper affiche Base existante, Plan, Relecture, Publication', async () => {
    renderPage(BASE_PROJECT, 'base');
    await screen.findByRole('navigation', { name: 'Étapes du projet' });
    expect(stepNames()).toEqual([
      expect.stringContaining('Base existante'), expect.stringContaining('Plan'),
      expect.stringContaining('Vérification'), expect.stringContaining('Publication'),
    ]);
  });

  it('« Changer de parcours » : jamais sur un projet du parcours 2 déjà avancé, ni sur une base publiée', async () => {
    renderPage({ ...NEW_PROJECT, journey: 'documents', status: 'questions', currentStep: 3, completedSteps: 2 }, 'documents');
    await screen.findByRole('navigation', { name: 'Étapes du projet' });
    expect(screen.queryByRole('button', { name: 'Changer de parcours' })).not.toBeInTheDocument();
    expect(canChangeJourney({ ...BASE_PROJECT, status: 'publie' } as OnboardingProject)).toBe(false);
    expect(canChangeJourney({ ...BASE_PROJECT, status: 'relecture' } as OnboardingProject)).toBe(true);
    expect(canChangeJourney({ ...BASE_PROJECT, journey: 'documents', status: 'documents' } as OnboardingProject)).toBe(true);
    expect(canChangeJourney({ ...BASE_PROJECT, journey: undefined } as OnboardingProject)).toBe(false);
  });

  it('projet existant : parcours 2, ses cinq étapes, sans choix à faire', async () => {
    renderPage({ ...NEW_PROJECT, journey: 'documents', status: 'documents', currentStep: 1, completedSteps: 0 }, 'documents');
    await screen.findByRole('navigation', { name: 'Étapes du projet' });
    expect(stepNames()).toHaveLength(5);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('changer de parcours après un import : confirmation ; « Annuler » ne change rien ; « Changer quand même » efface et ouvre Documents', async () => {
    const refused = RESET_REFUSED.error;
    // Le back refuse tant que la remise à zéro n'est pas confirmée (`reset`).
    api.setJourney.mockImplementation(async (_id, journey, reset) => {
      if (!reset) throw new ApiError(refused.code, refused.message, 409);
      return { journey };
    });
    const { onTabChange } = renderPage({ ...BASE_PROJECT, status: 'plan', currentStep: 2, completedSteps: 1 }, 'plan');
    api.getPlanBoard.mockResolvedValue(clone<PlanBoard>(PLAN));
    fireEvent.click(await screen.findByRole('button', { name: 'Changer de parcours' }));
    fireEvent.click(screen.getByRole('radio', { name: /Créer ma base à partir de mes documents/ }));
    fireEvent.click(screen.getByRole('button', { name: /Continuer/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Changer de parcours ?')).toBeInTheDocument();
    expect(within(dialog).getByText('Ce que vous avez importé sera effacé.')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.setJourney).toHaveBeenCalledTimes(1);
    expect(api.setJourney).toHaveBeenLastCalledWith(BASE_PROJECT.id, 'documents', false);

    fireEvent.click(screen.getByRole('button', { name: /Continuer/ }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Changer quand même' }));
    await waitFor(() => expect(api.setJourney).toHaveBeenLastCalledWith(BASE_PROJECT.id, 'documents', true));
    await waitFor(() => expect(onTabChange).toHaveBeenCalledWith('documents'));
  });
});

describe('US 2 (KD-22) : importer une base en Markdown', () => {
  it('export Notion importé : synthèse, fichiers ignorés listés, page vide dite, « Continuer vers le plan »', async () => {
    const onContinue = vi.fn();
    render(<BaseImportStep projectId="p1" onContinue={onContinue} />);
    expect(await screen.findByText(/30 pages importées · 5 images · 1 fichier ignoré/)).toBeInTheDocument();
    expect(screen.getByText('1 page vide n\'a pas été reprise.')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Voir la liste' })[0]);
    expect(within(screen.getByRole('list', { name: 'Fichiers ignorés' })).getByText(/Grille tarifaire 2026\.pdf/)).toBeInTheDocument();
    // Retours du 10/12 : pages non reprises (sommaires, page de questions réduite à son introduction), image d'un autre site non reprise, chacune avec sa liste.
    expect(screen.getByText(/5 pages non reprises/)).toBeInTheDocument();
    fireEvent.click(within(screen.getByText(/5 pages non reprises/).closest('p')!).getByRole('button', { name: 'Voir la liste' }));
    expect(within(screen.getByRole('list', { name: 'Pages non reprises' })).getByText(/Les tarifs, la facture et le paiement\./)).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Pages non reprises' })).getByText(/Les réponses ci-dessous peuvent être lues telles quelles/)).toBeInTheDocument();
    expect(screen.getByText(/1 image non reprise/)).toBeInTheDocument();
    fireEvent.click(within(screen.getByText(/1 image non reprise/).closest('p')!).getByRole('button', { name: 'Voir la liste' }));
    expect(within(screen.getByRole('list', { name: 'Images non reprises' })).getByText(/plan-reseau\.png/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Continuer vers le plan/ }));
    expect(onContinue).toHaveBeenCalled();
  });

  it('format refusé : un .docx est refusé avec les formats acceptés, rien n\'est envoyé', async () => {
    api.getBaseImport.mockResolvedValue({ import: null, planId: null });
    render(<BaseImportStep projectId="p1" onContinue={() => {}} />);
    const input = await screen.findByTestId('base-file');
    fireEvent.change(input, { target: { files: [new File(['x'], 'base.docx')] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('.md ou une archive .zip de fichiers .md');
    expect(api.uploadBase).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Continuer vers le plan/ })).toBeDisabled();
  });

  it('premier import : le texte d\'information est demandé avant le dépôt', async () => {
    api.getNotice.mockResolvedValue({ ...NOTICE, acceptedAt: null });
    api.getBaseImport.mockResolvedValue({ import: null, planId: null });
    render(<BaseImportStep projectId="p1" onContinue={() => {}} />);
    await waitFor(() => expect(api.getNotice).toHaveBeenCalled());
    expect(screen.queryByTestId('base-file')).not.toBeInTheDocument();
  });

  it('un .md unique est envoyé tel quel ; une base déjà importée se remplace après confirmation', async () => {
    api.uploadBase.mockResolvedValue(clone<BaseImportState>(IMPORTED));
    render(<BaseImportStep projectId="p1" onContinue={() => {}} />);
    const input = await screen.findByTestId('base-file');
    const file = new File(['# Titre'], 'ma-base.md');
    fireEvent.change(input, { target: { files: [file] } });
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remplacer' }));
    await waitFor(() => expect(api.uploadBase).toHaveBeenCalledWith('p1', file));
  });
});

describe('US 4 (KD-24) : le plan repris de la base', () => {
  it('mention, FAQ à part, ni suggestion ni passage écarté ; validation sans rédaction', async () => {
    api.getPlanBoard.mockResolvedValue(clone<PlanBoard>(PLAN));
    api.validatePlan.mockResolvedValue({ build: null });
    const onValidated = vi.fn();
    render(<PlanBoardView projectId="p1" planId={PLAN.planId} onValidated={onValidated} onOpenArticles={() => {}} />);
    expect(await screen.findByText('Plan repris de votre base · modifiable')).toBeInTheDocument();
    const faq = screen.getByRole('region', { name: 'FAQ' });
    expect(within(faq).getByText('Comment ouvrir un abonnement ?')).toBeInTheDocument();
    expect(screen.queryByText(/Suggérer des articles/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Passages non repris/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Valider le plan et passer à la vérification' }));
    await waitFor(() => expect(api.validatePlan).toHaveBeenCalledWith('p1', PLAN.planId));
    await waitFor(() => expect(onValidated).toHaveBeenCalled());
  });

  it('séparer à l\'intertitre choisi', async () => {
    const board = clone<PlanBoard>(PLAN);
    const target = board.categories[1].articles[1];
    Object.assign(target, { canSplit: true, headings: [{ index: 0, title: 'Par courrier' }, { index: 1, title: 'En ligne' }] });
    api.getPlanBoard.mockResolvedValue(board);
    api.splitBoardArticle.mockResolvedValue(clone<PlanBoard>(PLAN));
    render(<PlanBoardView projectId="p1" planId={PLAN.planId} onValidated={() => {}} onOpenArticles={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: `Actions pour « ${target.title} »` }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Séparer en deux articles' }));
    fireEvent.change(screen.getByLabelText('Séparer à l\'intertitre'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Séparer' }));
    await waitFor(() => expect(api.splitBoardArticle).toHaveBeenCalledWith('p1', PLAN.planId, target.id, 1));
  });
});

describe('retours du porteur du 10/12', () => {
  it('point 1 et 4 : le plan compte articles et questions à part, et ne parle pas de rédaction', async () => {
    api.getPlanBoard.mockResolvedValue(clone<PlanBoard>(PLAN));
    const onLead = vi.fn();
    render(<PlanBoardView projectId="p1" planId={PLAN.planId} onLead={onLead} onValidated={() => {}} onOpenArticles={() => {}} />);
    expect(await screen.findByText('24 articles pour tous les publics · 15 questions')).toBeInTheDocument();
    await waitFor(() => expect(onLead).toHaveBeenCalledWith(
      '24 articles et 15 questions répartis en 4 catégories, repris de votre base. '
      + 'Renommez, déplacez ou fusionnez-les si besoin, puis validez le plan pour passer à la vérification.',
    ));
    expect(screen.getByRole('region', { name: /Service client/ })).toHaveTextContent('4 articles · 15 questions');
    expect(document.body.textContent).not.toMatch(/rédig/i);
  });

  it('point 1 et 5 : la relecture compte à part ; un lien vers une autre page se voit et ouvre son article ; l\'encadré se voit', async () => {
    api.getReview.mockResolvedValue(clone<ReviewState>(REVIEW));
    api.getPublication.mockResolvedValue({ ...clone<PublicationState>(PUBLISHED), creation: null, summary: null,
      launch: { allowed: true, code: null, message: null } } as unknown as PublicationState);
    render(<ReviewView projectId="p1" planId={REVIEW.planId} fallback={null} onGoToClarify={() => {}} onOpenPlan={() => {}} />);
    expect(await screen.findByText('0 article vérifié sur 24 · 0 FAQ vérifiée sur 15')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choisir la suite' })).toBeEnabled();
    const list = screen.getByRole('complementary', { name: 'Articles' });
    fireEvent.click(within(list).getByRole('button', { name: /^Lire sa facture/ }));
    const link = await screen.findByRole('link', { name: 'Tarifs 2026' });
    expect(link).toHaveClass('rv-text-link');
    fireEvent.click(link);
    expect(await screen.findByRole('heading', { level: 2, name: 'Tarifs 2026' })).toBeInTheDocument();
    fireEvent.click(within(list).getByRole('button', { name: /^Protéger son compteur du gel/ }));
    await waitFor(() => expect(document.querySelector('.rv-callout')).toHaveTextContent('Un compteur gelé ne se dégèle jamais'));
  });
});

describe('US 5 et 6 (KD-25, KD-26) : relecture et publication', () => {
  it('relecture : « Repris de votre base », images, aucune phrase à vérifier ; FAQ dans sa section', async () => {
    api.getReview.mockResolvedValue(clone<ReviewState>(REVIEW));
    api.getPublication.mockResolvedValue({ ...clone<PublicationState>(PUBLISHED), creation: null, summary: null,
      launch: { allowed: true, code: null, message: null } } as unknown as PublicationState);
    render(<ReviewView projectId="p1" planId={REVIEW.planId} fallback={null} onGoToClarify={() => {}} onOpenPlan={() => {}} />);
    const list = await screen.findByRole('complementary', { name: 'Articles' });
    expect(within(list).getByRole('heading', { name: /^FAQ/ })).toBeInTheDocument();
    expect(screen.getByText(/Repris de votre base/)).toBeInTheDocument();
    expect(document.querySelector('mark')).toBeNull();
    const withImage = Object.values((REVIEW as unknown as ReviewState).articles).find(a => a.html.includes('<img'))!;
    fireEvent.click(within(list).getByRole('button', { name: new RegExp(`^${withImage.title}`) }));
    await waitFor(() => expect(document.querySelector('img.rv-img')).not.toBeNull());
  });

  it('public : une étiquette de l\'organisation, ou une nouvelle créée sur place', async () => {
    api.getReview.mockResolvedValue(clone<ReviewState>(REVIEW));
    api.getPublication.mockResolvedValue({ ...clone<PublicationState>(PUBLISHED), creation: null, summary: null,
      launch: { allowed: true, code: null, message: null } } as unknown as PublicationState);
    api.updateReviewArticle.mockResolvedValue(clone<ReviewState>(REVIEW));
    render(<ReviewView projectId="p1" planId={REVIEW.planId} fallback={null} onGoToClarify={() => {}} onOpenPlan={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /Modifier le public et l'usage/ }));
    const panel = screen.getByRole('dialog', { name: 'Public et usage de l\'article' });
    fireEvent.change(within(panel).getByLabelText('Public'), { target: { value: '__nouvelle__' } });
    fireEvent.change(within(panel).getByLabelText('Nom de la nouvelle étiquette'), { target: { value: 'Collectivités' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(api.updateReviewArticle).toHaveBeenCalledWith('p1', REVIEW.planId, expect.any(String), { audience: 'Collectivités' }));
  });

  it('envoyée en relecture : articles et FAQ comptés à part', async () => {
    api.getReview.mockResolvedValue(clone<ReviewState>(REVIEW));
    api.getPublication.mockResolvedValue(clone<PublicationState>(PUBLISHED));
    const onHead = vi.fn();
    render(<ReviewView projectId="p1" planId={REVIEW.planId} fallback={null} onGoToClarify={() => {}} onOpenPlan={() => {}} onHead={onHead} />);
    expect(await screen.findByText('24 articles à vérifier')).toBeInTheDocument();
    expect(screen.getByText('15 FAQ à vérifier')).toBeInTheDocument();
    await waitFor(() => expect(onHead).toHaveBeenCalledWith({ title: 'Votre base est en relecture', lead: expect.stringContaining('les 24 articles et les 15 FAQ') }));
  });
});

describe('KD-79 : l\'écran de choix, quitté puis retrouvé (parcours 1)', () => {
  const REVIEWING = { ...BASE_PROJECT, status: 'relecture', currentStep: 3, completedSteps: 2 };
  beforeEach(() => {
    localStorage.clear();
    api.getReview.mockResolvedValue(clone<ReviewState>(REVIEW));
    api.getPublication.mockResolvedValue(publication.choiceFaqs());
  });
  afterEach(() => localStorage.clear());

  it('« Choisir la suite » mène à l\'étape Publication, qui montre le choix ; revenir sur le projet la rouvre ; rien n\'est envoyé', async () => {
    const { onTabChange } = renderPage(REVIEWING, 'relecture');
    fireEvent.click(await screen.findByRole('button', { name: 'Choisir la suite' }));
    expect(onTabChange).toHaveBeenCalledWith('publication');
    cleanup();
    renderPage(REVIEWING, 'publication');
    expect(await screen.findByRole('radio', { name: /Les faire relire/ })).toBeChecked();
    expect(screen.getByRole('heading', { level: 1, name: 'Vos 24 articles et 15 FAQ sont prêts. Que voulez-vous en faire ?' })).toBeInTheDocument();
    cleanup();
    const back = renderPage(REVIEWING, null);
    await waitFor(() => expect(back.onTabChange).toHaveBeenCalledWith('publication'));
    expect(api.publish).not.toHaveBeenCalled();
  });

  it('revenu aux articles, puis parti : le projet s\'ouvre sur la relecture', async () => {
    localStorage.setItem(`knowdesk.onboarding.choice.${(REVIEWING as unknown as OnboardingProject).id}`, '1');
    renderPage(REVIEWING, 'relecture');
    await screen.findByRole('button', { name: 'Choisir la suite' });
    cleanup();
    const back = renderPage(REVIEWING, null);
    await waitFor(() => expect(back.onTabChange).toHaveBeenCalledWith('relecture'));
  });
});
