import React, { useState } from 'react';
import { ArrowRight, Check, Database, FileText, RefreshCw, type LucideIcon } from 'lucide-react';
import { Button } from '../../../../shared/components/ui/Button';
import { ConfirmDialog } from '../../../../shared/components/ui/ConfirmDialog';
import { ActionBarContent } from '../../../../shared/components/ui/ActionBar';
import { ApiError } from '../../../../shared/lib/apiClient';
import { getErrorMessage } from '../../../../shared/lib/apiErrors';
import { useToast } from '../../../../shared/lib/useToast';
import { cn } from '../../../../shared/lib/cn';
import { onboardingApi } from '../../api/onboardingApi';
import { JOURNEY_RESET_REQUIRED } from '../../lib/baseImport';
import type { Journey } from '../../types';
import { useAuthStore, selectOrganization } from '../../../../store/authStore';
import { BASE_DOCUMENTS_MODULE, hasModule, JOURNEY_3_BEHIND_MODULE, type ModuleName } from '../../../../shared/lib/modules';
import './journey.css';

interface JourneyCard {
  id:    Journey;
  title: string;
  text:  string;
  icon:  LucideIcon;
  /** KD-20 : la carte 3 n'est visible qu'avec ce module tant que `JOURNEY_3_BEHIND_MODULE` vaut true. */
  module?: ModuleName;
}

export const JOURNEY_CARDS: readonly JourneyCard[] = [
  { id: 'base', title: 'Intégrer ma base existante', icon: Database,
    text: 'Votre base est reprise telle quelle, découpée en articles et en FAQ.' },
  { id: 'documents', title: 'Créer ma base à partir de mes documents', icon: FileText,
    text: 'KnowDesk rédige les articles à partir de vos documents.' },
  { id: 'base_documents', title: 'Intégrer ma base et la mettre à jour avec mes documents', icon: RefreshCw, module: BASE_DOCUMENTS_MODULE,
    text: 'Votre base est reprise, puis KnowDesk propose les mises à jour tirées de vos autres documents.' },
];

export const JOURNEY_TITLE = 'Que voulez-vous faire ?';
export const JOURNEY_LEAD = 'Indiquez ce que vous apportez : KnowDesk traitera votre contenu de la bonne façon.';

interface JourneyChoiceProps {
  projectId: string;
  /** Le parcours en cours ; null : pas encore choisi. */
  current:   Journey | null;
  /** Parcours enregistré (`changed` : différent de celui d'avant) ; la page relit le projet. */
  onChosen:  (journey: Journey, changed: boolean) => void | Promise<void>;
  /** Revenir sans rien changer ; absent au premier choix. */
  onCancel?: () => void;
}

/**
 * Premier écran de l'onboarding (KD-20, US 1, KD-21) : trois cartes, une seule action principale
 * « Continuer ». Le choix se change tant que rien n'est importé ; après un import, le back
 * demande une confirmation (409 `JOURNEY_RESET_REQUIRED`) et le projet repart de zéro.
 */
export function JourneyChoice({ projectId, current, onChosen, onCancel }: JourneyChoiceProps) {
  const toast = useToast();
  const [selected, setSelected] = useState<Journey | null>(current);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const save = async (reset: boolean) => {
    if (selected === null) return;
    if (selected === current) { await onChosen(selected, false); return; }
    setSaving(true);
    try {
      await onboardingApi.setJourney(projectId, selected, reset);
      setConfirming(false);
      await onChosen(selected, true);
    } catch (err) {
      if (err instanceof ApiError && err.code === JOURNEY_RESET_REQUIRED) setConfirming(true);
      else { setConfirming(false); toast.error(getErrorMessage(err)); }
    } finally {
      setSaving(false);
    }
  };

  const organization = useAuthStore(selectOrganization);
  const cards = JOURNEY_CARDS.filter(c => !c.module || (c.module === BASE_DOCUMENTS_MODULE && !JOURNEY_3_BEHIND_MODULE) || hasModule(organization, c.module));
  return (
    <div className="jc">
      <div className="jc-cards" role="radiogroup" aria-label="Votre parcours">
        {cards.map(c => {
          const on = selected === c.id;
          const Icon = c.icon;
          return (
            <button
              key={c.id} type="button" role="radio" aria-checked={on}
              className={cn('jc-card', on && 'jc-card--on')}
              onClick={() => setSelected(c.id)}
            >
              <span className="jc-card__icon" aria-hidden="true"><Icon size={24} /></span>
              <span className="jc-card__title">{c.title}</span>
              <span className="jc-card__text">{c.text}</span>
              {on && <span className="jc-card__check" aria-hidden="true"><Check size={16} /></span>}
            </button>
          );
        })}
      </div>

      <ActionBarContent note={selected === null ? 'Choisissez un parcours pour continuer.' : undefined}>
        {onCancel && <Button variant="ghost" size="md" onClick={onCancel}>Annuler</Button>}
        <Button variant="primary" size="md" disabled={selected === null} loading={saving && !confirming} onClick={() => { void save(false); }}>
          Continuer<ArrowRight size={16} aria-hidden="true" />
        </Button>
      </ActionBarContent>

      {confirming && (
        <ConfirmDialog
          title="Changer de parcours ?"
          description="Ce que vous avez importé sera effacé."
          confirmLabel="Changer quand même"
          cancelLabel="Annuler"
          variant="danger"
          loading={saving}
          onConfirm={() => { void save(true); }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
