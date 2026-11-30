import { describe, it, expect } from 'vitest';
import { boardBusy, boardLead, discardedLabel, documentTitle, plainExcerpt, plainFileTitle, sourcesLine, summaryLabel, titlesByFilename, type PlanBoard } from './planBoard';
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

describe('passages écartés : titre du document et texte sans marques de titre (retours du test du 29/11)', () => {
  it('plainFileTitle : sans extension, « _ » et « - » en espaces', () => {
    expect(plainFileTitle('Grille_tarifaire_2025-08.pdf')).toBe('Grille tarifaire 2025 08');
    expect(plainFileTitle('dossier/Memo_equipe.md')).toBe('Memo equipe');
    expect(plainFileTitle('Sans extension')).toBe('Sans extension');
  });

  it('documentTitle : le titre de la fiche du document d\'abord', () => {
    const titles = titlesByFilename([{ filename: 'CGV_2024.pdf', title: ' Conditions générales 2024 ' }, { filename: 'Memo.md', title: null }]);
    expect(documentTitle('CGV_2024.pdf', titles)).toBe('Conditions générales 2024');
    expect(documentTitle('Memo.md', titles)).toBe('Memo');
  });

  it('plainExcerpt : « # » en tête de ligne, soulignés et gras retirés ; le texte inchangé', () => {
    expect(plainExcerpt('# Conditions')).toBe('Conditions');
    expect(plainExcerpt('## Résiliation\nSous **20 jours**.')).toBe('Résiliation\nSous 20 jours.');
    expect(plainExcerpt('Tarifs\n======\nPrix #1 : 12 €')).toBe('Tarifs\nPrix #1 : 12 €');
    expect(plainExcerpt('###### Titre')).toBe('Titre');
  });
});
