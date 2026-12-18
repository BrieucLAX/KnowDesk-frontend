import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

vi.mock('../../api/onboardingApi', () => ({
  onboardingApi: { getQuestions: vi.fn(), answerQuestion: vi.fn(), cancelQuestionAnswer: vi.fn() },
}));

import { onboardingApi } from '../../api/onboardingApi';
import { QuestionsStep } from './QuestionsStep';
import { ActionBarHost } from '../../../../shared/components/ui/ActionBar';
import { decisionReminder, ruleApplied, ruleLine, type Question, type QuestionsState } from '../../lib/questions';
import ONDINE from '../../fixtures/emails/back/questions-0.18.0-ondine-emails.response.json';

/**
 * KD-1 lot 2 : la règle de priorité des e-mails internes (« Communications internes ») à l'étape 3,
 * sur la réponse réelle du back local (`GET …/questions`, analyse du jeu fictif « Ondine Eau » :
 * deux `annonce_email`, un `priorite_type`, un `message_cite`, un `annonce_a_confirmer`, un `incomplet`).
 * L'étape est rendue directement (`QuestionsStep`) : aucun audit « Ondine » n'est enregistré, et
 * l'aiguillage par `AuditTab` est déjà couvert par les autres fichiers. Aucun appel réel.
 */
const STATE = ONDINE as unknown as QuestionsState;
const PRICE = 'Prix de l\'abonnement Ondine Essentielle';
const TWO = 'Deux documents donnent des informations différentes';

function show() {
  vi.mocked(onboardingApi.getQuestions).mockResolvedValue(STATE);
  render(
    <ActionBarHost>
      <QuestionsStep projectId="p1" analysisId={STATE.analysisId} onModifyRules={() => {}} planAction={() => null} />
    </ActionBarHost>,
  );
  return screen.findByRole('complementary', { name: 'Liste des questions' });
}
/** La question n° `index` d'une catégorie de la liste, ouverte ; rend sa carte ou sa fiche. */
async function open(nav: HTMLElement, category: string, index: number, title: string) {
  const group = within(nav).getByRole('group', { name: new RegExp(`^${category}`) });
  fireEvent.click(within(group).getAllByRole('button')[index]);
  return screen.findByRole('article', { name: title });
}
const text = (el: HTMLElement) => el.textContent!.replace(/\s+/g, ' ');

afterEach(() => { vi.clearAllMocks(); });

describe('KD-1 lot 2 : un e-mail interne qui annonce un changement (annonce_email)', () => {
  it('avec une date d\'effet : la règle, l\'annonce, sa phrase mot pour mot, la date d\'effet ; la réponse reste modifiable', async () => {
    const sheet = await open(await show(), 'Remplacé par une information plus récente', 0, PRICE);
    const t = text(sheet);
    expect(within(sheet).getByText('Réglé automatiquement par KnowDesk')).toBeTruthy();
    expect(t).toContain('Règle appliquée : un e-mail interne qui annonce clairement un changement l\'emporte s\'il est plus récent.');
    expect(within(sheet).getByText('Changement annoncé par e-mail le 15 déc. 2026')).toBeTruthy();
    expect(within(sheet).getByText('« À compter du 1er février 2027, l\'abonnement Ondine Essentielle passe à 52,00 € par mois. »')).toBeTruthy();
    expect(within(sheet).getByText('S\'applique à partir du 1er févr. 2027 ; la valeur actuelle reste écrite jusque-là.')).toBeTruthy();
    // La valeur de la grille est écartée, celle de l'e-mail retenue.
    expect(t).toContain('Grille tarifaire 2026.docx · sept. 2026');
    expect(t).toContain('Hausse abonnement Essentielle.eml · déc. 2026');

    fireEvent.click(within(sheet).getByRole('button', { name: 'Changer la réponse' }));
    const change = await screen.findByRole('article', { name: 'Changer la réponse retenue' });
    expect(text(change)).toContain('KnowDesk a retenu Hausse abonnement Essentielle.eml, plus récent que Grille tarifaire 2026.docx.');
    expect(within(change).getByText('Choix de KnowDesk')).toBeTruthy();
  });

  it('sans date d\'effet : l\'annonce et sa phrase, aucune ligne « S\'applique à partir du »', async () => {
    const sheet = await open(await show(), 'Remplacé par une information plus récente', 1, TWO);
    expect(within(sheet).getByText('Changement annoncé par e-mail le 1er déc. 2026')).toBeTruthy();
    expect(within(sheet).getByText('« Nouvelle règle : le plafond de remboursement sans validation d\'un responsable passe de 100 € à 150 €, avec effet immédiat. »')).toBeTruthy();
    expect(text(sheet)).not.toContain('S\'applique à partir du');
    expect(within(sheet).getByRole('button', { name: 'Changer la réponse' })).toBeTruthy();
  });

  it('priorite_type, inchangé : la règle de l\'ordre, sans annonce', async () => {
    const sheet = await open(await show(), 'Remplacé par une information prioritaire', 0, TWO);
    expect(text(sheet)).toContain('Règle appliquée : les Tarifs sont prioritaires sur les Communications internes.');
    expect(text(sheet)).not.toContain('Changement annoncé');
  });
});

