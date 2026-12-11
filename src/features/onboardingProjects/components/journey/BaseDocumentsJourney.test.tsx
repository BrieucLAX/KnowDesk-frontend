import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('../../api/onboardingApi', () => ({
  onboardingApi: {
    getProject: vi.fn(), renameProject: vi.fn(), setJourney: vi.fn(), getBaseImport: vi.fn(), uploadBase: vi.fn(),
    getNotice: vi.fn(), acceptNotice: vi.fn(),
    listDocuments: vi.fn(), listDocumentTypes: vi.fn(), uploadDocuments: vi.fn(), deleteDocument: vi.fn(), updateDocument: vi.fn(),
    reclassifyDocument: vi.fn(), getUpdates: vi.fn(), prepareUpdates: vi.fn(), getPublication: vi.fn(),
  },
}));

import { onboardingApi } from '../../api/onboardingApi';
import { useAuthStore } from '../../../../store/authStore';
import { mockViewportWidth } from '../../../../test/matchMedia';
import { ActionBarHost } from '../../../../shared/components/ui/ActionBar';
import type { AuthSession } from '../../../auth/types';
import { OnboardingProjectPage, type ProjectTab } from '../OnboardingProjectPage';
import { UpdatesEntry } from '../audit/AuditTab';
import UPDATES_READY from '../../fixtures/base-updates/updates-pretes.json';
import { SettledSheet } from '../questions/SettledQuestion';
import { decisionReminder, ruleApplied, valueSource, type Question } from '../../lib/questions';
import type { OnboardingDocument, OnboardingProject } from '../../types';
import type { BaseImportState } from '../../lib/baseImport';
import P3_PROJECT from '../../fixtures/base-documents/projet-parcours-3.json';
import IMPORTED from '../../fixtures/base-documents/base-parcours-3-importee.json';
import BASE_ONLY from '../../fixtures/base-documents/documents-parcours-3-base-seule.json';
import WITH_DOCUMENT from '../../fixtures/base-documents/documents-parcours-3.json';
import QUESTIONS from '../../fixtures/base-documents/questions-ondine-2027.json';

/**
 * KD-20, lot 3a : parcours 3 « Intégrer ma base et la mettre à jour avec mes documents » (KD-28,
 * KD-29), sur les réponses réelles du back local (fixtures/base-documents/*.json : base fictive
 * « Ondine Eau » importée, puis l'audit réel de l'exemple commun « Ondine 2027 »).
 */
const api = vi.mocked(onboardingApi);
const clone = <T,>(v: unknown): T => JSON.parse(JSON.stringify(v)) as T;
const sessionWith = (modules: string[]): AuthSession => ({
  user:         { id: 'u1', email: 'admin@fixtures.local', role: 'admin', onboardingDone: true, emailVerified: true },
  organization: { id: 'o1', name: 'Test Alviva', slug: 'alviva', plan: 'free', enabledModules: modules },
});
const NOTICE = { version: 'v', text: 'Texte', sha256: 'h', acceptedAt: '2026-12-10T08:00:00Z' };
/** Le projet du parcours 3, base importée : étape 2 « Documents ». */
const AT_DOCUMENTS = { ...P3_PROJECT, status: 'documents', currentStep: 2, completedSteps: 1 };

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
  useAuthStore.setState({ session: sessionWith(['onboarding', 'knowledge', 'faqs', 'parcours3']), isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null });
  for (const fn of Object.values(api)) fn.mockReset();
  api.getNotice.mockResolvedValue(NOTICE);
  api.getBaseImport.mockResolvedValue(clone<BaseImportState>(IMPORTED));
  api.listDocuments.mockResolvedValue(clone<OnboardingDocument[]>(BASE_ONLY));
  api.listDocumentTypes.mockResolvedValue([]);
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => restore());

