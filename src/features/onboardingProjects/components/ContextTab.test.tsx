import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('../api/onboardingApi', () => ({
  onboardingApi: {
    getContext: vi.fn(), updateContextSection: vi.fn(), validateContextSection: vi.fn(),
    addOffer: vi.fn(), updateOffer: vi.fn(), removeOffer: vi.fn(),
    addAudience: vi.fn(), updateAudience: vi.fn(), removeAudience: vi.fn(),
    moveDocumentType: vi.fn(), setDocumentTypeRule: vi.fn(),
    listAnalyses: vi.fn(), listDecisions: vi.fn(), launchAnalysis: vi.fn(), answersCount: vi.fn(),
  },
}));

import { onboardingApi } from '../api/onboardingApi';
import { ContextTab } from './ContextTab';
import { sheet, validatedSheet } from './contextTestUtils';
import { ActionBarHost } from '../../../shared/components/ui/ActionBar';
import { OFFERS_HELP, RANKING_HELP_BOTTOM, RANKING_HELP_TOP, RANKING_HELP_UNDATED, type ContextSheet } from '../lib/context';
import type { OnboardingProject } from '../types';

const MB = 1024 * 1024;
const project: OnboardingProject = {
  id: 'p1', name: 'Base SAV', createdAt: '', updatedAt: '', documentsCount: 3, totalBytes: 2 * MB, cadrageVersion: null,
  status: 'contexte', currentStep: 2, completedSteps: 1, publishedAt: null,
  limits: { maxFileBytes: 50 * MB, maxDocumentsPerProject: 50, maxProjectBytes: 300 * MB, maxFilesPerUpload: 10 },
};

function renderTab() {
  const onLater = vi.fn();
  const onAnalysisLaunched = vi.fn();
  const utils = render(
    <ActionBarHost><ContextTab project={project} onLater={onLater} onAnalysisLaunched={onAnalysisLaunched} /></ActionBarHost>,
  );
  return { ...utils, onLater, onAnalysisLaunched };
}
const section = (name: string) => screen.getByRole('region', { name });
const findSection = async (name: string) => screen.findByRole('region', { name });
const bar = () => screen.getByRole('region', { name: 'Action de l\'étape' });

beforeEach(() => {
  for (const fn of Object.values(onboardingApi)) vi.mocked(fn as () => unknown).mockReset();
  vi.mocked(onboardingApi.getContext).mockResolvedValue(sheet());
  vi.mocked(onboardingApi.listAnalyses).mockResolvedValue({ data: [], meta: { quota: { used: 0, max: 5 } } });
  Element.prototype.scrollIntoView = vi.fn();
});

