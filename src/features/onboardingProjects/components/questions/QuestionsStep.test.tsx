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
import {
  progressLabel, questionsLead, rulesConfirmText, type Question, type QuestionsState,
} from '../../lib/questions';
import type { OnboardingAnalysis, OnboardingProject } from '../../types';
import AUDIT from './fixtures/audit-0.17.0-parcours.response.json';
import QUESTIONS from './fixtures/questions-0.17.0-parcours.response.json';
import INCOMPLETE_WITH_VALUE from './fixtures/question-incomplet-avec-valeur.json';

/**
 * Étape 3 « Questions » (lot 3, US 3.1 à 3.4) par l'écran qui aiguille (`AuditTab`), avec les
 * réponses réelles du back local (`GET …/audit` et `GET …/questions` sur l'exemple commun d'un audit
 * 0.17.0 : 19 questions, dont 7 réglées par les règles). Aucun appel réel.
 */
const STATE = QUESTIONS as unknown as QuestionsState;
const byTitle = (s: QuestionsState, title: string) => s.questions.find(q => q.title === title)!;

const project: OnboardingProject = {
  id: 'p1', name: 'Projet', createdAt: '', updatedAt: '', documentsCount: 10, totalBytes: 1000, cadrageVersion: 1,
  status: 'questions',
  limits: { maxFileBytes: 1, maxDocumentsPerProject: 1, maxProjectBytes: 1, maxFilesPerUpload: 1 },
} as OnboardingProject;
const analysis: OnboardingAnalysis = {
  id: STATE.analysisId, status: 'succeeded', stage: 'storing', done: 0, total: 0, llmCalls: 0, llmRetries: 0, cadrageVersion: 1,
  documents: [], errorCode: null, pipelineVersion: null, createdAt: '2026-11-29T08:00:00Z', createdBy: 'u1',
  submittedAt: null, finishedAt: '2026-11-29T08:30:00Z', deadlineAt: '2026-11-29T09:00:00Z',
};

/** La réponse du back à une écriture : la question donnée répondue, la progression recomptée. */
function answered(s: QuestionsState, id: string, answer: Question['answer'], also: string[] = []): QuestionsState {
  const ids = [id, ...also];
  const questions = s.questions.map(q => (ids.includes(q.id) ? { ...q, status: 'repondue' as const, answer, answerOrigin: 'utilisateur' as const } : q));
  const waiting = questions.filter(q => q.initialStatus === 'a_repondre');
  return {
    ...s, questions,
    summary: {
      ...s.summary,
      answered: waiting.filter(q => q.status === 'repondue').length,
      requiredLeft: waiting.filter(q => q.required && q.status === 'a_repondre').length,
      userAnswers: questions.filter(q => q.answerOrigin === 'utilisateur').length,
    },
  };
}

/** La même analyse, la première valeur de la première question citant une feuille Excel (tableau markdown). */
function withExcelExcerpt(s: QuestionsState): QuestionsState {
  const copy = structuredClone(s);
  const q = copy.questions.find(x => x.title === 'Délai de réponse à une réclamation')!;
  q.values[0].quotes = [{
    documentId: q.values[0].documentId, documentName: 'Grille_tarifaire_2026.xlsx', location: 'feuille Tarifs', imageId: null,
    excerpt: '| Prestation | Délai | Prix |\n| --- | --- | --- |\n| Mise en service | 30 jours | 24 € |\n| Résiliation | 15 jours | 0 € |',
  }];
  return copy;
}

/** Une question de la liste, par son libellé (le picto de statut suit le libellé dans le nom). */
const item = (nav: HTMLElement, title: string) => within(nav).getByRole('button', { name: n => [title, `${title}Répondu`, `${title}Réglée par KnowDesk`].includes(n.replace(/\s+(?=Répondu$|Réglée par KnowDesk$)/, '')) });

let lead: string | null = null;
const onModifyRules = vi.fn();

