import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ArticleText } from './ArticleText';
import { readSources } from '../../../../test/readSources';

/*
 * Retours du porteur du 11/12, point 8 : « Voir aussi  Pose d'un compteur  . » Un lien vers un autre
 * article de la base, dans le texte, prenait le style d'un bouton (`rv-link` : marges et hauteur).
 */
describe('ArticleText : un lien vers un autre article est un lien du texte', () => {
  it('sans la classe d\'un bouton, et sans marge dans sa feuille', () => {
    const html = '<p>Voir aussi <a href="#kd-page-p7">Pose d\'un compteur</a>.</p>';
    render(<ArticleText html={html} phrases={[]} renderPhrase={() => null} onPageLink={() => {}} />);
    const link = screen.getByRole('link', { name: 'Pose d\'un compteur' });
    expect(link).toHaveClass('rv-text-link');
    expect(link).not.toHaveClass('rv-link');
    expect(link.parentElement?.textContent).toBe('Voir aussi Pose d\'un compteur.');
    const css = Object.entries(readSources(n => n === 'review.css')).find(([path]) => path.includes('/review/'))?.[1] ?? '';
    const rule = /\.rv-text-link \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).not.toBe('');
    expect(rule).not.toMatch(/padding|min-height|display/);
  });
});
