import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('../api/onboardingApi', () => ({
  onboardingApi: { getAiLog: vi.fn(), launchPlan: vi.fn() },
}));

import { onboardingApi } from '../api/onboardingApi';
import { ActionBarHost } from '../../../shared/components/ui/ActionBar';
import { PlanProgress } from './base/PlanTab';
import { AiActivity } from './AiActivity';
import { aiLogLines, retryText, showsDetail, type AiLog } from '../lib/aiLog';
import type { OnboardingPlan } from '../lib/plan';
// Réponses réelles du back local (KnowDesk, tests/integration/onboarding-ai-log.test.ts,
// KD_AI_LOG_FIXTURES_DIR) : 502 en série sur `plan_sujets`, une image au format illisible.
import WAITING from '../fixtures/ai-log/ai-log-attente.json';
import SECOND from '../fixtures/ai-log/ai-log-reussi-2e-essai.json';
import FAILED from '../fixtures/ai-log/ai-log-echec-4-appels.json';
import FAILED_SUPERADMIN from '../fixtures/ai-log/ai-log-echec-4-appels-superadmin.json';

const api = vi.mocked(onboardingApi);
const logOf = (fixture: { data: unknown }) => JSON.parse(JSON.stringify(fixture.data)) as AiLog;

const plan = (extra: Partial<OnboardingPlan> = {}): OnboardingPlan => ({
  id: 'plan-1', analysisId: 'an-1', generation: 1, status: 'failed', stage: 'plan', done: 0, total: 0,
  errorCode: 'provider_error', decisionCount: 0, createdAt: '2026-12-14T19:45:11Z',
  submittedAt: '2026-12-14T19:45:12Z', finishedAt: '2026-12-14T19:48:57Z', ...extra,
} as OnboardingPlan);

beforeEach(() => { for (const fn of Object.values(api)) fn.mockReset(); });
afterEach(() => { vi.useRealTimers(); });

describe('KD-68 — journal en français simple', () => {
  it('compte simple : réussi au 2e essai, sans code technique', () => {
    const lines = aiLogLines(logOf(SECOND));
    expect(lines.map(l => `${l.time} — ${l.text}`)).toEqual([
      '20 h 45 — Proposition des catégories et des articles : Mistral n\'a pas répondu (panne de leur côté). Nouvel essai dans 30 s.',
      '20 h 45 — Proposition des catégories et des articles : réussi au 2e essai.',
    ]);
    expect(lines.every(l => l.technical === null)).toBe(true);
    expect(showsDetail(logOf(SECOND), 'succeeded')).toBe(true);
  });

  it('échec après 4 appels : 30 s, 1 min, 2 min, l\'image ignorée nommée, puis l\'arrêt', () => {
    const lines = aiLogLines(logOf(FAILED), { errorCode: 'provider_error', finishedAt: '2026-12-14T19:48:57Z' });
    expect(lines.map(l => l.text)).toEqual([
      'schema-circuit.png (Guide.docx) n\'a pas pu être lue : format non pris en charge. Elle a été ignorée, la suite a continué.',
      'Proposition des catégories et des articles : Mistral n\'a pas répondu (panne de leur côté). Nouvel essai dans 30 s.',
      'Proposition des catégories et des articles : Mistral n\'a pas répondu (panne de leur côté). Nouvel essai dans 1 min.',
      'Proposition des catégories et des articles : Mistral n\'a pas répondu (panne de leur côté). Nouvel essai dans 2 min.',
      'Proposition des catégories et des articles : Mistral n\'a pas répondu (panne de leur côté). Échec après 4 essais.',
      'Arrêt : Mistral est resté indisponible après tous les essais (panne de leur côté).',
    ]);
    expect(lines.every(l => l.technical === null)).toBe(true);
  });

  it('superadmin : code HTTP, classe d\'erreur et identifiant de la tâche en plus', () => {
    const log = logOf(FAILED_SUPERADMIN);
    expect(log.taskId).not.toBeNull();
    const lines = aiLogLines(log, { errorCode: 'provider_error', finishedAt: null });
    expect(lines[1].technical).toBe('HTTP 502 · TransientProviderError');
    expect(lines[0].technical).toBeNull();   // image ignorée : rien de technique
    expect(lines[lines.length - 1].technical).toBe('provider_error');
  });

  it('rien ne s\'affiche sans incident, sauf en échec', () => {
    const empty: AiLog = { taskId: null, task: null, events: [], omitted: 0, retry: null };
    expect(showsDetail(empty, 'succeeded')).toBe(false);
    expect(showsDetail(empty, 'running')).toBe(false);
    expect(showsDetail(empty, 'failed')).toBe(true);
  });

  it('« Mistral ne répond pas, nouvel essai dans 30 s », puis 1 min et 2 min', () => {
    const retry = logOf(WAITING).retry!;
    const at = new Date(retry.retryAt).getTime();
    expect(retryText(retry, at - 30_000)).toMatch(/^Mistral ne répond pas, nouvel essai dans 30 s /);
    expect(retryText({ ...retry, delaySeconds: 60 }, at - 60_000)).toMatch(/nouvel essai dans 1 min /);
    expect(retryText({ ...retry, delaySeconds: 120 }, at - 120_000)).toMatch(/nouvel essai dans 2 min /);
    expect(retryText(retry, at + 1000)).toMatch(/nouvel essai en cours/);
    expect(retryText(null, at)).toBeNull();
  });
});

