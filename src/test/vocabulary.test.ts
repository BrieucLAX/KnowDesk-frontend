import { describe, it, expect } from 'vitest';
import { readSources } from './readSources';

/**
 * KD-79 : « relu » et « non relu » ont disparu de l'interface (« Vérifié », « À vérifier », « Non vérifié »).
 * `'relu'`, seul entre guillemets, est la valeur que le back garde ; jamais montrée.
 */
describe('vocabulaire de l\'interface', () => {
  it('aucun texte ne dit « relu », « relue » ou « non relu »', () => {
    const sources = Object.fromEntries(Object.entries(readSources(n => /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n))).filter(([path]) => !path.includes('/fixtures/')));
    const found = Object.entries(sources).flatMap(([path, text]) => text
      // Les commentaires, avec les lignes gardées à leur place.
      .replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, ' ')).split('\n')
      .map((line, i) => ({ at: `${path}:${i + 1}`, line: line.replace(/(^|\s)\/\/.*$/, '').replace(/'(relu|non_relu)'/g, '') }))
      .filter(({ line }) => /(?<![\p{L}_])relue?s?(?![\p{L}_])/iu.test(line)).map(({ at }) => at));
    expect(found).toEqual([]);
  });
});
