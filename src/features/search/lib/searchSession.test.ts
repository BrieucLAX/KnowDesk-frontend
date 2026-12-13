import { describe, it, expect } from 'vitest';
import { createSearchSession, SETTLED_MS, type FinishedSearch } from './searchSession';

function setup() {
  let t = 0;
  const sent: Array<[FinishedSearch, boolean]> = [];
  const session = createSearchSession({ record: (s, closing) => sent.push([s, closing]), now: () => t });
  return { session, sent, wait: (ms: number) => { t += ms; } };
}

describe('KD-47 : une recherche terminée = un envoi, jamais un par frappe', () => {
  it('frappes successives : seule la recherche restée à l\'écran est envoyée', () => {
    const { session, sent, wait } = setup();
    for (const q of ['r', 're', 'rési', 'résilier', 'résilier mon contrat']) {
      session.typing(); wait(200); session.shown(q, 3); wait(300);
    }
    expect(sent).toHaveLength(0);
    wait(SETTLED_MS);
    session.cleared();
    expect(sent).toEqual([[{ query: 'résilier mon contrat', resultsCount: 3, opened: false }, false]]);
  });

  it('un résultat ouvert finit la recherche, une seule fois', () => {
    const { session, sent } = setup();
    session.shown('frais de port', 2);
    session.opened();
    session.opened();
    session.closed();
    expect(sent).toEqual([[{ query: 'frais de port', resultsCount: 2, opened: true }, false]]);
  });

  it('une autre recherche affichée après 1,5 s finit la précédente ; sans résultat compté', () => {
    const { session, sent, wait } = setup();
    session.shown('chèque cadeau', 0); wait(SETTLED_MS);
    session.typing(); session.shown('carte cadeau', 1);
    expect(sent).toEqual([[{ query: 'chèque cadeau', resultsCount: 0, opened: false }, false]]);
  });

  it('la réponse IA de la recherche est jointe ; celle d\'une autre recherche, non', () => {
    const { session, sent, wait } = setup();
    session.shown('délai de rétractation', 0);
    session.answered('autre chose', 'answered');
    session.answered('Délai de rétractation ', 'unsure');
    wait(SETTLED_MS); session.cleared();
    expect(sent[0][0]).toEqual({ query: 'délai de rétractation', resultsCount: 0, opened: false, ai: 'unsure' });
  });

  it('page quittée : la recherche à l\'écran part, même tout de suite (envoi qui survit à la page)', () => {
    const { session, sent } = setup();
    session.shown('adresse', 4);
    session.closed();
    expect(sent).toEqual([[{ query: 'adresse', resultsCount: 4, opened: false }, true]]);
  });

  it('les mêmes résultats relus ne font pas une nouvelle recherche ; rien sans recherche', () => {
    const { session, sent, wait } = setup();
    session.cleared(); session.opened(); session.closed();
    session.shown('tarif', 2); session.shown('tarif ', 2); wait(SETTLED_MS); session.cleared();
    expect(sent).toHaveLength(1);
  });
});
