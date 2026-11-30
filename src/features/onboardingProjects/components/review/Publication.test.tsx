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
import { ActionBarHost } from '../../../../shared/components/ui/ActionBar';
import { bannerText, FIN_TITLE, summaryChips } from '../../lib/publication';
import type { ReviewState } from '../../lib/review';
import { publication } from '../../fixtures';

/**
 * Publication pour relecture et écran de fin (lot 5b, US 6.1 et 6.2 ; maquettes Relecture.dc.html
 * et Fin.dc.html), par l'écran qui aiguille (`ReviewView`), sur les réponses réelles du back local
 * (fixtures/publication-*.response.json, back 55e372d). Quand aucune réponse enregistrée ne
 * correspond (un article de plus relu), la réponse simulée est la relecture réelle, nombres du
 * bandeau recomptés comme le back.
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

/** « Marquer comme relu » sur un article : le bandeau tel que le back le recompte. */
function reviewedOne(r: ReviewState): ReviewState {
  const id = Object.values(r.articles).find(a => a.title === RESILIER)!.id;
  r.articles[id] = { ...r.articles[id], status: 'relu' };
  r.publication = { ...r.publication!, notReviewed: r.publication!.notReviewed - 1, reviewed: r.publication!.reviewed + 1 };
  return r;
}

beforeEach(() => {
  api.getReview.mockResolvedValue(publication.review());
  api.getPublication.mockResolvedValue(publication.initial());
});
afterEach(() => { vi.clearAllMocks(); vi.useRealTimers(); });