describe('US 2.1 : fiche de cadrage pré-remplie', () => {
  it('fiche pré-remplie à l\'arrivée : quatre rubriques portent la mention KnowDesk, Changements à venir est Facultatif, sans mention', async () => {
    renderTab();
    for (const name of ['Votre entreprise', 'Vos offres', 'Vos publics']) {
      expect(within(await findSection(name)).getByText('Préparé par KnowDesk')).toBeInTheDocument();
    }
    expect(within(section('Vos documents de référence')).getByText('Ordre proposé par KnowDesk')).toBeInTheDocument();
    const changes = section('Changements à venir');
    expect(within(changes).getByText('Facultatif')).toBeInTheDocument();
    expect(within(changes).queryByText(/KnowDesk/)).toBeNull();
    // Le contenu n'est pas teinté : seule la mention porte la prune.
    expect(within(section('Votre entreprise')).getByText(/Fournisseur de services/).closest('.kd-mention')).toBeNull();
  });

  it('pastille et statut par rubrique ; la rubrique à traiter a le contour pétrole et « À valider »', async () => {
    renderTab();
    const first = await findSection('Votre entreprise');
    expect(first).toHaveClass('obp-context-section--current');
    expect(within(first).getByText('À valider')).toBeInTheDocument();
    expect(first.querySelector('.icontile--current')).not.toBeNull();
    expect(section('Vos offres')).not.toHaveClass('obp-context-section--current');
    expect(within(section('Vos offres')).getByText('À valider')).toBeInTheDocument();
    expect(section('Changements à venir').querySelector('.icontile--optional')).not.toBeNull();
  });

  it('« Voir l\'extrait » déplie sur place la phrase source, avec le document et la page', async () => {
    renderTab();
    const company = await findSection('Votre entreprise');
    fireEvent.click(within(company).getByRole('button', { name: 'Voir l\'extrait' }));
    expect(within(company).getByText('« Nous intervenons dans toute la France. »')).toBeInTheDocument();
    expect(within(company).getByText('presentation.pdf, page 2')).toBeInTheDocument();
  });

  it('modifier une rubrique pré-remplie : la mention devient « Préparé par KnowDesk · modifié par vous »', async () => {
    const s = sheet();
    vi.mocked(onboardingApi.updateContextSection).mockResolvedValue(sheet({}, {
      entreprise: { ...s.sections.entreprise, content: 'Nouveau texte.', modifiedByUser: true },
    }));
    renderTab();
    const company = await findSection('Votre entreprise');
    fireEvent.click(within(company).getByRole('button', { name: /Modifier le texte/ }));
    fireEvent.change(within(company).getByLabelText('Votre entreprise'), { target: { value: 'Nouveau texte.' } });
    fireEvent.click(within(company).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(onboardingApi.updateContextSection).toHaveBeenCalledWith('p1', 'entreprise', 'Nouveau texte.'));
    expect(await within(section('Votre entreprise')).findByText('Préparé par KnowDesk · modifié par vous')).toBeInTheDocument();
    expect(within(section('Votre entreprise')).getByText('Nouveau texte.')).toBeInTheDocument();
  });

  it('aide imposée sous « Vos offres » ; étiquettes nom · gamme · public', async () => {
    renderTab();
    const offers = await findSection('Vos offres');
    expect(within(offers).getByText(OFFERS_HELP)).toBeInTheDocument();
    expect(within(offers).getByRole('button', { name: 'Offre Essentielle · Gamme A · Particuliers' })).toBeInTheDocument();
    expect(within(offers).getByRole('button', { name: 'Offre Pro · Professionnels' })).toBeInTheDocument();
  });

  it('étiquette d\'une offre (retours du test du 29/11) : nom · gamme · publics, seulement ce qui existe, sans séparateur orphelin', async () => {
    const s = sheet();
    s.sections.offres.items = [
      { ...s.sections.offres.items[0], id: 'o1', name: 'Tarif réglementé', range: 'Électricité', audienceIds: ['a1', 'a2'] },
      { ...s.sections.offres.items[0], id: 'o2', name: 'Offre Gaz', range: 'Gaz naturel', audienceIds: [] },
      { ...s.sections.offres.items[0], id: 'o3', name: 'Offre Pro', range: '  ', audienceIds: ['a2', 'inconnu'] },
      { ...s.sections.offres.items[0], id: 'o4', name: 'Offre seule', range: null, audienceIds: [] },
    ];
    vi.mocked(onboardingApi.getContext).mockResolvedValue(s);
    renderTab();
    const offers = await findSection('Vos offres');
    const tags = within(offers).getAllByRole('listitem').map(li => li.textContent?.trim()).filter(t => t !== 'Ajouter');
    expect(tags).toEqual([
      'Tarif réglementé · Électricité · Particuliers, Professionnels',
      'Offre Gaz · Gaz naturel',
      'Offre Pro · Professionnels',
      'Offre seule',
    ]);
  });

  it('ajouter une offre : elle s\'affiche en pétrole clair avec « Ajouté par vous »', async () => {
    const s = sheet();
    vi.mocked(onboardingApi.addOffer).mockResolvedValue(sheet({}, {
      offres: {
        ...s.sections.offres, modifiedByUser: true,
        items: [...s.sections.offres.items, { id: 'o3', name: 'Offre Plus', range: null, audienceIds: [], origin: 'utilisateur', modifiedByUser: false, sources: [] }],
      },
    }));
    renderTab();
    const offers = await findSection('Vos offres');
    fireEvent.click(within(offers).getByRole('button', { name: 'Ajouter' }));
    fireEvent.change(within(offers).getByLabelText('Nom de l\'offre'), { target: { value: 'Offre Plus' } });
    fireEvent.click(within(offers).getByRole('button', { name: 'Ajouter l\'offre' }));
    await waitFor(() => expect(onboardingApi.addOffer).toHaveBeenCalledWith('p1', { name: 'Offre Plus', range: null, audienceIds: [] }));
    const added = await within(section('Vos offres')).findByRole('button', { name: 'Offre Plus · Ajouté par vous' });
    expect(added.closest('li')).toHaveClass('obp-context-tag--by-you');
    expect(within(added).getByText('Ajouté par vous')).toHaveClass('badge--primary');
    expect(within(section('Vos offres')).getByText('Préparé par KnowDesk · modifié par vous')).toBeInTheDocument();
    expect(within(section('Vos offres')).getByText('2 offres repérées dans vos documents, 1 ajoutée par vous')).toBeInTheDocument();
  });

  it('retirer une offre : l\'appel part avec son identifiant', async () => {
    vi.mocked(onboardingApi.removeOffer).mockResolvedValue(sheet());
    renderTab();
    const offers = await findSection('Vos offres');
    fireEvent.click(within(offers).getByRole('button', { name: 'Offre Pro · Professionnels' }));
    fireEvent.click(within(offers).getByRole('button', { name: 'Retirer l\'offre Offre Pro' }));
    await waitFor(() => expect(onboardingApi.removeOffer).toHaveBeenCalledWith('p1', 'o2'));
  });

  it('ajouter un public : il s\'affiche avec « Ajouté par vous »', async () => {
    const s = sheet();
    vi.mocked(onboardingApi.addAudience).mockResolvedValue(sheet({}, {
      publics: { ...s.sections.publics, modifiedByUser: true, items: [...s.sections.publics.items, { id: 'a3', name: 'Revendeurs', origin: 'utilisateur', modifiedByUser: false, sources: [] }] },
    }));
    renderTab();
    const audiences = await findSection('Vos publics');
    fireEvent.click(within(audiences).getByRole('button', { name: 'Ajouter' }));
    fireEvent.change(within(audiences).getByLabelText('Nom du public'), { target: { value: 'Revendeurs' } });
    fireEvent.click(within(audiences).getByRole('button', { name: 'Ajouter le public' }));
    await waitFor(() => expect(onboardingApi.addAudience).toHaveBeenCalledWith('p1', 'Revendeurs'));
    expect(await within(section('Vos publics')).findByRole('button', { name: 'Revendeurs · Ajouté par vous' })).toBeInTheDocument();
  });

  it('valider une rubrique : version compacte, badge « Validé », pastille verte, la progression avance d\'un segment', async () => {
    const s = sheet();
    vi.mocked(onboardingApi.validateContextSection).mockResolvedValue(sheet({}, { offres: { ...s.sections.offres, status: 'valide' } }));
    renderTab();
    const offers = await findSection('Vos offres');
    expect(screen.getByText('0 rubrique sur 5 validée')).toBeInTheDocument();
    expect(document.querySelectorAll('.obp-context-progress__segment--done')).toHaveLength(0);
    fireEvent.click(within(offers).getByRole('button', { name: 'Valider cette rubrique' }));
    await waitFor(() => expect(onboardingApi.validateContextSection).toHaveBeenCalledWith('p1', 'offres'));
    const done = section('Vos offres');
    expect(await within(done).findByText('Validé')).toBeInTheDocument();
    expect(done).toHaveClass('obp-context-section--compact');
    expect(done.querySelector('.icontile--done')).not.toBeNull();
    expect(within(done).getByRole('button', { name: 'Modifier : Vos offres' })).toBeInTheDocument();
    expect(within(done).queryByRole('button', { name: 'Ajouter' })).toBeNull();
    expect(screen.getByText('1 rubrique sur 5 validée')).toBeInTheDocument();
    expect(document.querySelectorAll('.obp-context-progress__segment--done')).toHaveLength(1);
    // « Modifier » rouvre la rubrique, qui reste validée.
    fireEvent.click(within(done).getByRole('button', { name: 'Modifier : Vos offres' }));
    expect(within(section('Vos offres')).getByRole('button', { name: 'Ajouter' })).toBeInTheDocument();
    expect(within(section('Vos offres')).getByText('Validé')).toBeInTheDocument();
  });

  it('lancer l\'analyse avec une rubrique obligatoire non validée : rien ne part, l\'écran amène à la rubrique', async () => {
    const s = sheet();
    vi.mocked(onboardingApi.getContext).mockResolvedValue(sheet({}, { entreprise: { ...s.sections.entreprise, status: 'valide' } }));
    renderTab();
    await findSection('Vos offres');
    const launch = within(bar()).getByRole('button', { name: /Valider et lancer l'analyse/ });
    await waitFor(() => expect(launch).toBeEnabled());
    fireEvent.click(launch);
    const target = section('Vos offres');
    await waitFor(() => expect(document.activeElement).toBe(target));
    expect(target.scrollIntoView).toHaveBeenCalled();
    expect(onboardingApi.launchAnalysis).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lancer l\'analyse : toutes les rubriques obligatoires validées, l\'analyse démarre', async () => {
    vi.mocked(onboardingApi.getContext).mockResolvedValue(validatedSheet());
    vi.mocked(onboardingApi.launchAnalysis).mockResolvedValue({} as never);
    const { onAnalysisLaunched } = renderTab();
    expect(await screen.findByText('4 rubriques sur 5 validées')).toBeInTheDocument();
    const launch = within(bar()).getByRole('button', { name: /Valider et lancer l'analyse/ });
    await waitFor(() => expect(launch).toBeEnabled());
    fireEvent.click(launch);
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Lancer l\'analyse' }));
    await waitFor(() => expect(onboardingApi.launchAnalysis).toHaveBeenCalledWith('p1', { resetAnswers: false }));
    await waitFor(() => expect(onAnalysisLaunched).toHaveBeenCalled());
  });

  it('finir plus tard : la fiche enregistrée par le back est retrouvée telle quelle au retour', async () => {
    const s = sheet();
    const partial = sheet({}, { entreprise: { ...s.sections.entreprise, status: 'valide', content: 'Texte gardé.', modifiedByUser: true } });
    vi.mocked(onboardingApi.getContext).mockResolvedValue(partial);
    const first = renderTab();
    await findSection('Votre entreprise');
    fireEvent.click(within(bar()).getByRole('button', { name: 'Finir plus tard' }));
    expect(first.onLater).toHaveBeenCalled();
    first.unmount();
    renderTab();
    const company = await findSection('Votre entreprise');
    expect(within(company).getByText('Texte gardé.')).toBeInTheDocument();
    expect(within(company).getByText('Validé')).toBeInTheDocument();
    expect(within(company).getByText('Préparé par KnowDesk · modifié par vous')).toBeInTheDocument();
    expect(screen.getByText('1 rubrique sur 5 validée')).toBeInTheDocument();
  });

  it('pré-remplissage en cours : une attente, la fiche relue toutes les 3 s, puis affichée', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.mocked(onboardingApi.getContext).mockResolvedValueOnce(sheet({ prefill: { status: 'en_cours' } })).mockResolvedValue(sheet());
      renderTab();
      expect(await screen.findByText('KnowDesk prépare votre fiche à partir de vos documents')).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Votre entreprise' })).toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
      expect(await findSection('Votre entreprise')).toBeInTheDocument();
      expect(onboardingApi.getContext).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('pré-remplissage en échec : la fiche vide, sans mention, à compléter soi-même', async () => {
    const s = sheet();
    const empty: ContextSheet = sheet({ prefill: { status: 'echec' } }, {
      entreprise: { ...s.sections.entreprise, origin: null, content: '', sources: [] },
      offres: { ...s.sections.offres, origin: null, items: [] },
      publics: { ...s.sections.publics, origin: null, items: [] },
    });
    vi.mocked(onboardingApi.getContext).mockResolvedValue(empty);
    renderTab();
    expect(await screen.findByText(/Nous n'avons pas pu préparer la fiche/)).toBeInTheDocument();
    expect(within(section('Votre entreprise')).queryByText(/KnowDesk/)).toBeNull();
    expect(within(section('Vos offres')).getByText('Aucune offre pour l\'instant')).toBeInTheDocument();
  });
});

describe('US 2.2 : classer les types de document par priorité', () => {
  it('liste numérotée des types avec leur nombre de documents, règle par type et les trois aides', async () => {
    renderTab();
    const docs = await findSection('Vos documents de référence');
    const rows = within(docs).getAllByRole('listitem');
    expect(rows.map(r => r.querySelector('.obp-context-ranking__label')?.textContent))
      .toEqual(['Conditions générales et contrats', 'Tarifs', 'Supports de formation']);
    expect(within(rows[0]).getByText('1')).toBeInTheDocument();
    expect(within(rows[0]).getByText('2 documents')).toBeInTheDocument();
    expect(within(rows[2]).getByText('Aucun document')).toBeInTheDocument();
    expect(docs).toHaveTextContent(RANKING_HELP_TOP);
    expect(docs).toHaveTextContent(RANKING_HELP_BOTTOM);
    expect(within(docs).getByText(RANKING_HELP_UNDATED)).toBeInTheDocument();
    // KD-1 lot 2 : l'exception des e-mails internes, à la fin de l'aide, mot pour mot.
    expect(docs.querySelector('.obp-context-help')?.textContent?.endsWith(
      `${RANKING_HELP_BOTTOM} Exception pour les e-mails internes : un e-mail qui annonce clairement un changement l'emporte sur les types placés après lui, et sur ceux placés avant lui s'il est plus récent. Un e-mail qui n'annonce pas clairement un changement ne remplace rien sans vous le demander.`,
    )).toBe(true);
    const rule = within(docs).getByLabelText('Entre deux documents « Tarifs »') as HTMLSelectElement;
    expect([...rule.options].map(o => o.text)).toEqual(['Le plus récent fait foi', 'Me demander à chaque fois']);
    expect(within(docs).queryByText(/ne fait jamais foi/)).toBeNull();
  });

  it('↑ du premier et ↓ du dernier sont désactivés', async () => {
    renderTab();
    const docs = await findSection('Vos documents de référence');
    expect(within(docs).getByRole('button', { name: 'Monter « Conditions générales et contrats »' })).toBeDisabled();
    expect(within(docs).getByRole('button', { name: 'Descendre « Supports de formation »' })).toBeDisabled();
    expect(within(docs).getByRole('button', { name: 'Monter « Tarifs »' })).toBeEnabled();
  });

  it('réordonner : ↑ échange avec le type du dessus, les numéros suivent ; la mention dit « modifié par vous »', async () => {
    const s = sheet();
    const [a, b, c] = s.sections.documents.types;
    vi.mocked(onboardingApi.moveDocumentType).mockResolvedValue(sheet({}, {
      documents: { ...s.sections.documents, modifiedByUser: true, types: [{ ...b, rank: 1 }, { ...a, rank: 2 }, c] },
    }));
    renderTab();
    const docs = await findSection('Vos documents de référence');
    fireEvent.click(within(docs).getByRole('button', { name: 'Monter « Tarifs »' }));
    await waitFor(() => expect(onboardingApi.moveDocumentType).toHaveBeenCalledWith('p1', 'tarifs', 'up'));
    await waitFor(() => {
      const rows = within(section('Vos documents de référence')).getAllByRole('listitem');
      expect(rows.map(r => `${r.querySelector('.obp-context-ranking__n')?.textContent} ${r.querySelector('.obp-context-ranking__label')?.textContent}`))
        .toEqual(['1 Tarifs', '2 Conditions générales et contrats', '3 Supports de formation']);
    });
    const after = section('Vos documents de référence');
    expect(within(after).getByRole('button', { name: 'Monter « Tarifs »' })).toBeDisabled();
    expect(within(after).getByText('Ordre proposé par KnowDesk · modifié par vous')).toBeInTheDocument();
  });

  it('changer la règle d\'un type, puis « Valider cet ordre »', async () => {
    vi.mocked(onboardingApi.setDocumentTypeRule).mockResolvedValue(sheet());
    vi.mocked(onboardingApi.validateContextSection).mockResolvedValue(sheet());
    renderTab();
    const docs = await findSection('Vos documents de référence');
    fireEvent.change(within(docs).getByLabelText('Entre deux documents « Tarifs »'), { target: { value: 'demander' } });
    await waitFor(() => expect(onboardingApi.setDocumentTypeRule).toHaveBeenCalledWith('p1', 'tarifs', 'demander'));
    fireEvent.click(within(docs).getByRole('button', { name: 'Valider cet ordre' }));
    await waitFor(() => expect(onboardingApi.validateContextSection).toHaveBeenCalledWith('p1', 'documents'));
  });
});

// ── US 3.4 : revenir à l'étape 2 après avoir répondu ─────────────────────
describe('US 3.4 : modifier ses règles en cours de route (étape 2)', () => {
  const answeredProject: OnboardingProject = { ...project, status: 'questions', currentStep: 3, completedSteps: 2 };
  const renderAfter = (props: Partial<React.ComponentProps<typeof ContextTab>> = {}) => {
    const onBackToQuestions = vi.fn();
    const onRulesConfirmed = vi.fn();
    render(
      <ActionBarHost>
        <ContextTab project={answeredProject} onLater={() => {}} onAnalysisLaunched={() => {}}
          onBackToQuestions={onBackToQuestions} onRulesConfirmed={onRulesConfirmed} {...props} />
      </ActionBarHost>,
    );
    return { onBackToQuestions, onRulesConfirmed };
  };

  it('avec des réponses : la confirmation s\'affiche ; « Annuler » ramène à l\'étape 3', async () => {
    vi.mocked(onboardingApi.answersCount).mockResolvedValue({ analysisId: 'a1', answers: 3 });
    const { onBackToQuestions } = renderAfter();
    const dialog = await screen.findByRole('dialog', { name: 'Modifier vos règles ?' });
    expect(within(dialog).getByText('Vous avez déjà répondu à 3 questions. Si vous modifiez votre contexte métier, l\'analyse sera relancée et ces réponses seront effacées.')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(onBackToQuestions).toHaveBeenCalledTimes(1);
  });

  it('« Modifier quand même » : l\'étape 2 reste ouverte, sans redemander', async () => {
    vi.mocked(onboardingApi.answersCount).mockResolvedValue({ analysisId: 'a1', answers: 1 });
    const { onRulesConfirmed } = renderAfter();
    const dialog = await screen.findByRole('dialog', { name: 'Modifier vos règles ?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Modifier quand même' }));
    expect(onRulesConfirmed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('étape 3 pas commencée, ou déjà confirmée : aucune fenêtre', async () => {
    vi.mocked(onboardingApi.answersCount).mockResolvedValue({ analysisId: 'a1', answers: 0 });
    renderAfter();
    await screen.findByRole('region', { name: 'Votre entreprise' });
    expect(screen.queryByRole('dialog')).toBeNull();
    vi.mocked(onboardingApi.answersCount).mockClear();
    renderAfter({ rulesConfirmed: true });
    expect(onboardingApi.answersCount).not.toHaveBeenCalled();
  });
});