describe('KD-68 — écrans', () => {
  it('pendant l\'attente, le bandeau le dit en clair et le compte à rebours avance', async () => {
    const log = logOf(WAITING);
    const retryAt = new Date(log.retry!.retryAt).getTime();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(retryAt - 30_000);
    api.getAiLog.mockResolvedValue(log);
    render(<AiActivity projectId="p1" taskId="plan-1" status="running" what="la préparation du plan" />);
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/Mistral ne répond pas, nouvel essai dans 30 s/));
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.getByRole('status').textContent).toMatch(/nouvel essai dans 20 s/);
  });

  it('plan en échec : « Relancer la préparation » relance directement ; « Voir le détail » ouvre le journal', async () => {
    api.getAiLog.mockResolvedValue(logOf(FAILED));
    const onRelaunch = vi.fn();
    render(<ActionBarHost><PlanProgress plan={plan()} projectId="p1" onGoToClarify={vi.fn()} onRelaunch={onRelaunch} /></ActionBarHost>);
    expect(screen.queryByRole('button', { name: 'Aller à « Questions »' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Relancer la préparation' }));
    expect(onRelaunch).toHaveBeenCalledTimes(1);

    fireEvent.click(await screen.findByRole('button', { name: 'Voir le détail' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Détail de la préparation du plan')).toBeTruthy();
    const items = within(dialog).getAllByRole('listitem').map(li => li.textContent);
    expect(items[0]).toBe('20 h 44schema-circuit.png (Guide.docx) n\'a pas pu être lue : format non pris en charge. Elle a été ignorée, la suite a continué.');
    expect(items[1]).toBe('20 h 45Proposition des catégories et des articles : Mistral n\'a pas répondu (panne de leur côté). Nouvel essai dans 30 s.');
    expect(items[items.length - 1]).toMatch(/^20 h 48Arrêt : Mistral est resté indisponible/);
    expect(dialog.textContent).not.toMatch(/HTTP|TransientProviderError|Tâche :/);
  });

  it('superadmin : le même journal, avec les codes techniques et l\'identifiant de la tâche', async () => {
    api.getAiLog.mockResolvedValue(logOf(FAILED_SUPERADMIN));
    render(<ActionBarHost><PlanProgress plan={plan()} projectId="p1" onGoToClarify={vi.fn()} onRelaunch={vi.fn()} /></ActionBarHost>);
    fireEvent.click(await screen.findByRole('button', { name: 'Voir le détail' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toMatch(/Tâche : /);
    expect(dialog.textContent).toMatch(/\[HTTP 502 · TransientProviderError\]/);
  });

  it('des réponses à préciser : « Aller à « Questions » », pas de relance', () => {
    api.getAiLog.mockRejectedValue(new Error('absent'));
    render(<ActionBarHost><PlanProgress plan={plan({ errorCode: 'answers_unclear' })} projectId="p1" onGoToClarify={vi.fn()} onRelaunch={vi.fn()} /></ActionBarHost>);
    expect(screen.getByRole('button', { name: 'Aller à « Questions »' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Relancer la préparation' })).toBeNull();
  });

  it('réussie sans incident : aucun bouton', async () => {
    api.getAiLog.mockResolvedValue({ taskId: null, task: null, events: [], omitted: 0, retry: null });
    render(<AiActivity projectId="p1" taskId="plan-1" status="succeeded" what="la préparation du plan" />);
    await waitFor(() => expect(api.getAiLog).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Voir le détail' })).toBeNull();
  });

  it('réussie au 2e essai : « Voir le détail » reste proposé', async () => {
    api.getAiLog.mockResolvedValue(logOf(SECOND));
    render(<AiActivity projectId="p1" taskId="plan-1" status="succeeded" what="la préparation du plan" />);
    expect(await screen.findByRole('button', { name: 'Voir le détail' })).toBeTruthy();
  });
});

// KD-68, suite (Q2 du PO) : réponses réelles du back local (même test, même dossier).
import OUTPUTS from '../fixtures/ai-log/ai-log-sorties-hors-format.json';
import PREFILL from '../fixtures/ai-log/ai-log-prefill-fiche-vide.json';
import { PrefillActivity } from './AiActivity';

describe('KD-68, suite — sorties inexploitables et passages non placés', () => {
  it('contenu d\'origine gardé, puis passages non placés, dits en clair', () => {
    expect(aiLogLines(logOf(OUTPUTS)).map(l => l.text)).toEqual([
      'Rédaction des questions : la réponse de Mistral était inexploitable (2 essais). Rien n\'est perdu : les questions gardent leur texte par défaut.',
      'Placement des passages restants : 3 passages de « Note de service.docx » n\'ont été placés dans aucun article (Mistral ne les a pas repris). Ils ne figurent pas dans les mises à jour.',
    ]);
    expect(showsDetail(logOf(OUTPUTS), 'succeeded')).toBe(true);
  });

  it('tableau d\'un PDF illisible : l\'endroit est nommé, puis l\'arrêt', () => {
    const log: AiLog = { taskId: null, task: 'analysis', omitted: 0, retry: null, events: [{
      at: '2026-12-15T09:00:00Z', stage: 'images', step: 'transcribe_table', kind: 'gave_up', cause: 'output_invalid',
      attempt: 1, delaySeconds: null, timeLimit: false, document: 'Grille.pdf', image: null, location: 'page 3',
    }] };
    expect(aiLogLines(log, { errorCode: 'model_output_invalid', finishedAt: null }).map(l => l.text)).toEqual([
      'Lecture des tableaux (Grille.pdf, page 3) : la réponse de Mistral était inexploitable. Échec après 1 essai.',
      'Arrêt : la réponse de Mistral était inexploitable.',
    ]);
  });

  it('Contexte métier : « Voir le détail » dit que la fiche n\'a pas été pré-remplie', async () => {
    (api as unknown as { getPrefillAiLog: ReturnType<typeof vi.fn> }).getPrefillAiLog = vi.fn().mockResolvedValue(logOf(PREFILL));
    render(<PrefillActivity projectId="p1" status="termine" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Voir le détail' }));
    expect(screen.getByRole('dialog').textContent).toMatch(/Préparation du contexte métier : la réponse de Mistral était inexploitable \(2 essais\)\. Rien n'est perdu : la fiche n'a pas été pré-remplie/);
  });

  it('Contexte métier en cours de préparation : rien', () => {
    const { container } = render(<PrefillActivity projectId="p1" status="en_cours" />);
    expect(container.textContent).toBe('');
  });
});
