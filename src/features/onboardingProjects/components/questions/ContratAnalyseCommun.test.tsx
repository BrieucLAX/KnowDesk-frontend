import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';

vi.mock('../../api/onboardingApi', () => ({
  onboardingApi: {
    listAnalyses: vi.fn(), getAudit: vi.fn(), getAuditImage: vi.fn(), listDecisions: vi.fn(),
    getQuestions: vi.fn(), answerQuestion: vi.fn(), cancelQuestionAnswer: vi.fn(), answersCount: vi.fn(),
    listPlans: vi.fn(), getPlanEdits: vi.fn(), launchPlan: vi.fn(), listCorrections: vi.fn(),
  },
}));

import { onboardingApi } from '../../api/onboardingApi';
import { AuditTab } from '../audit/AuditTab';
import { ActionBarHost } from '../../../../shared/components/ui/ActionBar';
import type { AuditResponse } from '../../lib/audit';
import type { QuestionsState } from '../../lib/questions';
import { rejectionReasonLabel } from '../../lib/reading';
import { planFailureMessage } from '../../lib/plan';
import type { OnboardingAnalysis, OnboardingProject } from '../../types';
import AUDIT from './fixtures/audit-0.18.0-lumen.response.json';
import QUESTIONS from './fixtures/questions-0.18.0-lumen.response.json';
import UNCLEAR from './fixtures/questions-0.18.0-lumen-a-preciser.response.json';

/**
 * Lot « contrat d'analyse commun » (audit 0.18.0), jeu fictif « Lumen Énergie », par l'écran qui
 * aiguille (`AuditTab`), avec les réponses réelles du back local (KnowDesk,
 * tests/integration/onboarding-contrat-analyse-commun.test.ts, `KD_CONTRAT_FIXTURES_DIR`).
 * Aucun appel réel.
 */
const STATE = QUESTIONS as unknown as QuestionsState;
const REOPENED = UNCLEAR as unknown as QuestionsState;
const TARIFS = 'Tarifs des offres Lumen Fixe et Lumen Vert';
const HOURS = 'Horaires d\'ouverture du service client téléphonique';

const project = {
  id: 'p1', name: 'Lumen', createdAt: '', updatedAt: '', documentsCount: 5, totalBytes: 1000, cadrageVersion: 1,
  status: 'questions',
  limits: { maxFileBytes: 1, maxDocumentsPerProject: 1, maxProjectBytes: 1, maxFilesPerUpload: 1 },
} as OnboardingProject;
const analysis: OnboardingAnalysis = {
  id: STATE.analysisId, status: 'succeeded', stage: 'storing', done: 0, total: 0, llmCalls: 0, llmRetries: 0, cadrageVersion: 1,
  documents: [], errorCode: null, pipelineVersion: null, createdAt: '2026-11-30T08:00:00Z', createdBy: 'u1',
  submittedAt: null, finishedAt: '2026-11-30T08:30:00Z', deadlineAt: '2026-11-30T09:00:00Z',
};

function show(state: QuestionsState) {
  vi.mocked(onboardingApi.getQuestions).mockResolvedValue(state);
  render(
    <ActionBarHost>
      <AuditTab project={project} onGoToAnalysis={() => {}} onOpenBase={() => {}} onLead={() => {}} onModifyRules={() => {}} />
    </ActionBarHost>,
  );
  return screen.findByRole('complementary', { name: 'Liste des questions' });
}
const open = async (nav: HTMLElement, title: string) => {
  fireEvent.click(within(nav).getByRole('button', { name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }));
  return screen.findByRole('article', { name: title });
};

beforeEach(() => {
  vi.mocked(onboardingApi.listAnalyses).mockResolvedValue({ data: [{ ...analysis, id: STATE.analysisId }], meta: { quota: { used: 1, max: 5 } } });
  vi.mocked(onboardingApi.getAudit).mockResolvedValue(AUDIT as unknown as AuditResponse);
  vi.mocked(onboardingApi.listDecisions).mockResolvedValue({ decisions: [], counts: { decided: 0, later: 0, skipped: 0, cards: 4 }, arbitrable: false });
  vi.mocked(onboardingApi.listPlans).mockResolvedValue({ data: [], meta: { quota: { used: 0, max: 5 } } } as never);
  vi.mocked(onboardingApi.listCorrections).mockResolvedValue({ data: [], meta: { quota: { used: 0, max: 5 } } } as never);
});
afterEach(() => { vi.clearAllMocks(); });

