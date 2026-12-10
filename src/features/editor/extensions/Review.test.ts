import { describe, it, expect } from 'vitest';
import { Editor } from '@tiptap/core';
import { reviewEditorExtensions } from './Review';
import { reviews } from '../../onboardingProjects/fixtures';
import IMPORTED from '../../onboardingProjects/fixtures/base/relecture-base-importee.json';

/**
 * Relecture (lot 5a) : l'éditeur garde l'encadré conseillers et les phrases à vérifier tels quels.
 * Un aller-retour (chargement puis HTML rendu) qui déroule l'encadré ou perd une marque ferait
 * passer un texte réservé côté clients, ou une phrase non vérifiée pour corrigée.
 */
const roundTrip = (html: string) => {
  const editor = new Editor({ extensions: reviewEditorExtensions(), content: html });
  const out = editor.getHTML();
  editor.destroy();
  return out;
};

describe('Éditeur de la relecture : encadré conseillers et phrases à vérifier', () => {
  it('chaque texte réel de la relecture revient à l\'identique', () => {
    const all = Object.values(reviews.initial().articles).map(a => a.html).filter(h => h !== '');
    expect(all.some(h => h.includes('data-type="conseillers"'))).toBe(true);
    expect(all.some(h => h.includes('data-phrase-id'))).toBe(true);
    for (const html of all) expect(roundTrip(html)).toBe(html);
  });

  it('l\'encadré n\'est jamais déroulé, même avec plusieurs blocs, une liste et une phrase marquée dedans', () => {
    const html = '<p>Public.</p><div data-type="conseillers"><h3>Procédure</h3><p>Étape <strong>une</strong> : <mark data-phrase-id="p-1">bon de commande signé</mark>.</p><ul><li><p>Point</p></li></ul></div>';
    const out = roundTrip(html);
    expect(out).toBe(html);
    const doc = new DOMParser().parseFromString(out, 'text/html');
    const box = doc.querySelector('div[data-type="conseillers"]')!;
    expect(box.textContent).toContain('bon de commande signé');
    expect(doc.body.children[0].textContent).toBe('Public.');
  });

  it('une marque garde son identifiant, à côté du gras et d\'un lien', () => {
    const html = '<p><mark data-phrase-id="a"><strong>Deux</strong> passages</mark> et <a href="https://exemple.fr">un lien</a>.</p>';
    expect(roundTrip(html)).toBe(html);
  });

  it('KD-20 : les images d\'une base importée restent dans le texte modifié', () => {
    const withImages = Object.values(IMPORTED.articles).map(a => a.html).filter(h => h.includes('<img'));
    expect(withImages.length).toBeGreaterThan(0);
    for (const html of withImages) {
      const srcs = [...html.matchAll(/<img src="([^"]+)"/g)].map(m => m[1]);
      const out = roundTrip(html);
      for (const src of srcs) expect(out).toContain(`src="${src}"`);
    }
  });

  it('KD-20 : l\'encadré d\'une base importée reste un encadré', () => {
    const html = '<p>Avant.</p><div data-type="callout" data-callout="info"><p>Un conseil.</p></div>';
    // L'éditeur ajoute sa classe, que le back retire : l'encadré, son type et son texte restent.
    expect(roundTrip(html).replace(' class="callout"', '')).toBe(html);
  });
});