describe('US 6.1 – Publier la base pour relecture', () => {
  it('le texte court du bandeau, sur une ligne (retours du test du 29/11)', () => {
    expect(bannerText({ notReviewed: 5, toComplete: 1 })).toBe('5 articles non relus et 1 à compléter seront signalés aux relecteurs.');
    expect(bannerText({ notReviewed: 0, toComplete: 0 })).toBe('Tous les articles sont relus.');
    expect(bannerText({ notReviewed: 1, toComplete: 0 })).toBe('1 article non relu sera signalé aux relecteurs.');
    expect(bannerText({ notReviewed: 0, toComplete: 2 })).toBe('2 articles à compléter seront signalés aux relecteurs.');
  });

  it('scénario « bandeau à jour » : relire un article de plus retire 1 aux non relus', async () => {
    api.markReviewed.mockResolvedValue(reviewedOne(publication.review()));
    show();
    expect(await screen.findByText('8 articles non relus et 1 à compléter seront signalés aux relecteurs.')).toBeInTheDocument();
    expect(screen.getByText('Prêt à partager avec vos équipes ?')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Marquer comme relu' }));
    expect(await screen.findByText('7 articles non relus et 1 à compléter seront signalés aux relecteurs.')).toBeInTheDocument();
    // Le lancement est relu après chaque écriture (un article en rédaction le grise).
    expect(api.getPublication).toHaveBeenCalledTimes(2);
  });

  it('bandeau collé en bas : la relecture garde sous la liste et l\'article une marge égale à sa hauteur', async () => {
    const spy = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('actionbar') ? 66 : 0;
    });
    try {
      const { container } = render(
        <ActionBarHost>
          <ReviewView projectId="p1" planId={PLAN_ID} fallback={<p>Affichage d'avant</p>} onGoToClarify={vi.fn()}
            onOpenPlan={vi.fn()} onHead={onHead} knowledgeEnabled onOpenKnowledge={onOpenKnowledge} />
        </ActionBarHost>,
      );
      expect(await screen.findByText('Prêt à partager avec vos équipes ?')).toBeInTheDocument();
      await waitFor(() => expect((container.querySelector('.rv') as HTMLElement).style.getPropertyValue('--rv-bar-h')).toBe('66px'));
    } finally {
      spy.mockRestore();
    }
  });

  it('scénario « tout est relu » : le bandeau indique « Tous les articles sont relus »', async () => {
    api.getReview.mockResolvedValue(publication.allReviewed());
    show();
    expect(await screen.findByText('Tous les articles sont relus.')).toBeInTheDocument();
  });

  it('scénario « publier avec des articles non relus » : « Publier pour relecture », puis l\'écran de fin et son bilan', async () => {
    api.publish.mockResolvedValue(publication.launched());
    show();
    const button = await screen.findByRole('button', { name: 'Publier pour relecture' });
    expect(screen.queryByRole('button', { name: 'Créer la base de connaissance' })).not.toBeInTheDocument();
    api.getPublication.mockResolvedValue(publication.done());
    fireEvent.click(button);
    expect(api.publish).toHaveBeenCalledWith('p1', PLAN_ID);
    // Aucun aperçu, aucune confirmation : la publication part tout de suite.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Bilan de la relecture' }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText('1 relu par vous')).toBeInTheDocument();
    expect(screen.getByText('7 non relus · signalés')).toBeInTheDocument();
    expect(screen.getByText('1 à compléter · signalé')).toBeInTheDocument();
    expect(onHead).toHaveBeenLastCalledWith({
      title: FIN_TITLE,
      lead: '9 articles sont prêts à être relus par vos équipes. Ils peuvent les lire, les commenter et les modifier ; vous êtes prévenu à chaque commentaire.',
    });
  });

  it('publication grisée avec le message du back (article en rédaction) ; jamais à cause du contenu', async () => {
    api.getPublication.mockResolvedValue({ ...publication.initial(), launch: { allowed: false, code: 'ONBOARDING_IN_PROGRESS', message: 'Une analyse, un plan ou une rédaction est en cours : attendez qu\'elle se termine pour créer la base.' } });
    show();
    expect(await screen.findByRole('button', { name: 'Publier pour relecture' })).toBeDisabled();
    // Le message du back prend la place de la phrase : le bandeau reste sur une ligne.
    expect(screen.getByText(/attendez qu'elle se termine/)).toBeInTheDocument();
    expect(screen.queryByText(/signalés aux relecteurs/)).not.toBeInTheDocument();
  });

  it('publication interrompue : « Reprendre la publication » relance la même publication', async () => {
    api.getPublication.mockResolvedValue(publication.failed());
    api.publish.mockResolvedValue(publication.launched());
    show();
    expect(await screen.findByText('La publication s\'est interrompue.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre la publication' }));
    await waitFor(() => expect(api.publish).toHaveBeenCalledWith('p1', PLAN_ID));
  });
});

describe('US 6.2 – Inviter les relecteurs (écran de fin)', () => {
  beforeEach(() => { api.getPublication.mockResolvedValue(publication.done()); });

  it('scénario « bilan de publication » : les trois nombres, puis « Et ensuite ? » et « Aller à ma base »', async () => {
    show();
    const bilan = await screen.findByRole('region', { name: 'Bilan de la relecture' });
    expect(bilan).toHaveTextContent('Bilan de votre relecture');
    expect(bilan).toHaveTextContent('1 relu par vous7 non relus · signalés1 à compléter · signalé');
    const next = screen.getByRole('heading', { name: 'Et ensuite ?' }).parentElement!;
    expect(within(next).getAllByRole('listitem').map(li => li.textContent)).toEqual([
      '1Vos équipes relisentElles commentent les articles, en priorité ceux qui sont signalés.',
      '2Vous corrigezVous traitez les commentaires et complétez ce qui manque.',
      '3Vous ouvrez la baseQuand la relecture est terminée, vos conseillers y ont accès.',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Aller à ma base' }));
    expect(onOpenKnowledge).toHaveBeenCalled();
    // La relecture n'est plus montrée.
    expect(screen.queryByRole('complementary', { name: 'Articles' })).not.toBeInTheDocument();
  });

  it('bilan : une pastille qui vaut 0 n\'est pas montrée (« 0 à compléter · signalé », « 0 relu par vous »)', async () => {
    const done = publication.done();
    api.getPublication.mockResolvedValue({ ...done, summary: { ...done.summary!, reviewed: 0, notReviewed: 9, toComplete: 0 } });
    show();
    const bilan = await screen.findByRole('region', { name: 'Bilan de la relecture' });
    expect(bilan).toHaveTextContent('9 non relus · signalés');
    expect(bilan).not.toHaveTextContent(/à compléter/);
    expect(bilan).not.toHaveTextContent(/relu par vous|relus par vous/);
    expect(summaryChips({ reviewed: 0, notReviewed: 0, toComplete: 0 })).toEqual([]);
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