describe('KD-1 lot 2 : les questions d\'e-mails posées à l\'utilisateur', () => {
  it('annonce_a_confirmer : la ligne qui dit pourquoi la question est posée', async () => {
    const card = await open(await show(), 'Contradictions', 1, 'Écart entre documents');
    expect(within(card).getByText('Un e-mail plus récent donne une autre information, sans annoncer clairement un changement.')).toBeTruthy();
    expect(text(card)).not.toContain('Changement annoncé');
  });

  it('message_cite : la ligne qui dit pourquoi la question est posée', async () => {
    const card = await open(await show(), 'Contradictions', 0, 'Délai de remboursement d\'un trop-perçu');
    expect(within(card).getByText('Cette information n\'est que dans un message cité ou transféré d\'un e-mail : elle ne remplace rien d\'office.')).toBeTruthy();
  });
});

describe('KD-1 lot 2 : dernier_message (absent de l\'analyse enregistrée)', () => {
  // Même forme que la réponse réelle : la question réglée par l'annonce, règle remplacée par `dernier_message`.
  const real = STATE.questions.find(q => q.title === PRICE)!;
  const q: Question = { ...real, rule: { ...real.rule!, kind: 'dernier_message', otherDocumentType: null, otherDocumentTypeName: null, announcement: null } };

  it('la règle appliquée, le rappel « plus récent que », aucune annonce ni ligne de question', () => {
    expect(ruleApplied(q)).toBe('dans un même fil d\'e-mails, le dernier message l\'emporte sur les messages qu\'il cite.');
    expect(decisionReminder(q)).toContain('plus récent que');
    expect(ruleLine(q)).toBeNull();
  });
});

describe('KD-1, finitions : e-mail interne face à un type classé après lui, base comprise', () => {
  const byKind = (kind: string) => (STATE.questions as Question[]).find(q => q.rule?.kind === kind)!;

  it('la ligne ne dit « plus récent » que si c\'est vrai : date manquante (la base n\'en a pas) ou e-mail plus ancien', () => {
    const vague = byKind('annonce_a_confirmer');
    expect(ruleLine(vague)).toBe('Un e-mail plus récent donne une autre information, sans annoncer clairement un changement.');
    const neutral = 'Un e-mail interne donne une autre information, sans annoncer clairement un changement.';
    const withoutDate = { ...vague, values: vague.values.map(v => (v.documentType === 'communications_internes' ? v : { ...v, date: null })) };
    expect(ruleLine(withoutDate)).toBe(neutral);
    const older = { ...vague, values: vague.values.map(v => (v.documentType === 'communications_internes' ? { ...v, date: '2020-01-01' } : v)) };
    expect(ruleLine(older)).toBe(neutral);
  });

  it('une annonce claire gagnée par le rang, sans date d\'envoi : la fiche montre l\'annonce, sans date', async () => {
    const price = (STATE.questions as Question[]).find(q => q.title === PRICE)!;
    const byRank: Question = {
      ...price,
      category: 'remplace_prioritaire',
      rule: { ...price.rule!, kind: 'priorite_type', otherDocumentType: 'base_faq', otherDocumentTypeName: 'Votre base existante',
        announcement: { ...price.rule!.announcement!, sentOn: null } },
    };
    vi.mocked(onboardingApi.getQuestions).mockResolvedValue({ ...STATE, questions: STATE.questions.map(q => (q.id === price.id ? byRank : q)) } as QuestionsState);
    render(
      <ActionBarHost>
        <QuestionsStep projectId="p1" analysisId={STATE.analysisId} onModifyRules={() => {}} planAction={() => null} />
      </ActionBarHost>,
    );
    const nav = await screen.findByRole('complementary', { name: 'Liste des questions' });
    const sheet = await open(nav, 'Remplacé par une information prioritaire', 0, PRICE);
    expect(text(sheet)).toContain('Règle appliquée : les Communications internes sont prioritaires sur votre base existante.');
    expect(within(sheet).getByText('Changement annoncé par e-mail')).toBeTruthy();
    expect(within(sheet).getByText('« À compter du 1er février 2027, l\'abonnement Ondine Essentielle passe à 52,00 € par mois. »')).toBeTruthy();
    expect(ruleApplied(byRank)).toBe('les Communications internes sont prioritaires sur votre base existante.');
  });
});
