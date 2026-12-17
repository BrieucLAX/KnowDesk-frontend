import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ArticleEssentiel } from './ArticleEssentiel';
import { sentenceCount } from '../lib/essentiel';
import { apiClient } from '../../../shared/lib/apiClient';

vi.mock('../../../shared/lib/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));

const TEXT = 'L\'adresse peut être modifiée tant que la commande n\'est pas expédiée. Après expédition, il faut passer par le transporteur.';
// Formes rendues par le back (`essentielFor`, KD-49).
const KNOWDESK = { text: TEXT, origin: 'knowdesk', state: 'affiche', reason: null, articleVersion: 4, writtenAt: '2026-12-13T08:00:00.000Z', editedAt: null, editedBy: null } as const;
const RELU = { ...KNOWDESK, origin: 'relu', editedBy: 'Sophie Martin' } as const;

describe('« L\'essentiel » dans l\'app web (KD-49)', () => {
  beforeEach(() => { vi.restoreAllMocks(); });

  it('rédigé par KnowDesk : mention prune, « Modifier » et « Retirer »', () => {
    const { container } = render(<ArticleEssentiel articleId="a1" essentiel={KNOWDESK} canEdit />);
    expect(screen.getByText('Rédigé par KnowDesk à partir du texte de l\'article')).toBeTruthy();
    expect(screen.getByText(TEXT)).toBeTruthy();
    expect(container.querySelector('.kd-block')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Modifier' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retirer' })).toBeTruthy();
  });

  it('conseiller : le texte seul, sans mention ni bouton', () => {
    const { container } = render(<ArticleEssentiel articleId="a1" essentiel={{ text: TEXT }} canEdit={false} />);
    expect(screen.getByText(TEXT)).toBeTruthy();
    expect(container.textContent).not.toMatch(/KnowDesk|Vérifié|Modifier/);
  });

  it('modifié à la main : PUT, puis « Vérifié » ; plus de 3 phrases refusé sans appel', async () => {
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue({ ...RELU, text: 'Annulation avant expédition.' });
    render(<ArticleEssentiel articleId="a1" essentiel={KNOWDESK} canEdit />);
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }));
    const box = screen.getByRole('textbox');
    fireEvent.change(box, { target: { value: 'Un. Deux. Trois. Quatre.' } });
    expect(screen.getByText('4 / 3 phrases')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(screen.getByRole('alert').textContent).toBe('Le résumé fait 3 phrases au plus.');
    expect(put).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: 'Annulation avant expédition.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(screen.getByText('Vérifié')).toBeTruthy());
    expect(put).toHaveBeenCalledWith('/articles/a1/essentiel', { text: 'Annulation avant expédition.' });
    expect(screen.getByText('Annulation avant expédition.')).toBeTruthy();
  });

  it('relu gardé après une nouvelle version : « Vérifié » et « À revoir » ; « Garder ce résumé » le réenregistre tel quel', async () => {
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue({ ...RELU, articleVersion: 5 });
    render(<ArticleEssentiel articleId="a1" essentiel={{ ...RELU, state: 'a_revoir', articleVersion: 3 }} canEdit />);
    expect(screen.getByText('Vérifié')).toBeTruthy();
    expect(screen.getByText('À revoir')).toBeTruthy();
    expect(screen.getByText(/L'article a changé depuis cette relecture \(version 3\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Garder ce résumé' }));
    await waitFor(() => expect(screen.queryByText('À revoir')).toBeNull());
    expect(put).toHaveBeenCalledWith('/articles/a1/essentiel', { text: TEXT });
  });

  it('retirer : confirmation, DELETE, puis « Résumé retiré »', async () => {
    const del = vi.spyOn(apiClient, 'delete').mockResolvedValue({ ...KNOWDESK, state: 'retire' });
    render(<ArticleEssentiel articleId="a1" essentiel={KNOWDESK} canEdit />);
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    const all = screen.getAllByRole('button', { name: 'Retirer' }); fireEvent.click(all[all.length - 1]);
    await waitFor(() => expect(screen.getByText(/Résumé retiré\. KnowDesk en rédigera un/)).toBeTruthy());
    expect(del).toHaveBeenCalledWith('/articles/a1/essentiel');
    expect(screen.getByRole('button', { name: 'Écrire le résumé' })).toBeTruthy();
  });

  it('refusé par le contrôle : la raison, et « Écrire le résumé » ; en attente : rien à faire', () => {
    const { rerender } = render(<ArticleEssentiel articleId="a1" essentiel={{ ...KNOWDESK, state: 'refuse', text: 'x', reason: 'un montant du résumé n\'est pas dans l\'article (25,00 €)' }} canEdit />);
    expect(screen.getByText('Pas de résumé : un montant du résumé n\'est pas dans l\'article (25,00 €).')).toBeTruthy();
    expect(screen.queryByText('x')).toBeNull();
    rerender(<ArticleEssentiel articleId="a1" essentiel={{ ...KNOWDESK, state: 'en_attente', text: null }} canEdit />);
    expect(screen.getByRole('status').textContent).toBe('KnowDesk rédige le résumé de cette version…');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('compte les phrases comme le back', () => {
    expect([sentenceCount(TEXT), sentenceCount('1. Ouvrir. Puis fermer !'), sentenceCount('  ')]).toEqual([2, 2, 0]);
  });
});
