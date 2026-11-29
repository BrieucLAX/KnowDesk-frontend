import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { RichTextEditor } from './RichTextEditor';
import { reviews } from '../../onboardingProjects/fixtures';

/**
 * L'éditeur réel de la relecture (lot 5a), monté comme dans « Modifier l'article » : barre réduite
 * à gras, italique, liste et lien ; une modification du texte rend un HTML qui garde l'encadré
 * conseillers et les phrases à vérifier, tels quels.
 */
// jsdom n'a pas la géométrie que ProseMirror lit pour faire défiler jusqu'à la sélection.
const noRects = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
const rect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) }) as DOMRect;
for (const proto of [Range.prototype, Element.prototype, Text.prototype] as Array<{ getClientRects?: unknown; getBoundingClientRect?: unknown }>) {
  proto.getClientRects ??= noRects;
  proto.getBoundingClientRect ??= rect;
}

const articles = Object.values(reviews.initial().articles);
const SOUSCRIRE = articles.find(a => a.html.includes('data-type="conseillers"'))!.html;
const DELAI = articles.find(a => a.html.includes('data-phrase-id'))!.html;

const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls[fn.mock.calls.length - 1][0] as string;

function mount(value: string) {
  const onChange = vi.fn();
  render(<RichTextEditor value={value} onChange={onChange} toolbar="review" />);
  return onChange;
}

describe('RichTextEditor toolbar="review"', () => {
  it('la barre ne propose que gras, italique, liste à puces et lien', async () => {
    mount(SOUSCRIRE);
    const bar = await screen.findByRole('toolbar', { name: 'Mise en forme' });
    expect(within(bar).getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(['Gras', 'Italique', 'Liste à puces', 'Lien']);
    expect(screen.queryByText(/caractères/)).not.toBeInTheDocument();
  });

  it('une modification garde l\'encadré conseillers ; la défaire rend le texte d\'origine, à l\'identique', async () => {
    const onChange = mount(SOUSCRIRE);
    const list = await screen.findByRole('button', { name: 'Liste à puces' });
    fireEvent.click(list);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const changed = last(onChange) as string;
    expect(changed).toContain('<ul>');
    expect(changed).toContain('<div data-type="conseillers"><p>Pour les collectivités, la souscription passe par un bon de commande signé.</p></div>');
    fireEvent.click(list);
    await waitFor(() => expect(last(onChange)).toBe(SOUSCRIRE));
  });

  it('une modification garde la marque d\'une phrase à vérifier et son identifiant', async () => {
    const onChange = mount(DELAI);
    const list = await screen.findByRole('button', { name: 'Liste à puces' });
    fireEvent.click(list);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const id = /data-phrase-id="([^"]+)"/.exec(DELAI)![1];
    expect(last(onChange)).toContain(`<mark data-phrase-id="${id}">La mise en service prend 45 jours, et la résiliation se fait sous 15 jours.</mark>`);
    fireEvent.click(list);
    await waitFor(() => expect(last(onChange)).toBe(DELAI));
  });
});