describe('KD-21 : la carte 3 du choix du parcours', () => {
  it('visible avec le module « parcours3 », absente sans lui', async () => {
    renderPage({ ...P3_PROJECT, journey: null });
    await screen.findByRole('heading', { name: 'Que voulez-vous faire ?' });
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByText('Intégrer ma base et la mettre à jour avec mes documents')).toBeInTheDocument();
  });

  it('module « parcours3 » retiré (validé le 11/12) : sans lui, les trois cartes', async () => {
    useAuthStore.setState({ session: sessionWith(['onboarding', 'knowledge']) });
    renderPage({ ...P3_PROJECT, journey: null });
    await screen.findByRole('heading', { name: 'Que voulez-vous faire ?' });
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: /Intégrer ma base et la mettre à jour avec mes documents/ })).toBeInTheDocument();
  });

  it('parcours 3 : six étapes, de la base existante à la publication', async () => {
    renderPage(P3_PROJECT, 'base');
    await screen.findByRole('navigation', { name: 'Étapes du projet' });
    expect(stepNames()).toEqual([
      expect.stringContaining('Base existante'), expect.stringContaining('Documents'), expect.stringContaining('Contexte métier'),
      expect.stringContaining('Questions'), expect.stringContaining('Mises à jour'), expect.stringContaining('Publication'),
    ]);
  });
});

