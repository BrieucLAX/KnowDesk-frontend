import { createContext, useContext, useEffect } from 'react';
import { Building, Database, FileText, List, PenLine, RefreshCw, Scale, Send, type LucideIcon } from 'lucide-react';
import type { StepState } from '../../../shared/components/ui/Stepper';
import type { Journey, OnboardingProject, ProjectStatus } from '../types';

/**
 * Les cinq étapes du parcours (US.md, règle transverse 1 ; lot 1 « Socle »). L'analyse n'est pas
 * une étape : elle se lance à l'étape 2 et l'étape 3 attend pendant qu'elle tourne.
 * Correspondance avec les anciens onglets : Documents → 1 ; Fiche de cadrage → 2 ; « À clarifier »
 * → 3 ; « Nouvelle base » partagé entre 4 (le plan, ou la préparation de la correction) et 5 (la
 * rédaction, la relecture et la création de la base).
 */
export type ProjectStep = 'documents' | 'cadrage' | 'audit' | 'plan' | 'relecture' | 'base' | 'publication' | 'mises_a_jour';

interface StepDef {
  id:    ProjectStep;
  /** Nom court, dans le stepper. */
  label: string;
  icon:  LucideIcon;
  /** Titre de l'écran (maquettes du parcours cible). */
  title: string;
  /** La phrase d'introduction du bandeau. */
  lead:  string;
  /** La fin de « Continuer vers … », depuis l'étape précédente. */
  towards: string;
}

/*
 * Titres des maquettes à l'identique. Les phrases reprennent celles des maquettes (Documents :
 * mot pour mot depuis le lot 2a) sans ce qui n'existe pas encore (brouillon pré-rempli, ajout d'articles,
 * publication à tout moment : lots 2 à 5), ni les nombres qui viendront avec ces lots.
 */
export const STEPS: readonly StepDef[] = [
  { id: 'documents', label: 'Documents', icon: FileText, title: 'Importez vos documents',
    lead: 'Apportez tout ce qui sert à répondre aux clients. Nous proposons pour chaque document un type, un usage et '
      + 'une date : vérifiez-les, ils serviront à décider quel document fait foi et ce qui peut être montré aux clients.',
    towards: 'les documents' },
  { id: 'cadrage', label: 'Contexte métier', icon: Building, title: 'Votre contexte métier',
    lead: 'Vérifiez votre fiche de cadrage et complétez ce qui manque, puis lancez l\'analyse de vos documents.',
    towards: 'le contexte métier' },
  // L'URL reste `audit`. « Questions » (US 3.1, lot étape A) : le mot « trancher » n'est plus employé.
  { id: 'audit', label: 'Questions', icon: Scale, title: 'Questions',
    lead: 'Répondez aux questions que l\'analyse a relevées dans vos documents.', towards: 'les questions' },
  { id: 'plan', label: 'Plan', icon: List, title: 'Le plan de votre base',
    lead: 'Renommez, déplacez, fusionnez ou ajoutez des articles jusqu\'à ce que le plan vous convienne, puis validez-le : '
      + 'nous rédigeons ensuite les articles.',
    towards: 'le plan' },
  { id: 'relecture', label: 'Vérification et publication', icon: PenLine, title: 'Vérifiez vos articles',
    lead: 'Vérifiez les phrases surlignées et complétez les articles vides. Vous pouvez continuer à tout moment : '
      + 'vous choisirez ensuite de faire relire vos articles ou de les publier.',
    towards: 'la vérification' },
];

/**
 * KD-20, parcours 1 « Intégrer ma base existante » (US 1, KD-21) : Base existante → Plan →
 * Relecture → Publication. Aucune rédaction : la base est reprise telle quelle.
 */
export const BASE_STEPS: readonly StepDef[] = [
  { id: 'base', label: 'Base existante', icon: Database, title: 'Votre base existante',
    lead: 'Déposez l\'export de votre base actuelle : un fichier Markdown, ou l\'archive .zip d\'un export Notion. '
      + 'Elle est reprise telle quelle, découpée en articles et en FAQ.',
    towards: 'la base existante' },
  { id: 'plan', label: 'Plan', icon: List, title: 'Le plan de votre base',
    lead: 'Le plan reprend la structure de votre base. Renommez, déplacez, fusionnez ou séparez des articles si besoin, '
      + 'puis validez-le : vous vérifierez ensuite vos articles, repris tels quels.',
    towards: 'le plan' },
  { id: 'relecture', label: 'Vérification', icon: PenLine, title: 'Vérifiez vos articles',
    lead: 'Vos articles sont repris mot pour mot. Vérifiez-les, ajustez leur public et leur usage, rédigez ceux que vous avez ajoutés.',
    towards: 'la vérification' },
  { id: 'publication', label: 'Publication', icon: Send, title: 'Votre base est prête',
    lead: 'Faites relire votre base par votre équipe, ou publiez-la tout de suite.',
    towards: 'la publication' },
];

