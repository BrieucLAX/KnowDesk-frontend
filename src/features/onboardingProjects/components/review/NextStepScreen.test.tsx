import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
vi.mock('../../api/onboardingApi', () => ({ onboardingApi: { getPublication: vi.fn(), publish: vi.fn() } }));
import { ApiError } from '../../../../shared/lib/apiClient';
import { OnboardingResultMessage } from '../../../articles/components/OnboardingResultMessage';
import { onboardingResult } from '../../../articles/lib/onboardingResult';
import { onboardingApi } from '../../api/onboardingApi';
import { publication } from '../../fixtures';
import { chips, choiceMemory, choiceTitle, confirmLines, publishLabel, publishLines, resultText, reviewLeftLabel, reviewLines, type EndingTally } from '../../lib/ending';
import type { PublicationState } from '../../lib/publication';
import { NextStepScreen } from './NextStepScreen';
import { PublishedScreen } from './Publication';

/**
 * La fin de l'onboarding (KD-79, maquettes 10 et 10a), sur les réponses réelles du back local
 * (fixtures/choix/, fixtures/publication-*.response.json).
 */
const api = vi.mocked(onboardingApi);
const onReviewLeft = vi.fn();
const onOpenKnowledge = vi.fn();

function Screen({ initial }: { initial: PublicationState }) {
  const [state, setState] = React.useState(initial);
  return <NextStepScreen projectId="p1" planId="plan" state={state} onState={setState} onReviewLeft={onReviewLeft} onOpenKnowledge={onOpenKnowledge} />;
}
const show = (initial: PublicationState) => render(<Screen initial={initial} />);
const radio = (name: RegExp) => screen.getByRole('radio', { name });
const running = (s: PublicationState, next: 'review' | 'publish'): PublicationState => {
  const launched = publication.launched();
  return { ...s, launch: launched.launch, creation: launched.creation, summary: { ...launched.summary!, next } };
};
const none: EndingTally = { total: 0, verified: 0, toVerify: 0, kept: 0, empty: 0, publishable: 0, incomplete: 0, clients: 0 };

beforeEach(() => { onboardingResult.clear(); localStorage.clear(); });
afterEach(() => { vi.clearAllMocks(); });