describe('KD-28 : la base, puis les documents', () => {
  it('Base existante : aperçu en lecture seule « 4 catégories · 24 articles · 15 questions », puis « Continuer vers les documents »', async () => {
    const { onTabChange } = renderPage(AT_DOCUMENTS, 'base');
    expect(await screen.findByText('4 catégories · 24 articles · 15 questions')).toBeInTheDocument();
    expect(screen.queryByText(/plan/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Continuer vers les documents/ }));
    expect(onTabChange).toHaveBeenCalledWith('documents');
  });

  it('Documents : la ligne « Votre base existante · 24 articles », sans le type « Base ou FAQ existante » ; sans document, l\'action est grisée et « Publier ma base telle quelle » passe au parcours 1', async () => {
    api.setJourney.mockResolvedValue({ journey: 'base' });
    const { onTabChange } = renderPage(AT_DOCUMENTS, 'documents');
    expect(await screen.findByText('Votre base existante · 24 articles · 15 questions de FAQ')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Retirer/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Base ou FAQ existante')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continuer vers le contexte métier/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Publier ma base telle quelle' }));
    await waitFor(() => expect(api.setJourney).toHaveBeenCalledWith(P3_PROJECT.id, 'base', false));
    await waitFor(() => expect(onTabChange).toHaveBeenCalledWith('plan'));
  });

  it('Documents : un document en plus de la base, on continue ; la base reste en tête, non supprimable', async () => {
    api.listDocuments.mockResolvedValue(clone<OnboardingDocument[]>(WITH_DOCUMENT));
    renderPage({ ...AT_DOCUMENTS, status: 'contexte', currentStep: 3, completedSteps: 2 }, 'documents');
    await screen.findByText('Votre base existante · 24 articles · 15 questions de FAQ');
    expect(screen.getByRole('button', { name: /Continuer vers le contexte métier/ })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Publier ma base telle quelle' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Retirer/ })).toHaveLength(1);
  });

  it('relecture indépendante : un document ajouté, même illisible, retire « Publier ma base telle quelle » ; sans base, rien ne continue', async () => {
    const unreadable = { ...clone<OnboardingDocument[]>(WITH_DOCUMENT)[1], state: 'illisible', documentType: null };
    api.listDocuments.mockResolvedValue([...clone<OnboardingDocument[]>(BASE_ONLY), unreadable as OnboardingDocument]);
    renderPage(AT_DOCUMENTS, 'documents');
    await screen.findByText('Votre base existante · 24 articles · 15 questions de FAQ');
    expect(screen.getByRole('button', { name: /Continuer vers le contexte métier/ })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Publier ma base telle quelle' })).not.toBeInTheDocument();
  });

  it('sans base importée : message, « Continuer » grisé', async () => {
    api.listDocuments.mockResolvedValue([clone<OnboardingDocument[]>(WITH_DOCUMENT)[1]]);
    renderPage(P3_PROJECT, 'documents');
    expect(await screen.findByText(/Votre base n'est pas encore importée/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continuer vers le contexte métier/ })).toBeDisabled();
  });

  it('KD-30 : l\'étape « Mises à jour » remplace « Bientôt disponible »', async () => {
    api.getUpdates.mockResolvedValue(clone(UPDATES_READY));
    renderPage({ ...AT_DOCUMENTS, status: 'relecture', currentStep: 5, completedSteps: 4 }, 'mises_a_jour');
    expect(await screen.findByRole('complementary', { name: 'Mises à jour' })).toBeInTheDocument();
    expect(screen.queryByText('Bientôt disponible')).not.toBeInTheDocument();
  });
});

describe('KD-29 : les questions entre la base et les documents (audit réel « Ondine 2027 »)', () => {
  const questions = clone<{ questions: Question[] }>(QUESTIONS).questions;
  const settled = questions.filter(q => q.status === 'reglee_auto');

  it('3 réglées par KnowDesk, 2 en attente (1 contradiction, 1 document sans date), aucune information incomplète avec la base', () => {
    expect(settled).toHaveLength(3);
    expect(questions.filter(q => q.status === 'a_repondre').map(q => q.category).sort()).toEqual(['contradiction', 'sans_date']);
  });

  it('une valeur de la base nomme son article, sans date ni nom de fichier ; la règle se lit en français', () => {
    const delay = settled.find(q => q.title === 'Délai de réponse à une réclamation écrite')!;
    const base = delay.values.find(v => v.fromBase)!;
    expect(valueSource(base)).toBe('Article « Traiter une réclamation » de votre base');
    expect(ruleApplied(delay)).toBe('les Procédures internes sont prioritaires sur votre base existante.');
    expect(decisionReminder(delay)).toContain('prioritaire sur l\'article « Traiter une réclamation » de votre base.');
    for (const q of questions) for (const v of q.values) expect(valueSource(v)).not.toMatch(/\.(md|zip)\b/);
  });

  it('une question réglée : 10 jours retenus, 15 jours de la base écartés, jamais « Votre réponse du … »', () => {
    const delay = settled.find(q => q.title === 'Délai de réponse à une réclamation écrite')!;
    render(<SettledSheet question={delay} all={questions} readOnly={false} saving={false}
      onChange={() => {}} onRules={() => {}} onBack={() => {}} onRestore={() => {}} />);
    expect(screen.getByText('Retenue dans la base').closest('.obp-qs-value')).toHaveTextContent('10 jours');
    expect(screen.getByText('Écartée').closest('.obp-qs-value')).toHaveTextContent('Article « Traiter une réclamation » de votre base');
    expect(document.body.textContent).not.toMatch(/Votre réponse du/);
  });

  it('KD-30 : « Passer aux mises à jour » est actif une fois les questions obligatoires répondues', () => {
    const onOpen = vi.fn();
    const { unmount } = render(<ActionBarHost><UpdatesEntry requiredLeft={2} onOpen={onOpen} /></ActionBarHost>);
    expect(screen.getByRole('button', { name: /Passer aux mises à jour/ })).toBeDisabled();
    expect(screen.getByText('2 questions obligatoires attendent votre réponse avant les mises à jour.')).toBeInTheDocument();
    unmount();
    render(<ActionBarHost><UpdatesEntry requiredLeft={0} onOpen={onOpen} /></ActionBarHost>);
    fireEvent.click(screen.getByRole('button', { name: /Passer aux mises à jour/ }));
    expect(onOpen).toHaveBeenCalled();
    expect(screen.queryByText('Bientôt disponible')).not.toBeInTheDocument();
  });
});
