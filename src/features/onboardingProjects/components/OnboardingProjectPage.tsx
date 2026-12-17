import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ParcoursHeader } from '../../../shared/components/layout/ParcoursHeader';
import { Button }     from '../../../shared/components/ui/Button';
import { Stepper }    from '../../../shared/components/ui/Stepper';
import { ActionBarContent, ActionBarHost } from '../../../shared/components/ui/ActionBar';
import { EmptyState } from '../../../shared/components/ui/EmptyState';
import { Skeleton }   from '../../../shared/components/ui/Skeleton';
import { useToast }   from '../../../shared/lib/useToast';
import { usePolling } from '../../../shared/lib/usePolling';
import { onboardingApi } from '../api/onboardingApi';
import { ProjectNameModal } from './ProjectNameModal';
import { DocumentsTab } from './DocumentsTab';
import { ContextTab }   from './ContextTab';
import { contextLead } from '../lib/context';
import { AnalysisWaiting } from './AnalysisWaiting';
import { AuditTab }     from './audit/AuditTab';
import { BaseTab }      from './base/BaseTab';
import { CleanBaseView } from './base/CleanBaseView';
import { KnowledgeBaseCreationView } from './knowledgeBase/KnowledgeBaseCreationView';
import type { OnboardingProject } from '../types';
import '../onboardingProjects.css';
import { useAuthStore, selectOrganization, selectUserRole } from '../../../store/authStore';
import { BASE_DOCUMENTS_MODULE, hasModule, JOURNEY_3_BEHIND_MODULE } from '../../../shared/lib/modules';
import { CurrentUserContext } from './base/AuthorName';
import { ArrowRight, Pencil, Shuffle } from 'lucide-react';
import { JourneyChoice, JOURNEY_LEAD, JOURNEY_TITLE } from './journey/JourneyChoice';
import { BaseImportStep } from './journey/BaseImportStep';
import { ImportedBaseView } from './journey/ImportedBaseView';
import { UpdatesStep } from './updates/UpdatesStep';
import { UpdatesPublication } from './updates/UpdatesPublication';
import { ANALYSIS_POLL_MS } from '../lib/analysisStatus';
import { ChoiceContext, choiceMemory } from '../lib/ending';
import {
  COMING_STEPS, currentStepOf, journeyOf, nextStep, ProjectRefreshContext, RUNNING_STATUSES, stepOf, stepsOf, stepStates, type ProjectStep,
} from '../lib/steps';

export type ProjectTab = ProjectStep;

interface OnboardingProjectPageProps {
  projectId:   string;
  /** L'étape affichée ; null : l'étape en cours du projet (statut renvoyé par le back). */
  tab:         ProjectTab | null;
  /** Une version validée à afficher (version propre), à la place des étapes. */
  validationId?: string | null;
  /** Avec `validationId` : l'écran « Créer la base de connaissance » de cette version. */
  knowledgeBase?: boolean;
  onTabChange: (tab: ProjectTab) => void;
  onOpenValidation?: (validationId: string) => void;
  onOpenKnowledgeBase?: (validationId: string) => void;
  onOpenKnowledge?: () => void;
  onBack:      () => void;
}

/**
 * Un projet d'onboarding, en cinq étapes (parcours cible, lot 1 « Socle » ; US.md, règles
 * transverses 1 et 2) : en-tête « ORGANISATION · BASE DE CONNAISSANCE », titre et phrase de
 * l'étape, retour « Mes projets » ; stepper dont le statut de chaque étape est lu dans le statut
 * du projet renvoyé par le back ; une seule action principale par écran, dans la barre d'action,
 * qui mène à l'étape suivante. Le même parcours vaut quel que soit le mode de l'audit.
 */
/**
 * « Changer de parcours » (KD-21) : dans le parcours 1 tant que la base n'est pas publiée ; dans le
 * parcours 2 seulement à l'étape Documents, pour qu'un projet en cours ou publié ne soit jamais
 * effacé d'un clic. Jamais avec un back d'avant KD-20 (pas de `journey`).
 */