describe('1 : une information incomplète propose la valeur que ses documents donnent', () => {
  it('Tarifs : la grille, cliquable, avec ce que disent les documents et le champ libre', async () => {
    const tarifs = STATE.questions.find(q => q.title === TARIFS)!;
    vi.mocked(onboardingApi.answerQuestion).mockResolvedValue({
      ...STATE,
      questions: STATE.questions.map(q => (q.id === tarifs.id ? { ...q, status: 'repondue', answer: { kind: 'value', valueId: 'A' }, answerOrigin: 'utilisateur' } : q)),
    } as QuestionsState);
    const card = await open(await show(STATE), TARIFS);
    expect(within(card).getByText('Information incomplète')).toBeTruthy();
    const value = within(card).getByRole('button', { name: /Lumen Fixe · Base · 6 kVA · 13,10 €.*Grille_tarifaire_particuliers_2026-09-01\.xlsx · sept\. 2026/ });
    // Les passages du point restent visibles (la grille et le support de formation), et le champ libre.
    expect(within(card).getByText('Ce que disent vos documents')).toBeTruthy();
    expect(within(card).getByRole('textbox', { name: tarifs.question })).toBeTruthy();
    fireEvent.click(value);
    await waitFor(() => expect(onboardingApi.answerQuestion).toHaveBeenCalledWith('p1', STATE.analysisId, tarifs.id, { answer: { kind: 'value', valueId: 'A' }, applyToSameRule: false }));
    await waitFor(() => expect(value.getAttribute('aria-pressed')).toBe('true'));
  });
});

describe('2 : une source unique et claire n\'est pas une question', () => {
  it('le délai de rétractation des CGV n\'est pas dans la liste ; le motif se dit en clair', async () => {
    const nav = await show(STATE);
    expect(within(nav).queryByText(/rétractation/i)).toBeNull();
    expect(STATE.questions).toHaveLength(4);
    expect(rejectionReasonLabel('single_source')).toBe('Information donnée par une seule source, claire : rien à demander');
  });
});

describe('3 : une réponse qui ne désigne qu\'un document non reconnu revient à préciser', () => {
  it('la question rouverte : le message, le texte gardé dans le champ, prêt à être modifié', async () => {
    const hours = REOPENED.questions.find(q => q.title === HOURS)!;
    expect(hours.unclearAnswer).toBeTruthy();
    const card = await open(await show(REOPENED), HOURS);
    expect(within(card).getByRole('status').textContent).toContain('KnowDesk n\'a pas pu savoir lequel avec certitude');
    const field = within(card).getByRole('textbox', { name: hours.question }) as HTMLTextAreaElement;
    expect(field.value).toBe('Le document le plus récent fait foi.');
    expect(within(card).queryByText('Réponse enregistrée')).toBeNull();
    fireEvent.change(field, { target: { value: 'La note de service fait foi.' } });
    vi.mocked(onboardingApi.answerQuestion).mockResolvedValue(STATE);
    fireEvent.click(within(card).getByRole('button', { name: 'Enregistrer la réponse' }));
    await waitFor(() => expect(onboardingApi.answerQuestion).toHaveBeenCalledWith('p1', STATE.analysisId, hours.id, { answer: { kind: 'text', text: 'La note de service fait foi.' }, applyToSameRule: false }));
  });

  it('une question sans réponse à préciser ne montre aucun message', async () => {
    const card = await open(await show(STATE), HOURS);
    expect(within(card).queryByText(/n'a pas pu savoir lequel/)).toBeNull();
  });

  it('le plan refusé le dit, et renvoie à l\'étape 3', () => {
    expect(planFailureMessage('answers_unclear')).toBe(
      'Certaines de vos réponses ne permettent pas de savoir quel document retenir. '
      + 'Revenez à l\'étape 3 « Questions » pour les préciser : vos textes y sont gardés.',
    );
  });
});
