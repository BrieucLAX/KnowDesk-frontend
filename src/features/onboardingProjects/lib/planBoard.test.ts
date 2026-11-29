import { describe, it, expect } from 'vitest';
import { boardBusy, boardLead, discardedLabel, sourcesLine, summaryLabel, type PlanBoard } from './planBoard';
import { hasPlan, readPlan } from './plan';
import { boards, planContent03 } from '../fixtures';

const board = boards.propose();

describe('Plan de la base (lot 4) : libellés', () => {
  it('synthèse : tous les publics, puis un segment par public de la fiche, même à zéro', () => {
    expect(summaryLabel(board)).toBe('6 articles pour tous les publics · 0 pour Particuliers · 1 pour Professionnels · 1 pour Collectivités');
    expect(summaryLabel({ summary: { total: 1, allAudiences: 1, byAudience: [] } })).toBe('1 article pour tous les publics');
  });

  it('passages écartés : une ligne, rien quand il n\'y en a aucun', () => {
    expect(discardedLabel(21)).toBe('21 passages de vos documents ne sont repris dans aucun article');
    expect(discardedLabel(1)).toBe('1 passage de vos documents n\'est repris dans aucun article');
    expect(discardedLabel(0)).toBeNull();
  });

  it('sources d\'un article : documents (KnowDesk), puis le résultat de la recherche (ajouté par vous)', () => {
    const a = { origin: 'knowdesk' as const, sourcesStatus: null, passagesCount: 3, documentsCount: 2 };
    expect(sourcesLine(a)).toEqual({ text: '2 documents sources', tone: 'muted' });
    expect(sourcesLine({ ...a, origin: 'utilisateur', sourcesStatus: 'en_cours' }).text).toBe('Recherche des sources…');
    expect(sourcesLine({ ...a, origin: 'utilisateur', sourcesStatus: 'trouvees' }).text).toBe('3 passages trouvés dans 2 documents');
    expect(sourcesLine({ ...a, origin: 'utilisateur', sourcesStatus: 'aucune' })).toEqual({ text: 'Aucune source trouvée · à rédiger par vous', tone: 'warning' });
    expect(sourcesLine({ ...a, origin: 'utilisateur', sourcesStatus: 'echec' }).tone).toBe('danger');
  });

  it('en-tête de l\'étape et relecture tant que KnowDesk cherche', () => {
    expect(boardLead(board)).toMatch(/^8 articles répartis en 3 catégories\. /);
    expect(boardBusy(board)).toBe(false);
    expect(boardBusy(boards.addEnCours())).toBe(true);
    expect(boardBusy(boards.suggestEnCours())).toBe(true);
    const busy = JSON.parse(JSON.stringify(board)) as PlanBoard;
    busy.categories[0].articles[0].sourcesStatus = 'en_cours';
    expect(boardBusy(busy)).toBe(true);
  });

  it('un audit 0.17.0 a toujours un plan, base existante ou non (un seul parcours)', () => {
    expect(hasPlan('0.17.0', { mode: 'correct' } as never)).toBe(true);
    expect(hasPlan('0.17.0', null)).toBe(true);
    expect(hasPlan('0.16.0', { mode: 'correct' } as never)).toBe(false);
    expect(hasPlan('0.16.0', { mode: 'build' } as never)).toBe(true);
  });

  it('le plan 0.3.0 réel se lit aussi à l\'étape 5 (nombre d\'articles du plan)', () => {
    const plan = readPlan(planContent03.plan);
    expect(plan).not.toBeNull();
    expect(plan!.chapters.flatMap(c => c.subjects).length).toBeGreaterThan(0);
    expect(plan!.chapters.flatMap(c => c.subjects).every(s => s.question !== '')).toBe(true);
  });
});