/**
 * KD-20, lot 3a, parcours 3 « Intégrer ma base et la mettre à jour avec mes documents » (KD-28,
 * KD-29) : Base existante → Documents → Contexte métier → Questions → Mises à jour → Publication.
 * Les deux dernières étapes arrivent au lot 3b (« Bientôt disponible »).
 */
export const BASE_DOCUMENTS_STEPS: readonly StepDef[] = [
  { id: 'base', label: 'Base existante', icon: Database, title: 'Votre base existante',
    lead: 'Déposez l\'export de votre base actuelle, ou importez-la depuis Zendesk. Elle est reprise telle quelle : '
      + 'vos autres documents viendront ensuite la mettre à jour.',
    towards: 'la base existante' },
  { id: 'documents', label: 'Documents', icon: FileText, title: 'Ajoutez vos documents',
    lead: 'Apportez les documents qui peuvent mettre votre base à jour. Nous proposons pour chaque document un type, '
      + 'un usage et une date : vérifiez-les, ils serviront à décider quel document fait foi.',
    towards: 'les documents' },
  { id: 'cadrage', label: 'Contexte métier', icon: Building, title: 'Votre contexte métier',
    lead: 'Vérifiez votre fiche de cadrage et l\'ordre de priorité de vos documents, puis lancez l\'analyse.',
    towards: 'le contexte métier' },
  { id: 'audit', label: 'Questions', icon: Scale, title: 'Questions',
    lead: 'Répondez aux questions que l\'analyse a relevées entre votre base et vos documents.', towards: 'les questions' },
  { id: 'mises_a_jour', label: 'Mises à jour', icon: RefreshCw, title: 'Les mises à jour de votre base',
    lead: 'Article par article, ce que vos documents et vos réponses changent dans votre base : acceptez, refusez ou modifiez chaque mise à jour.',
    towards: 'les mises à jour' },
  { id: 'publication', label: 'Publication', icon: Send, title: 'Votre base est prête',
    lead: 'Faites relire votre base mise à jour par votre équipe, ou publiez-la tout de suite.', towards: 'la publication' },
];

/** Le parcours d'un projet : sans parcours (back d'avant KD-20), le parcours 2, celui de tous les projets d'avant. */
export const journeyOf = (project: Pick<OnboardingProject, 'journey'>): Journey | null =>
  project.journey === undefined ? 'documents' : project.journey;

/** Les étapes du parcours ; parcours 2 : les cinq étapes, inchangées. */
export const stepsOf = (journey: Journey | null): readonly StepDef[] =>
  journey === 'base' ? BASE_STEPS : journey === 'base_documents' ? BASE_DOCUMENTS_STEPS : STEPS;

/** Les étapes à venir d'un parcours (aucune depuis le lot 3b du parcours 3). */
export const COMING_STEPS: ReadonlySet<ProjectStep> = new Set();

export const stepOf = (id: ProjectStep, journey: Journey | null = 'documents'): StepDef =>
  stepsOf(journey).find(s => s.id === id) ?? stepsOf(journey)[0];
export const nextStep = (id: ProjectStep, journey: Journey | null = 'documents'): StepDef | null => {
  const steps = stepsOf(journey);
  const i = steps.findIndex(s => s.id === id);
  return i < 0 ? null : steps[i + 1] ?? null;
};

/** Étape en cours lue dans le statut du projet ; sans statut (back d'avant la migration 65), l'étape 1. */
export function currentStepOf(project: Pick<OnboardingProject, 'currentStep' | 'journey'>): ProjectStep {
  const steps = stepsOf(journeyOf(project));
  return steps[(project.currentStep ?? 1) - 1]?.id ?? steps[0].id;
}

/**
 * Statut de chaque étape, lu dans le statut du projet renvoyé par le back (`completedSteps`,
 * `currentStep`), jamais déduit par le front : terminée, en cours, à venir.
 */
export function stepStates(project: Pick<OnboardingProject, 'currentStep' | 'completedSteps' | 'journey'>): Partial<Record<ProjectStep, StepState>> {
  const current = project.currentStep ?? 1;
  const completed = project.completedSteps ?? 0;
  return Object.fromEntries(stepsOf(journeyOf(project)).map((s, i) => {
    const n = i + 1;
    return [s.id, n <= completed ? 'done' : n === current ? 'current' : 'upcoming'];
  })) as Partial<Record<ProjectStep, StepState>>;
}

/** Les statuts où un travail tourne (analyse, rédaction) : la page relit le projet en attendant. */
export const RUNNING_STATUSES: ReadonlySet<ProjectStatus> = new Set(['analyse_en_cours', 'redaction_en_cours']);

/** La page relit le projet (et son statut) ; hors de la page, rien. */
export const ProjectRefreshContext = createContext<(() => void) | null>(null);

/**
 * Un écran a vu changer ce qui fait avancer le statut du projet (analyse réussie, réponses,
 * préparation terminée, base créée) : la page relit le projet pour mettre le stepper à jour.
 * `undefined` : rien à dire encore.
 */
export function useStatusSignal(value: string | boolean | null | undefined): void {
  const refresh = useContext(ProjectRefreshContext);
  useEffect(() => {
    if (refresh && value !== undefined) refresh();
  }, [refresh, value]);
}
