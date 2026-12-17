import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
vi.mock('../../api/onboardingApi', () => ({
  onboardingApi: {
    getReview: vi.fn(), markReviewed: vi.fn(), getPublication: vi.fn(), publish: vi.fn(), inviteReviewers: vi.fn(),
    validatePhrase: vi.fn(), correctPhrase: vi.fn(), saveReviewText: vi.fn(), updateReviewArticle: vi.fn(),
    moveReviewArticle: vi.fn(), deleteReviewArticle: vi.fn(), addReviewArticle: vi.fn(), reopenPlan: vi.fn(),
  },
}));
vi.mock('../../../editor/components/RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea aria-label="Texte de l'article" value={value} onChange={e => onChange(e.target.value)} />
  ),
}));
import { onboardingApi } from '../../api/onboardingApi';
import { ReviewView } from './ReviewView';
import { summaryChips } from '../../lib/publication';
import { publication } from '../../fixtures';

/**
 * L'écran qui suit « Envoyer en relecture » (lot 5b, US 6.2 ; maquette Fin.dc.html), par l'écran qui
 * aiguille (`ReviewView`), sur les réponses réelles du back local (fixtures/publication-*.response.json,
 * réenregistrées pour KD-79). L'écran de choix a ses tests : `NextStepScreen.test.tsx`.
 */
const api = vi.mocked(onboardingApi);
const PLAN_ID = publication.review().planId;
const RESILIER = 'Comment résilier mon contrat ?';
const onHead = vi.fn();
const onOpenKnowledge = vi.fn();

const show = (props: Partial<React.ComponentProps<typeof ReviewView>> = {}) => render(
  <ReviewView projectId="p1" planId={PLAN_ID} fallback={<p>Affichage d'avant</p>} onGoToClarify={vi.fn()}
    onOpenPlan={vi.fn()} onHead={onHead} knowledgeEnabled onOpenKnowledge={onOpenKnowledge} {...props} />,
);

beforeEach(() => {
  api.getReview.mockResolvedValue(publication.review());
  api.getPublication.mockResolvedValue(publication.initial());
});
afterEach(() => { vi.clearAllMocks(); vi.useRealTimers(); });

describe('US 6.2 – Inviter les relecteurs (écran de fin)', () => {
  beforeEach(() => { api.getPublication.mockResolvedValue(publication.done()); });

  it('bilan, « Et ensuite ? » et « Aller à ma base » ; l\'envoi en relecture n\'est jamais dit « publié »', async () => {
    const { container } = show();
    const bilan = await screen.findByRole('region', { name: 'Bilan de l\'onboarding' });
    expect(bilan).toHaveTextContent('1 article vérifié7 à vérifier1 vide');
    const next = screen.getByRole('heading', { name: 'Et ensuite ?' }).parentElement!;
    expect(within(next).getAllByRole('listitem').map(li => li.textContent)).toEqual([
      '1Vos équipes relisentElles commentent et valident les contenus, en priorité ceux que vous n\'avez pas vérifiés.',
      '2Vous corrigezVous traitez les commentaires et complétez ce qui manque.',
      '3Vous publiezUn par un ou en lot, depuis « Articles ». Vos conseillers voient ce que vous publiez.',
    ]);
    await waitFor(() => expect(onHead).toHaveBeenLastCalledWith({
      title: 'Votre base est en relecture',
      lead: 'Vos relecteurs peuvent lire, commenter et modifier les 9 articles ; vous êtes prévenu à chaque commentaire. Vos conseillers ne voient encore rien.',
    }));
    expect(container.textContent).not.toMatch(/publiée|Ouvrir la base|ouvrez la base/);
    fireEvent.click(screen.getByRole('button', { name: 'Aller à ma base' }));
    expect(onOpenKnowledge).toHaveBeenCalled();
    expect(screen.queryByRole('complementary', { name: 'Articles' })).not.toBeInTheDocument();
  });

  it('une base créée avant KD-79 garde ses trois nombres ; jamais un nombre nul', () => {
    const summary = { ...publication.done().summary!, tally: null };
    expect(summaryChips(summary).map(c => c.label)).toEqual(['1 article vérifié', '7 à vérifier', '1 vide']);
    expect(summaryChips({ ...summary, reviewed: 0, toComplete: 0 }).map(c => c.label)).toEqual(['7 à vérifier']);
  });

  it('scénario « inviter par e-mail » : deux adresses séparées par une virgule, « Invitations envoyées »', async () => {
    api.inviteReviewers.mockResolvedValue(publication.sent());
    show();
    const field = await screen.findByLabelText('Adresses e-mail, séparées par des virgules');
    fireEvent.change(field, { target: { value: 'Relectrice@exemple.fr, relecteur@exemple.fr' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer les invitations' }));
    await waitFor(() => expect(api.inviteReviewers).toHaveBeenCalledWith('p1', 'Relectrice@exemple.fr, relecteur@exemple.fr'));
    expect(await screen.findByText('Invitations envoyées')).toBeInTheDocument();
    expect(field).toHaveValue('');
  });

  it('scénario « adresse invalide » : l\'adresse à corriger est nommée et reste dans le champ ; les autres partent', async () => {
    api.inviteReviewers.mockResolvedValue(publication.invalid());
    show();
    const field = await screen.findByLabelText('Adresses e-mail, séparées par des virgules');
    fireEvent.change(field, { target: { value: 'troisieme@exemple.fr, pas-une-adresse' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer les invitations' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Corrigez l\'adresse « pas-une-adresse » : aucune invitation n\'a été envoyée à cette adresse.');
    expect(field).toHaveValue('pas-une-adresse');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Invitations envoyées')).toBeInTheDocument();
    expect(screen.getByText(/fait déjà partie de votre organisation/)).toBeInTheDocument();
  });

  it('champ vide : rien n\'est envoyé', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer les invitations' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Saisissez au moins une adresse e-mail.');
    expect(api.inviteReviewers).not.toHaveBeenCalled();
  });

  it('le lien de relecture à copier, réservé à l\'organisation', async () => {
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    show();
    const link = await screen.findByLabelText('Ou partagez ce lien avec votre équipe');
    expect(link).toHaveValue(`${window.location.origin}/knowledge?relecture=1`);
    expect(link).toHaveAttribute('readonly');
    expect(screen.getByText('Seules les personnes de votre organisation peuvent ouvrir ce lien.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Copier le lien' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/knowledge?relecture=1`));
    expect(await screen.findByRole('button', { name: 'Lien copié' })).toBeInTheDocument();
  });
});