export function canChangeJourney(project: OnboardingProject): boolean {
  if (project.journey === undefined) return false;
  if (project.journey === 'base') return project.status !== 'publie';
  // Parcours 2 et 3 : seulement avant le contexte métier (le parcours 3 y reste tant qu'aucun
  // document ne s'ajoute à la base).
  return (project.status ?? 'documents') === 'documents';
}

export function OnboardingProjectPage({
  projectId, tab: requested, validationId = null, knowledgeBase = false, onTabChange, onOpenValidation, onOpenKnowledgeBase, onOpenKnowledge, onBack,
}: OnboardingProjectPageProps) {
  const toast = useToast();
  const [project,  setProject]  = useState<OnboardingProject | null>(null);
  const [missing,  setMissing]  = useState(false);
  const [renaming, setRenaming] = useState(false);
  /** La carte à ouvrir dans « Questions », demandée depuis le plan ou la relecture ; oubliée hors de l'étape. */
  const [clarifyCard, setClarifyCard] = useState<string | undefined>(undefined);
  /** Lot 3 : l'en-tête de l'étape « Questions » (« Vos règles ont réglé N questions… »). */
  const [questionsLead, setQuestionsLead] = useState<string | null>(null);
  /** Lot 4 : l'en-tête de l'étape « Plan » (« N articles répartis en N catégories… »). */
  const [planLead, setPlanLead] = useState<string | null>(null);
  /** Lot 5b : l'en-tête de l'écran de fin (base publiée pour relecture), remonté par la relecture. */
  const [finHead, setFinHead] = useState<{ title: string; lead: string } | null>(null);
  /** Lot 3 (US 3.4) : « Modifier quand même » déjà confirmé ; l'étape 2 ne le redemande pas. */
  const [rulesConfirmed, setRulesConfirmed] = useState(false);
  /** KD-20 (US 1) : « Changer de parcours » rouvre le choix ; un projet sans parcours l'affiche d'office. */
  const [choosing, setChoosing] = useState(false);
  const [choiceOpen, setChoiceOpen] = useState(() => choiceMemory.read(projectId));
  const currentUserId = useAuthStore(s => s.session?.user.id ?? null);
  const isAdmin = useAuthStore(selectUserRole) === 'admin';
  const organization = useAuthStore(selectOrganization);
  const knowledgeEnabled = hasModule(organization, 'knowledge');
  const journey3Offered = !JOURNEY_3_BEHIND_MODULE || hasModule(organization, BASE_DOCUMENTS_MODULE);
  useEffect(() => { if (requested !== 'audit') setClarifyCard(undefined); }, [requested]);

  // La fiche s'enregistre au fil de l'eau (lot 2b) : rien à confirmer avant de quitter une étape.
  const leave = (action: () => void) => action();

  /** Relit le projet (compteurs, plafonds, fiche, statut du parcours) après un changement. */
  const reload = useCallback(async () => {
    try {
      setProject(await onboardingApi.getProject(projectId));
    } catch (err) {
      setMissing(true);
      toast.error(err instanceof Error ? err.message : 'Impossible de charger le projet. Rechargez la page.');
    }
  }, [projectId, toast]);

  useEffect(() => {
    setProject(null);
    setMissing(false);
    setChoiceOpen(choiceMemory.read(projectId));
    void reload();
  }, [reload, projectId]);

  // Changer d'étape relit le statut ; une analyse ou une rédaction en cours aussi, en attendant.
  const [shownOnce, setShownOnce] = useState<ProjectTab | null>(null);
  useEffect(() => {
    if (requested !== null && shownOnce !== null && requested !== shownOnce) void reload();
    if (requested !== null) setShownOnce(requested);
  }, [requested, shownOnce, reload]);
  const running = project?.status != null && RUNNING_STATUSES.has(project.status);
  usePolling(reload, ANALYSIS_POLL_MS, running);

  const rename = useCallback(async (name: string) => {
    const updated = await onboardingApi.renameProject(projectId, name);
    setProject(p => p ? { ...p, name: updated.name, updatedAt: updated.updatedAt } : p);
    setRenaming(false);
  }, [projectId]);

  const back = { label: 'Mes projets', onClick: () => leave(onBack) };
  const eyebrow = `${organization?.name ?? project?.name ?? ''} · Base de connaissance`;
  // Sans étape demandée (ou une étape d'un autre parcours), l'étape en cours du projet ; l'URL suit.
  const journey = project ? journeyOf(project) : 'documents';
  const steps = stepsOf(journey);
  const opening: ProjectTab = !project ? 'documents'
    : choiceOpen && project.status === 'relecture' ? (steps.some(s => s.id === 'publication') ? 'publication' : 'relecture') : currentStepOf(project);
  const tab: ProjectTab = requested !== null && (!project || steps.some(s => s.id === requested)) ? requested : opening;
  useEffect(() => {
    if (!project || journeyOf(project) === null) return;
    if (requested === null || !stepsOf(journeyOf(project)).some(s => s.id === requested)) onTabChange(opening);
  }, [requested, project, opening, onTabChange]);
  const step = stepOf(tab, journey);

  // KD-79 : l'écran de choix est l'étape « Publication » (parcours 1 et 3), ou s'ouvre sur l'étape
  // « Relecture et publication » (parcours 2). Le quitter sans choisir : on le retrouve en revenant.
  const choosable = project?.status === 'relecture';
  const ownStep = steps.some(s => s.id === 'publication');
  const atChoice = choosable && (ownStep ? tab === 'publication' : tab === 'relecture' && choiceOpen);
  useEffect(() => {
    if (!project || (requested !== null && requested !== tab)) return;
    choiceMemory.write(project.id, atChoice);
    if (!atChoice) setChoiceOpen(false);
  }, [project, requested, tab, atChoice]);
  const choice = useMemo(() => ({
    open: atChoice,
    setOpen: (open: boolean) => { if (ownStep) onTabChange(open ? 'publication' : 'relecture'); else setChoiceOpen(open); },
  }), [atChoice, ownStep, onTabChange]);

  if (missing) {
    return <div className="obp-page"><ParcoursHeader back={back} title="Projet introuvable" /></div>;
  }

  if (!project) {
    return (
      <div className="obp-page" aria-busy="true">
        <ParcoursHeader back={back} title={requested ? step.title : ''} lead={requested ? step.lead : undefined} />
        <Skeleton className="obp-skeleton-block" />
      </div>
    );
  }

  // « Créer la base de connaissance » depuis une version propre (mode correction), à l'étape 5.
  if (validationId && knowledgeBase) {
    return (
      <div className="obp-page">
        <ParcoursHeader
          back={{ label: 'Revenir à la version propre', onClick: () => onOpenValidation?.(validationId) }}
          eyebrow={eyebrow}
          title="Créer la base de connaissance"
          lead="Les fiches de la version validée deviennent des articles de votre base de connaissance."
        />
        <ProjectRefreshContext.Provider value={reload}>
        <KnowledgeBaseCreationView
          projectId={projectId}
          validationId={validationId}
          isAdmin={isAdmin}
          knowledgeEnabled={knowledgeEnabled}
          onBack={() => onOpenValidation?.(validationId)}
          onOpenKnowledge={() => onOpenKnowledge?.()}
          hideBack
        />
        </ProjectRefreshContext.Provider>
      </div>
    );
  }

  // La version propre (mode correction) : un écran à part, une seule ligne en tête.
  if (validationId) {
    return (
      <div className="obp-page">
        <ParcoursHeader
          className="obp-clean-noprint"
          back={{ label: 'Revenir à la relecture', onClick: () => onTabChange('relecture') }}
          eyebrow={eyebrow}
          title="Version propre"
          lead="La nouvelle base validée, telle qu'elle sera reprise : à lire, imprimer ou exporter en PDF."
        />
        <CleanBaseView projectId={projectId} validationId={validationId} onBack={() => onTabChange('relecture')}
          onCreateKnowledgeBase={onOpenKnowledgeBase} hideBack />
      </div>
    );
  }

  // KD-20 (US 1) : le choix du parcours, premier écran d'un nouveau projet.
  if (journey === null || choosing) {
    return (
      <div className="obp-page">
        <ParcoursHeader back={back} eyebrow={eyebrow} title={JOURNEY_TITLE} lead={JOURNEY_LEAD} />
        <ActionBarHost fallback={null}>
          <JourneyChoice
            projectId={projectId} current={journey}
            onCancel={journey === null ? undefined : () => setChoosing(false)}
            onChosen={async (chosen, changed) => {
              setChoosing(false);
              if (changed) await reload();
              onTabChange(changed ? stepsOf(chosen)[0].id : currentStepOf(project));
            }}
          />
        </ActionBarHost>
      </div>
    );
  }

  const states = stepStates(project);
  const next = nextStep(tab, journey);
  const goTo = (id: ProjectTab) => { if (id !== tab) leave(() => onTabChange(id)); };
  // Une étape sans action principale à ce moment-là mène à l'étape suivante.
  const fallback = next && {
    children: (
      <Button variant="primary" size="md" onClick={() => goTo(next.id)}>
        Continuer vers {next.towards}<ArrowRight size={16} aria-hidden="true" />
      </Button>
    ),
  };
  const baseProps = {
    project,
    onGoToClarify: (cardId?: string) => { setClarifyCard(cardId); onTabChange('audit'); },
    onOpenValidation, onOpenKnowledgeBase, knowledgeEnabled, onOpenKnowledge,
    onOpenView: (view: 'plan' | 'articles') => onTabChange(view === 'plan' ? 'plan' : 'relecture'),
    onGoToDocuments: () => onTabChange('documents'),
  };

  return (
    <div className="obp-page">
      <div className="obp-parcours-top">
        <ParcoursHeader back={back} eyebrow={eyebrow} title={(tab === 'relecture' || tab === 'publication') && finHead ? finHead.title : step.title}
          lead={tab === 'cadrage' ? contextLead(project.documentsCount) : tab === 'audit' && questionsLead ? questionsLead
            : tab === 'plan' && planLead ? planLead : (tab === 'relecture' || tab === 'publication') && finHead ? finHead.lead : step.lead} overlap />
        <Stepper
          items={steps.map(s => ({ id: s.id, label: s.label, icon: s.icon, state: states[s.id] ?? 'upcoming' }))}
          value={tab}
          onSelect={goTo}
          ariaLabel="Étapes du projet"
        />
        <div className="obp-parcours-tools">
          <Button variant="ghost" size="sm" onClick={() => setRenaming(true)}>
            <Pencil size={16} aria-hidden="true" />Renommer le projet
          </Button>
          {canChangeJourney(project) && (
            <Button variant="ghost" size="sm" onClick={() => setChoosing(true)}>
              <Shuffle size={16} aria-hidden="true" />Changer de parcours
            </Button>
          )}
        </div>
      </div>
      <CurrentUserContext.Provider value={currentUserId}>
      <ProjectRefreshContext.Provider value={reload}>
      <ChoiceContext.Provider value={choice}>
      <ActionBarHost fallback={fallback || null}>
      <div className="obp-tab" id="obp-step-panel" aria-label={step.label} role="region">
        {journey === 'base' && tab === 'base' && <BaseImportStep projectId={projectId} onContinue={() => goTo('plan')} />}
        {journey === 'base' && tab !== 'base' && (
          <ImportedBaseView
            projectId={projectId} view={tab === 'plan' ? 'plan' : 'articles'}
            knowledgeEnabled={knowledgeEnabled} onOpenKnowledge={onOpenKnowledge}
            onOpenPlan={() => onTabChange('plan')} onOpenArticles={() => onTabChange('relecture')} onGoToBase={() => onTabChange('base')}
            onValidated={async () => { await reload(); onTabChange('relecture'); }}
            onLead={tab === 'plan' ? setPlanLead : undefined} onHead={tab === 'plan' ? undefined : setFinHead}
          />
        )}
        {/* KD-20, lot 3a : le parcours 3 commence par la base, puis reprend les étapes du parcours 2. */}
        {journey === 'base_documents' && tab === 'base' && (
          <BaseImportStep projectId={projectId} journey="base_documents" onContinue={() => goTo('documents')} />
        )}
        {journey === 'base_documents' && COMING_STEPS.has(tab) && <ComingStep />}
        {/* KD-20, lot 3b : les mises à jour, article par article, puis la publication. */}
        {journey === 'base_documents' && tab === 'mises_a_jour' && <UpdatesStep projectId={projectId} onContinue={() => goTo('publication')} />}
        {journey === 'base_documents' && tab === 'publication' && (
          <UpdatesPublication projectId={projectId} knowledgeEnabled={knowledgeEnabled} onOpenKnowledge={onOpenKnowledge}
            onGoToUpdates={() => goTo('mises_a_jour')} onHead={setFinHead} />
        )}
        {journey !== 'base' && <>
        {tab === 'documents' && (
          <DocumentsTab
            project={project} onChanged={reload} onContinue={() => goTo('cadrage')}
            // KD-32 : le bandeau d'un document qui ressemble à une base rouvre le choix du parcours,
            // seulement si le parcours 3 est proposé à l'organisation.
            onChangeJourney={journey3Offered ? () => setChoosing(true) : undefined}
            onPublishAsIs={journey === 'base_documents' ? async () => {
              await onboardingApi.setJourney(projectId, 'base', false);
              await reload();
              onTabChange('plan');
            } : undefined}
          />
        )}
        {tab === 'cadrage' && (
          <ContextTab
            project={project} onLater={onBack} onChanged={reload}
            onAnalysisLaunched={() => { setRulesConfirmed(false); void reload(); onTabChange('audit'); }}
            rulesConfirmed={rulesConfirmed}
            onRulesConfirmed={() => setRulesConfirmed(true)}
            onBackToQuestions={() => onTabChange('audit')}
          />
        )}
        {tab === 'audit' && (project.status === 'analyse_en_cours' ? <AnalysisWaiting projectId={project.id} /> : (
          <AuditTab
            project={project}
            onGoToAnalysis={() => onTabChange('cadrage')}
            onOpenBase={() => onTabChange('plan')}
            onOpenReview={() => onTabChange('relecture')}
            openCardId={clarifyCard}
            onLead={setQuestionsLead}
            onModifyRules={() => { setRulesConfirmed(true); onTabChange('cadrage'); }}
            onOpenUpdates={journey === 'base_documents' ? async () => {
              // « Passer aux mises à jour » : la préparation part si elle n'est pas faite.
              try {
                const state = await onboardingApi.getUpdates(projectId);
                if (!state.run && state.launch.allowed) await onboardingApi.prepareUpdates(projectId);
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'La préparation des mises à jour n\'a pas pu partir.');
              }
              await reload();
              onTabChange('mises_a_jour');
            } : undefined}
          />
        ))}
        {tab === 'plan' && <BaseTab {...baseProps} view="plan" onLead={setPlanLead} />}
        {tab === 'relecture' && <BaseTab {...baseProps} view="articles" onHead={setFinHead} />}
        </>}
      </div>
      </ActionBarHost>
      </ChoiceContext.Provider>
      </ProjectRefreshContext.Provider>
      </CurrentUserContext.Provider>

      {renaming && (
        <ProjectNameModal
          title="Renommer le projet"
          submitLabel="Renommer"
          initialName={project.name}
          onSubmit={rename}
          onClose={() => setRenaming(false)}
        />
      )}
    </div>
  );
}

/** Une étape à venir d'un parcours (aucune depuis le lot 3b). */
function ComingStep() {
  return (
    <>
      <EmptyState title="Bientôt disponible" description="Cette étape arrive prochainement. Vos réponses aux questions sont gardées." />
      <ActionBarContent hidden />
    </>
  );
}