function show(state: QuestionsState = STATE) {
  vi.mocked(onboardingApi.getQuestions).mockResolvedValue(state);
  render(
    <ActionBarHost>
      <AuditTab project={project} onGoToAnalysis={() => {}} onOpenBase={() => {}} onLead={l => { lead = l; }} onModifyRules={onModifyRules} />
    </ActionBarHost>,
  );
  return screen.findByRole('complementary', { name: 'Liste des questions' });
}

beforeEach(() => {
  lead = null;
  vi.mocked(onboardingApi.listAnalyses).mockResolvedValue({ data: [analysis], meta: { quota: { used: 1, max: 5 } } });
  vi.mocked(onboardingApi.getAudit).mockResolvedValue(AUDIT as unknown as AuditResponse);
  vi.mocked(onboardingApi.listDecisions).mockResolvedValue({ decisions: [], counts: { decided: 0, later: 0, skipped: 0, cards: 19 }, arbitrable: false });
  vi.mocked(onboardingApi.listPlans).mockResolvedValue({ data: [], meta: { quota: { used: 0, max: 5 } } } as never);
  vi.mocked(onboardingApi.listCorrections).mockResolvedValue({ data: [], meta: { quota: { used: 0, max: 5 } } } as never);
});
afterEach(() => { vi.clearAllMocks(); });

// ── US 3.1 ───────────────────────────────────────────────────
describe('US 3.1 : les questions qui attendent une réponse et celles réglées par KnowDesk', () => {
  it('en-tête et progression : « Vos règles ont réglé 7 questions automatiquement. 12 attendent votre réponse. », « 0 réponse sur 12 »', async () => {
    await show();
    await waitFor(() => expect(lead).toBe('Vos règles ont réglé 7 questions automatiquement. 12 attendent votre réponse.'));
    expect(screen.getByText('0 réponse sur 12')).toBeTruthy();
    expect(progressLabel({ answered: 1, waiting: 12 })).toBe('1 réponse sur 12');
    expect(questionsLead({ settled: 1, waiting: 1 })).toBe('Vos règles ont réglé 1 question automatiquement. 1 attend votre réponse.');
  });

  it('deux blocs en catégories, avancement « 0 / 7 », nombre des réglées ; toutes les catégories ouvertes, sans repli', async () => {
    const nav = await show();
    expect(within(nav).getByRole('heading', { name: 'À vous de répondre · 12' })).toBeTruthy();
    expect(within(nav).getByRole('heading', { name: /Réglées par KnowDesk · 7/ })).toBeTruthy();
    expect(within(nav).getByRole('heading', { name: /^Contradictions/ }).textContent).toContain('0 / 7');
    for (const name of [/^Documents sans date.*0 \/ 1/, /^Erreurs probables.*0 \/ 2/, /^Informations incomplètes.*0 \/ 2/,
      /Remplacé par une information plus récente.*4/, /Remplacé par une information prioritaire.*3/]) {
      expect(within(nav).getByRole('heading', { name })).toBeTruthy();
    }
    // Aucun bouton de repli : chaque catégorie montre toutes ses questions.
    expect(nav.querySelector('[aria-expanded]')).toBeNull();
    expect(item(nav, 'Numéro du service client')).toBeTruthy();
    expect(item(nav, 'Horaires d\'ouverture du service client')).toBeTruthy();
    expect(item(nav, 'Délai de résiliation')).toBeTruthy();
    // La question affichée est surlignée.
    expect(item(nav, 'Délai de réponse à une réclamation').getAttribute('aria-current')).toBe('true');
  });

  it('statut dans la liste : seule la question répondue porte le picto vert ; les réglées, le picto prune', async () => {
    const q = byTitle(STATE, 'Délai de rappel d\'un client');
    const nav = await show(answered(STATE, q.id, { kind: 'value', valueId: 'g1' }));
    const items = within(nav).getAllByRole('listitem');
    const marked = items.filter(li => within(li).queryByRole('img', { name: 'Répondu' }));
    expect(marked.map(li => li.textContent)).toEqual(['Délai de rappel d\'un client']);
    expect(within(nav).getAllByRole('img', { name: 'Réglée par KnowDesk' })).toHaveLength(7);
  });

  it('aucune question en attente : l\'écran le dit, les réglées restent consultables', async () => {
    const settledOnly: QuestionsState = {
      ...STATE, questions: STATE.questions.filter(q => q.initialStatus === 'reglee_auto'),
      summary: { settled: 7, waiting: 0, answered: 0, requiredLeft: 0, userAnswers: 0 },
    };
    const nav = await show(settledOnly);
    expect(await screen.findByRole('heading', { name: 'Aucune question n\'attend votre réponse' })).toBeTruthy();
    expect(screen.getByText(/passer au plan/)).toBeTruthy();
    fireEvent.click(item(nav, 'Délai de résiliation'));
    expect(await screen.findByText('Réglé automatiquement par KnowDesk')).toBeTruthy();
  });
});

