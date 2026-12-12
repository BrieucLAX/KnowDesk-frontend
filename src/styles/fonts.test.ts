import { describe, it, expect } from 'vitest';
import { readSources } from '../test/readSources';

describe('Police servie par KnowDesk (KD-33)', () => {
  it('aucune source n\'appelle Google Fonts', () => {
    const files = readSources(name => /\.(css|tsx?|html)$/.test(name) && !name.includes('.test.'));
    expect(Object.keys(files).length).toBeGreaterThan(100);
    for (const [path, text] of Object.entries(files)) expect(text, path).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
  });

  it('les fichiers cités existent, en romain et en italique', () => {
    const css = readSources(name => name === 'fonts.css')['/src/styles/fonts.css'];
    const cited = [...css.matchAll(/url\("\.\/fonts\/([^"]+)"\)/g)].map(m => m[1]).sort();
    expect(cited).toEqual(Object.keys(readSources(name => name.endsWith('.woff2'))).map(p => p.split('/').pop()).sort());
    expect(cited.filter(f => f.includes('italic'))).toHaveLength(2);
    expect(css.match(/font-family: "Plus Jakarta Sans"/g)).toHaveLength(4);
  });
});