describe('L\'écran de choix', () => {
  it('39 articles dont 2 à vérifier et 1 vide : les nombres, « Revoir les 3 articles restants », faire relire présélectionné', () => {
    const state = publication.choice39();
    show(state);
    expect(choiceTitle(state.choice)).toBe('Vos 39 articles sont prêts. Que voulez-vous en faire ?');
    expect(within(screen.getByRole('group', { name: 'Articles' })).getByText('36 articles vérifiés')).toBeInTheDocument();
    expect(screen.getByText('2 à vérifier')).toBeInTheDocument();
    expect(screen.getByText('1 vide')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'FAQ' })).toBeNull();
    expect(radio(/Les faire relire/)).toBeChecked();
    expect(screen.getByText('Les 39 articles passent « En relecture ».')).toBeInTheDocument();
    expect(screen.getByText('2 articles non vérifiés et 1 article vide sont signalés à vos relecteurs.')).toBeInTheDocument();
    expect(screen.getByText(/^38 articles sont visibles par vos conseillers/)).toBeInTheDocument();
    expect(screen.getByText('L\'article vide reste en relecture.')).toBeInTheDocument();
    expect(screen.getByText('Rien n\'est publié tant que vous n\'avez pas continué.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Revoir les 3 articles restants' }));
    expect(onReviewLeft).toHaveBeenCalled();
    expect(api.publish).not.toHaveBeenCalled();
  });

  it('« Envoyer en relecture » part sans confirmation, une seule fois même en double clic', async () => {
    const state = publication.choice39();
    let release!: (s: PublicationState) => void;
    api.publish.mockReturnValue(new Promise(r => { release = r; }));
    show(state);
    const button = screen.getByRole('button', { name: 'Envoyer en relecture' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(screen.queryByRole('dialog')).toBeNull();
    release(running(state, 'review'));
    expect(await screen.findByText('Envoi en relecture en cours')).toBeInTheDocument();
    expect(api.publish).toHaveBeenCalledTimes(1);
    expect(api.publish).toHaveBeenCalledWith('p1', 'plan', { next: 'review' });
  });

  it('« Publier maintenant » : confirmation avec les nombres non nuls, puis la page Articles avec le résultat', async () => {
    const state = publication.choice39();
    api.publish.mockResolvedValue(running(state, 'publish'));
    show(state);
    fireEvent.click(radio(/Les publier maintenant/));
    fireEvent.click(screen.getByRole('button', { name: 'Publier maintenant' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publier 38 articles maintenant ?' });
    const lines = within(dialog).getAllByRole('listitem').map(li => li.textContent);
    expect(lines).toEqual(expect.arrayContaining([
      '36 articles vérifiés', '2 articles non vérifiés seront publiés tels quels', '1 article vide ne sera pas publié et restera en relecture',
    ]));
    expect(dialog.textContent).not.toMatch(/\b0 /);
    expect(api.publish).not.toHaveBeenCalled();
    const online = { ...publication.online(), summary: { ...publication.online().summary!, tally: { articles: state.choice.articles, faqs: state.choice.faqs } }, result: { articles: 38, faqs: 0, failed: [] } };
    api.getPublication.mockResolvedValue(online);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publier 38 articles' }));
    expect(await screen.findByText('Publication en cours')).toBeInTheDocument();
    expect(api.publish).toHaveBeenCalledWith('p1', 'plan', { next: 'publish', stamp: state.choice.stamp });
    await waitFor(() => expect(onOpenKnowledge).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(onboardingResult.peek()).toMatchObject({ articles: 38, failed: [] });
    expect(resultText(online.result, online.summary.tally)).toBe('38 articles publiés. 1 article vide reste en relecture.');
  });

  it('articles et FAQ tous vérifiés : comptés à part, aucune alerte, « Publier 24 articles et 15 FAQ »', async () => {
    const state = publication.choiceFaqs();
    show(state);
    expect(choiceTitle(state.choice)).toBe('Vos 24 articles et 15 FAQ sont prêts. Que voulez-vous en faire ?');
    expect(screen.getByText('24 articles vérifiés')).toBeInTheDocument();
    expect(screen.getByText('15 FAQ vérifiées')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Revoir/ })).toBeNull();
    fireEvent.click(radio(/Les publier maintenant/));
    fireEvent.click(screen.getByRole('button', { name: 'Publier maintenant' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publier 24 articles et 15 FAQ maintenant ?' });
    expect(within(dialog).getByRole('region', { name: 'Articles' })).toHaveTextContent('24 articles vérifiés');
    expect(within(dialog).getByRole('region', { name: 'FAQ' })).toHaveTextContent('15 FAQ vérifiées');
    expect(dialog.querySelector('.bulk-publish__icon--warning')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.publish).not.toHaveBeenCalled();
  });

  it('rôle sans droit de publier : le choix est grisé avec sa raison', () => {
    const state = publication.choice39();
    show({ ...state, choice: { ...state.choice, canPublish: false } });
    expect(radio(/Les publier maintenant/)).toBeDisabled();
    expect(screen.getByText('Votre rôle ne permet pas de publier.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Envoyer en relecture' })).toBeEnabled();
  });

  it('refus qui tient au projet : bouton grisé avec le message du back', () => {
    show({ ...publication.choice39(), launch: { allowed: false, code: 'ONBOARDING_IN_PROGRESS', message: 'Une rédaction est en cours.' } });
    expect(screen.getByRole('button', { name: 'Envoyer en relecture' })).toBeDisabled();
    expect(screen.getByText('Une rédaction est en cours.')).toBeInTheDocument();
  });

  it('contenus changés depuis la confirmation : la fenêtre se ferme, les nombres sont relus', async () => {
    const state = publication.choice39();
    api.publish.mockRejectedValue(new ApiError('PUBLICATION_CHANGED', 'Vos contenus ont changé.', 409));
    api.getPublication.mockResolvedValue(publication.choiceFaqs());
    show(state);
    fireEvent.click(radio(/Les publier maintenant/));
    fireEvent.click(screen.getByRole('button', { name: 'Publier maintenant' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Publier 38 articles' }));
    expect(await screen.findByText('24 articles vérifiés')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('création interrompue : la reprise garde le choix d\'origine', async () => {
    const failed = publication.publishFailed();
    api.publish.mockResolvedValue(running(failed, 'publish'));
    show(failed);
    expect(screen.getByText(/La publication s'est interrompue/)).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre la publication' }));
    await waitFor(() => expect(api.publish).toHaveBeenCalledWith('p1', 'plan', expect.objectContaining({ next: 'publish' })));
  });
});

describe('Le résultat', () => {
  it('échec partiel : la page Articles nomme ce qui n\'est pas parti, une seule fois ; l\'écran du projet le redit', async () => {
    const state = publication.partial();
    onboardingResult.set({ ...state.result!, tally: state.summary!.tally });
    const { unmount } = render(<OnboardingResultMessage />);
    const dialog = await screen.findByRole('dialog', { name: '3 contenus n\'ont pas été publiés' });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText(/^5 articles publiés\./)).toHaveTextContent('3 contenus n\'ont pas été publiés.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    unmount();
    const again = render(<OnboardingResultMessage />);
    expect(again.container).toBeEmptyDOMElement();
    render(<PublishedScreen projectId="p1" state={state} knowledgeEnabled onOpenKnowledge={onOpenKnowledge} />);
    expect(screen.getByRole('region', { name: 'Contenus non publiés' })).toHaveTextContent('3 contenus n\'ont pas été publiés');
  });
});

describe('Le message sur la page Articles', () => {
  it('tout est parti : un message en haut de la page, sans fenêtre', () => {
    onboardingResult.set({ articles: 38, faqs: 12, failed: [], tally: null });
    render(<OnboardingResultMessage />);
    expect(screen.getByRole('status')).toHaveTextContent('38 articles et 12 FAQ publiés.');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Les phrases', () => {
  const a = (t: Partial<EndingTally>): EndingTally => ({ ...none, ...t });
  it('accords au singulier, FAQ seules, jamais un nombre nul', () => {
    const one = { articles: a({ total: 1, toVerify: 1, publishable: 1, clients: 1 }), faqs: none };
    expect(choiceTitle(one)).toBe('Votre article est prêt. Que voulez-vous en faire ?');
    expect(reviewLeftLabel(one)).toBe('Revoir l\'article restant');
    expect(reviewLines(one).slice(0, 2)).toEqual(['L\'article passe « En relecture ».', 'Ni vos conseillers ni vos clients ne le voient pour l\'instant.']);
    const mixed = { articles: a({ total: 1, toVerify: 1, publishable: 1 }), faqs: a({ total: 12, toVerify: 2, publishable: 12 }) };
    expect(choiceTitle(mixed)).toBe('Votre article et vos 12 FAQ sont prêts. Que voulez-vous en faire ?');
    expect(reviewLeftLabel(mixed)).toBe('Revoir l\'article et les 2 FAQ restants');
    expect(publishLines(one)).toEqual(['1 article est visible par vos conseillers, et aussi par vos clients.', '1 article n\'a pas été vérifié.']);
    const faqs = { articles: none, faqs: a({ total: 2, toVerify: 2, publishable: 2, incomplete: 1 }) };
    expect(choiceTitle(faqs)).toBe('Vos 2 FAQ sont prêtes. Que voulez-vous en faire ?');
    expect(reviewLeftLabel(faqs)).toBe('Revoir les 2 FAQ restantes');
    expect(reviewLines(faqs)).toContain('2 FAQ non vérifiées sont signalées à vos relecteurs.');
    expect(publishLines(faqs)).toEqual(['2 FAQ sont visibles par vos conseillers.', '2 FAQ n\'ont pas été vérifiées.', '1 FAQ a une information à compléter.']);
    expect(publishLabel(faqs)).toBe('Publier 2 FAQ');
    expect(chips('faq', faqs.faqs).map(c => c.label)).toEqual(['2 FAQ à vérifier']);
    expect(confirmLines('faq', faqs.faqs).map(l => l.strong + l.rest)).toEqual(['2 FAQ non vérifiées seront publiées telles quelles', '1 FAQ avec une information à compléter']);
  });
  it('tout est vide : publier n\'est pas possible', () => {
    const empty = { articles: a({ total: 2, empty: 2 }), faqs: none };
    expect(publishLines(empty)).toEqual(['Tous vos contenus sont vides : il n\'y a rien à publier.']);
  });
  it('l\'écran quitté sans choisir est retrouvé, par projet', () => {
    choiceMemory.write('p1', true);
    expect([choiceMemory.read('p1'), choiceMemory.read('p2')]).toEqual([true, false]);
    choiceMemory.write('p1', false);
    expect(choiceMemory.read('p1')).toBe(false);
  });
});