// ── US 3.2 ───────────────────────────────────────────────────
describe('US 3.2 : répondre à une question', () => {
  it('la carte : titre métier, ligne de la règle, question générée, deux valeurs avec document et date', async () => {
    await show();
    const card = await screen.findByRole('article', { name: 'Délai de réponse à une réclamation' });
    expect(within(card).getByText('Contradiction')).toBeTruthy();
    expect(within(card).getByText('Obligatoire')).toBeTruthy();
    expect(within(card).getByText('Procédures internes · pour ce type de document, vous avez choisi « Me demander à chaque fois »')).toBeTruthy();
    expect(within(card).getByRole('group', { name: 'Quel est le délai de réponse à une réclamation ?' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: /10 jours.*Procedure_reclamations\.pdf · mars 2026/ })).toBeTruthy();
    expect(within(card).getByRole('button', { name: /15 jours.*Procedure_accueil_telephonique\.pdf · juin 2025/ })).toBeTruthy();
    expect(within(card).queryByRole('button', { name: 'Précédent' })).toBeNull();
  });

  it('choisir une valeur : l\'encadré est sélectionné, la question cochée, la progression avance', async () => {
    const q = byTitle(STATE, 'Délai de réponse à une réclamation');
    vi.mocked(onboardingApi.answerQuestion).mockResolvedValue(answered(STATE, q.id, { kind: 'value', valueId: 'g2' }));
    const nav = await show();
    const card = await screen.findByRole('article', { name: q.title });
    fireEvent.click(within(card).getByRole('button', { name: /15 jours/ }));
    await waitFor(() => expect(within(card).getByRole('button', { name: /15 jours/ }).getAttribute('aria-pressed')).toBe('true'));
    expect(onboardingApi.answerQuestion).toHaveBeenCalledWith('p1', STATE.analysisId, q.id, { answer: { kind: 'value', valueId: 'g2' }, applyToSameRule: false });
    expect(screen.getByText('1 réponse sur 12')).toBeTruthy();
    expect(within(item(nav, q.title)).getByRole('img', { name: 'Répondu' })).toBeTruthy();
  });

  it('voir l\'extrait sans choisir : la phrase source, le document et la page, aucune valeur sélectionnée', async () => {
    await show();
    const card = await screen.findByRole('article', { name: 'Délai de réponse à une réclamation' });
    fireEvent.click(within(card).getAllByRole('button', { name: 'Voir l\'extrait' })[0]);
    expect(within(card).getByText('« Réponse à une réclamation écrite sous 10 jours ouvrés. »')).toBeTruthy();
    expect(within(card).getByText('Procedure_reclamations.pdf · page 2')).toBeTruthy();
    expect(within(card).queryAllByRole('button', { pressed: true })).toHaveLength(0);
    expect(onboardingApi.answerQuestion).not.toHaveBeenCalled();
  });

  it('extrait d\'un fichier Excel : un vrai tableau, sans les barres ni les tirets', async () => {
    const s = withExcelExcerpt(STATE);
    await show(s);
    const card = await screen.findByRole('article', { name: 'Délai de réponse à une réclamation' });
    fireEvent.click(within(card).getAllByRole('button', { name: 'Voir l\'extrait' })[0]);
    const table = within(card).getByRole('table');
    expect(within(table).getAllByRole('columnheader').map(c => c.textContent)).toEqual(['Prestation', 'Délai', 'Prix']);
    expect(within(table).getAllByRole('row')[1].textContent).toBe('Mise en service30 jours24 €');
    expect(card.textContent).not.toContain('| ---');
    expect(within(card).getByText('Grille_tarifaire_2026.xlsx · feuille Tarifs')).toBeTruthy();
  });

  it('autre réponse : la question, l\'aide et l\'exemple ; une réponse seulement une fois le champ rempli', async () => {
    const q = byTitle(STATE, 'Délai de réponse à une réclamation');
    vi.mocked(onboardingApi.answerQuestion).mockResolvedValue(answered(STATE, q.id, { kind: 'text', text: 'Écrite : 10 jours.' }));
    await show();
    const card = await screen.findByRole('article', { name: q.title });
    fireEvent.click(within(card).getByRole('button', { name: 'Autre réponse, ou réponses différentes selon les cas' }));
    const field = within(card).getByRole('textbox', { name: q.question });
    expect(within(card).getByText('Indiquez la réponse à retenir. Si elle dépend de la situation, précisez chaque cas et la réponse qui s\'y applique.')).toBeTruthy();
    expect(field.getAttribute('placeholder')).toBe('Exemple : « Réclamation écrite : 10 jours ouvrés. Réclamation par téléphone : 15 jours. »');
    const save = within(card).getByRole('button', { name: 'Enregistrer la réponse' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(field, { target: { value: '   ' } });
    expect(save.disabled).toBe(true);
    fireEvent.change(field, { target: { value: 'Écrite : 10 jours.' } });
    fireEvent.click(save);
    await waitFor(() => expect(onboardingApi.answerQuestion).toHaveBeenCalledWith('p1', STATE.analysisId, q.id, { answer: { kind: 'text', text: 'Écrite : 10 jours.' }, applyToSameRule: false }));
  });

  it('autre réponse : la zone reste ouverte quand on clique dedans ou à côté ; seul le choix d\'une valeur la referme', async () => {
    const q = byTitle(STATE, 'Délai de réponse à une réclamation');
    vi.mocked(onboardingApi.answerQuestion).mockResolvedValue(answered(STATE, q.id, { kind: 'value', valueId: 'g1' }));
    await show();
    const card = await screen.findByRole('article', { name: q.title });
    const other = within(card).getByRole('button', { name: 'Autre réponse, ou réponses différentes selon les cas' });
    fireEvent.click(other);
    expect(other.getAttribute('aria-pressed')).toBe('true');
    const field = within(card).getByRole('textbox', { name: q.question });
    fireEvent.click(other);
    fireEvent.focus(field);
    fireEvent.click(field);
    fireEvent.change(field, { target: { value: 'Écrite : 10 jours.' } });
    fireEvent.blur(field);
    fireEvent.click(within(card).getByText(q.question, { selector: 'label' }));
    expect(within(card).getByRole('textbox', { name: q.question })).toHaveProperty('value', 'Écrite : 10 jours.');
    expect(other.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(card).getByRole('button', { name: /10 jours.*Procedure_reclamations/ }));
    await waitFor(() => expect(within(card).queryByRole('textbox')).toBeNull());
    expect(other.getAttribute('aria-pressed')).toBe('false');
  });

  it('valeur puis autre réponse : les choix s\'excluent, le texte enregistré remplace la valeur (retours du porteur du 11/12)', async () => {
    const q = byTitle(STATE, 'Délai de réponse à une réclamation');
    const text = '15 jours actuellement, puis 10 jours à compter du 1er janvier 2027';
    vi.mocked(onboardingApi.answerQuestion)
      .mockResolvedValueOnce(answered(STATE, q.id, { kind: 'value', valueId: 'g1' }))
      .mockResolvedValueOnce(answered(STATE, q.id, { kind: 'text', text }));
    await show();
    const card = await screen.findByRole('article', { name: q.title });
    const value = () => within(card).getByRole('button', { name: /10 jours.*Procedure_reclamations/ });
    const other = within(card).getByRole('button', { name: 'Autre réponse, ou réponses différentes selon les cas' });
    fireEvent.click(value());
    await waitFor(() => expect(value().getAttribute('aria-pressed')).toBe('true'));
    fireEvent.click(other);
    expect(other.getAttribute('aria-pressed')).toBe('true');
    expect(value().getAttribute('aria-pressed')).toBe('false');
    expect(within(card).queryAllByRole('button', { pressed: true })).toEqual([other]);
    expect(within(card).getByRole('note').textContent).toBe('Votre réponse précédente, « 10 jours », reste enregistrée tant que vous n\'enregistrez pas ce texte.');
    fireEvent.change(within(card).getByRole('textbox', { name: q.question }), { target: { value: text } });
    fireEvent.click(within(card).getByRole('button', { name: 'Enregistrer la réponse' }));
    await waitFor(() => expect(onboardingApi.answerQuestion).toHaveBeenLastCalledWith('p1', STATE.analysisId, q.id, { answer: { kind: 'text', text }, applyToSameRule: false }));
    expect(await within(card).findByRole('status')).toHaveProperty('textContent', 'Réponse enregistrée');
    expect(value().getAttribute('aria-pressed')).toBe('false');
    expect(within(card).queryByRole('note')).toBeNull();
    expect(other.getAttribute('aria-pressed')).toBe('true');
  });

  it('réponse texte enregistrée : elle reste affichée et modifiable, une modification se réenregistre', async () => {
    const q = byTitle(STATE, 'Délai de réponse à une réclamation');
    const first = 'Écrite : 10 jours. Téléphone : 15 jours.';
    const second = 'Écrite : 10 jours ouvrés. Téléphone : 15 jours.';
    vi.mocked(onboardingApi.answerQuestion)
      .mockResolvedValueOnce(answered(STATE, q.id, { kind: 'text', text: first }))
      .mockResolvedValueOnce(answered(STATE, q.id, { kind: 'text', text: second }));
    await show();
    const card = await screen.findByRole('article', { name: q.title });
    fireEvent.click(within(card).getByRole('button', { name: 'Autre réponse, ou réponses différentes selon les cas' }));
    fireEvent.change(within(card).getByRole('textbox', { name: q.question }), { target: { value: first } });
    fireEvent.click(within(card).getByRole('button', { name: 'Enregistrer la réponse' }));
    expect(await within(card).findByRole('status')).toHaveProperty('textContent', 'Réponse enregistrée');
    const field = within(card).getByRole('textbox', { name: q.question }) as HTMLTextAreaElement;
    expect(field.value).toBe(first);
    const save = within(card).getByRole('button', { name: 'Enregistrer la réponse' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(field, { target: { value: second } });
    expect(within(card).queryByRole('status')).toBeNull();
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(onboardingApi.answerQuestion).toHaveBeenLastCalledWith('p1', STATE.analysisId, q.id, { answer: { kind: 'text', text: second }, applyToSameRule: false }));
    expect(await within(card).findByRole('status')).toBeTruthy();
    expect((within(card).getByRole('textbox', { name: q.question }) as HTMLTextAreaElement).value).toBe(second);
  });

  it('réponse texte rendue par le back à l\'arrivée : le champ la montre, ouvert', async () => {
    const q = byTitle(STATE, 'Délai de réponse à une réclamation');
    const nav = await show(answered(STATE, q.id, { kind: 'text', text: 'Écrite : 10 jours.' }));
    fireEvent.click(item(nav, q.title));
    const card = await screen.findByRole('article', { name: q.title });
    expect((within(card).getByRole('textbox', { name: q.question }) as HTMLTextAreaElement).value).toBe('Écrite : 10 jours.');
    expect(within(card).getByRole('button', { name: 'Autre réponse, ou réponses différentes selon les cas' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(card).getByRole('status').textContent).toBe('Réponse enregistrée');
  });

  it('information incomplète dont les documents donnent une valeur : la valeur cliquable, en plus du champ libre', async () => {
    const q = INCOMPLETE_WITH_VALUE as unknown as Question;
    const s: QuestionsState = { ...STATE, questions: STATE.questions.map(x => (x.id === q.id ? q : x)) };
    vi.mocked(onboardingApi.answerQuestion).mockResolvedValue(answered(s, q.id, { kind: 'value', valueId: 'g1' }));
    const nav = await show(s);
    fireEvent.click(item(nav, q.title));
    const card = await screen.findByRole('article', { name: q.title });
    expect(within(card).getByText('Information incomplète')).toBeTruthy();
    // Le même encadré que pour une contradiction (`ValueChoices`), et le champ libre ouvert.
    const value = within(card).getByRole('button', { name: /Pièce d'identité et justificatif de domicile de moins de 3 mois.*CGV_2024\.pdf · janv\. 2024/ });
    expect(value.closest('.obp-qs-value')).toBeTruthy();
    expect(within(card).getByRole('textbox', { name: q.question })).toBeTruthy();
    // Audit 0.18.0 : les passages du point restent montrés sous la valeur proposée.
    expect(within(card).getByText('Ce que disent vos documents')).toBeTruthy();
    fireEvent.click(value);
    await waitFor(() => expect(onboardingApi.answerQuestion).toHaveBeenCalledWith('p1', STATE.analysisId, q.id, { answer: { kind: 'value', valueId: 'g1' }, applyToSameRule: false }));
    await waitFor(() => expect(value.getAttribute('aria-pressed')).toBe('true'));
  });

  it('information incomplète sans valeur : rien ne change (ce que disent les documents, le champ libre)', async () => {
    const nav = await show();
    fireEvent.click(item(nav, 'Pièces à fournir pour une souscription'));
    const card = await screen.findByRole('article', { name: 'Pièces à fournir pour une souscription' });
    expect(within(card).getByText('Ce que disent vos documents')).toBeTruthy();
    expect(within(card).queryAllByRole('button', { pressed: false }).filter(b => b.classList.contains('obp-qs-value__choose'))).toHaveLength(0);
    expect(within(card).getByRole('textbox', { name: 'Quelles pièces le client doit-il fournir ?' })).toBeTruthy();
  });

  it('passer : la question suivante s\'affiche, la question passée reste sans picto, rien n\'est écrit', async () => {
    const nav = await show();
    const card = await screen.findByRole('article', { name: 'Délai de réponse à une réclamation' });
    fireEvent.click(within(card).getByRole('button', { name: 'Passer' }));
    expect(await screen.findByRole('article', { name: 'Délai de rappel d\'un client' })).toBeTruthy();
    expect(within(item(nav, 'Délai de réponse à une réclamation')).queryByRole('img')).toBeNull();
    expect(onboardingApi.answerQuestion).not.toHaveBeenCalled();
    // Précédent revient ; Question suivante avance.
    fireEvent.click(screen.getByRole('button', { name: 'Précédent' }));
    expect(await screen.findByRole('article', { name: 'Délai de réponse à une réclamation' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Question suivante/ }));
    expect(await screen.findByRole('article', { name: 'Délai de rappel d\'un client' })).toBeTruthy();
  });

  it('plan : grisé tant qu\'une question obligatoire n\'a pas de réponse, avec leur nombre', async () => {
    await show();
    expect(await screen.findByText('10 questions obligatoires attendent votre réponse.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Préparer le plan' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

// ── US 3.3 ───────────────────────────────────────────────────
async function openSettled(title: string) {
  const nav = await show();
  fireEvent.click(item(nav, title));
  return screen.findByRole('article', { name: title });
}

describe('US 3.3 : revoir et changer une réponse réglée par KnowDesk', () => {
  it('comprendre une décision : badge prune, valeur écartée barrée, valeur retenue, règle appliquée, documents traités de la même façon', async () => {
    const sheet = await openSettled('Durée de l\'offre de bienvenue');
    expect(within(sheet).getByText('Réglé automatiquement par KnowDesk')).toBeTruthy();
    expect(within(sheet).getByText('Remplacé par une information prioritaire')).toBeTruthy();
    expect(within(sheet).getByText('60 jours').tagName).toBe('S');
    expect(within(sheet).getByText('Écartée')).toBeTruthy();
    expect(within(sheet).getByText('90 jours')).toBeTruthy();
    expect(within(sheet).getByText('Retenue dans la base')).toBeTruthy();
    expect(within(sheet).getByText(/Règle appliquée/).parentElement!.textContent)
      .toBe('Règle appliquée : les Descriptions d\'offres sont prioritaires sur les Communications aux clients.');
    expect(within(sheet).getByText('« Validité de l\'offre de bienvenue », qui reprenait la même valeur, est traité de la même façon.')).toBeTruthy();
    expect(within(sheet).getAllByRole('button', { name: 'Voir l\'extrait' })).toHaveLength(2);
    expect(within(sheet).getByRole('button', { name: 'Changer la réponse' })).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Modifier mes règles' })).toBeTruthy();
  });

  it('changer la réponse : choix de KnowDesk présélectionné, l\'autre valeur enregistrée, « Réponse modifiée par vous »', async () => {
    const q = byTitle(STATE, 'Durée de l\'offre de bienvenue');
    vi.mocked(onboardingApi.answerQuestion).mockResolvedValue(answered(STATE, q.id, { kind: 'value', valueId: 'g1' }));
    const sheet = await openSettled(q.title);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Changer la réponse' }));
    const change = await screen.findByRole('article', { name: 'Changer la réponse retenue' });
    expect(within(change).getByText('KnowDesk a retenu Fiche_offre_Confort.docx, prioritaire sur Memo_equipe.md. Choisissez une autre réponse si cette règle ne s\'applique pas ici.')).toBeTruthy();
    const knowdesk = within(change).getByRole('button', { name: /90 jours.*Choix de KnowDesk/ });
    expect(knowdesk.getAttribute('aria-pressed')).toBe('true');
    expect(within(change).getByRole('checkbox', { name: 'Appliquer aussi ma réponse à « Validité de l\'offre de bienvenue »' })).toBeTruthy();
    fireEvent.click(within(change).getByRole('button', { name: /60 jours/ }));
    fireEvent.click(within(change).getByRole('button', { name: 'Enregistrer ma réponse' }));
    await waitFor(() => expect(onboardingApi.answerQuestion).toHaveBeenCalledWith('p1', STATE.analysisId, q.id, { answer: { kind: 'value', valueId: 'g1' }, applyToSameRule: false }));
    const back = await screen.findByRole('article', { name: q.title });
    expect(within(back).getByText('Réponse modifiée par vous · 60 jours')).toBeTruthy();
  });

  it('appliquer aux autres documents : la case envoie la portée', async () => {
    const q = byTitle(STATE, 'Durée de l\'offre de bienvenue');
    vi.mocked(onboardingApi.answerQuestion).mockResolvedValue(answered(STATE, q.id, { kind: 'value', valueId: 'g1' }, q.sameRuleQuestionIds));
    const sheet = await openSettled(q.title);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Changer la réponse' }));
    const change = await screen.findByRole('article', { name: 'Changer la réponse retenue' });
    fireEvent.click(within(change).getByRole('button', { name: /60 jours/ }));
    fireEvent.click(within(change).getByRole('checkbox', { name: /Appliquer aussi ma réponse/ }));
    fireEvent.click(within(change).getByRole('button', { name: 'Enregistrer ma réponse' }));
    await waitFor(() => expect(onboardingApi.answerQuestion).toHaveBeenCalledWith('p1', STATE.analysisId, q.id, { answer: { kind: 'value', valueId: 'g1' }, applyToSameRule: true }));
  });

  it('changer la réponse, autre réponse : la zone reste ouverte au second clic', async () => {
    const sheet = await openSettled('Durée de l\'offre de bienvenue');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Changer la réponse' }));
    const change = await screen.findByRole('article', { name: 'Changer la réponse retenue' });
    const other = within(change).getByRole('button', { name: 'Autre réponse, ou réponses différentes selon les cas' });
    fireEvent.click(other);
    fireEvent.click(other);
    expect(other.getAttribute('aria-pressed')).toBe('true');
    expect(within(change).getByRole('textbox')).toBeTruthy();
  });

  it('annuler : la fiche s\'affiche sans changement, rien n\'est écrit', async () => {
    const sheet = await openSettled('Durée de l\'offre de bienvenue');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Changer la réponse' }));
    const change = await screen.findByRole('article', { name: 'Changer la réponse retenue' });
    expect((within(change).getByRole('button', { name: 'Enregistrer ma réponse' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(change).getByRole('button', { name: /60 jours/ }));
    fireEvent.click(within(change).getByRole('button', { name: 'Annuler' }));
    const back = await screen.findByRole('article', { name: 'Durée de l\'offre de bienvenue' });
    expect(within(back).queryByText(/Réponse modifiée par vous/)).toBeNull();
    expect(onboardingApi.answerQuestion).not.toHaveBeenCalled();
  });
});

// ── US 3.4 ───────────────────────────────────────────────────
describe('US 3.4 : modifier ses règles en cours de route', () => {
  it('3 réponses données : « Modifier vos règles ? Vous avez déjà répondu à 3 questions… », Annuler garde tout', async () => {
    const [a, b, c] = STATE.questions.filter(q => q.initialStatus === 'a_repondre');
    let s = answered(STATE, a.id, { kind: 'value', valueId: 'g1' });
    s = answered(s, b.id, { kind: 'value', valueId: 'g1' });
    s = answered(s, c.id, { kind: 'value', valueId: 'g1' });
    vi.mocked(onboardingApi.getQuestions).mockResolvedValue(s);
    const nav = await show(s);
    fireEvent.click(item(nav, 'Délai de rétractation'));
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier mes règles' }));
    const dialog = await screen.findByRole('dialog', { name: 'Modifier vos règles ?' });
    expect(within(dialog).getByText(rulesConfirmText(3))).toBeTruthy();
    expect(rulesConfirmText(3)).toBe('Vous avez déjà répondu à 3 questions. Si vous modifiez votre contexte métier, l\'analyse sera relancée et ces réponses seront effacées.');
    const confirm = within(dialog).getByRole('button', { name: 'Modifier quand même' });
    expect(confirm.className).toContain('danger');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onModifyRules).not.toHaveBeenCalled();
    expect(screen.getByText('3 réponses sur 12')).toBeTruthy();
  });

  it('modifier quand même : l\'étape 2 s\'ouvre', async () => {
    const s = answered(STATE, STATE.questions[7].id, { kind: 'value', valueId: 'g1' });
    const nav = await show(s);
    fireEvent.click(item(nav, 'Délai de rétractation'));
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier mes règles' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Modifier quand même' }));
    expect(onModifyRules).toHaveBeenCalledTimes(1);
  });

  it('étape 3 pas commencée : aucune fenêtre de confirmation', async () => {
    const nav = await show();
    fireEvent.click(item(nav, 'Délai de rétractation'));
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier mes règles' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onModifyRules).toHaveBeenCalledTimes(1);
  });
});
