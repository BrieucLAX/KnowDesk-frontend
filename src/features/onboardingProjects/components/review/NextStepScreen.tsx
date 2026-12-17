import React, { useContext, useEffect, useRef, useState } from 'react';
import { Check, Eye, Loader2, PenLine, TriangleAlert } from 'lucide-react';
import { ActionBarContent } from '../../../../shared/components/ui/ActionBar';
import { Alert } from '../../../../shared/components/ui/Alert';
import { Button } from '../../../../shared/components/ui/Button';
import { Modal } from '../../../../shared/components/ui/Modal';
import { ApiError } from '../../../../shared/lib/apiClient';
import { getErrorMessage } from '../../../../shared/lib/apiErrors';
import { cn } from '../../../../shared/lib/cn';
import { usePolling } from '../../../../shared/lib/usePolling';
import { useToast } from '../../../../shared/lib/useToast';
import { onboardingResult } from '../../../articles/lib/onboardingResult';
import { onboardingApi } from '../../api/onboardingApi';
import { usePendingArticles } from '../../lib/drafts';
import {
  chips, confirmLines, NOTHING_WARNING, PUBLICATION_CHANGED, publishLabel, publishLines, reviewLeftLabel, reviewLines, ROLE_REFUSED,
  type ConfirmLine, type EndingTallies, type NextStep,
} from '../../lib/ending';
import { isPublicationActive, PUBLICATION_POLL_MS, type PublicationState } from '../../lib/publication';
import { ProjectRefreshContext } from '../../lib/steps';
import '../../../articles/components/publication.css';
import './review.css';
import './ending.css';

interface Props {
  projectId: string;
  planId:    string;
  state:     PublicationState;
  onState:   (s: PublicationState) => void;
  /** « Revoir les 3 articles restants » : la relecture, ou les mises à jour (parcours 3). */
  onReviewLeft: () => void;
  /** Ouvre la page Articles, une fois la base publiée. */
  onOpenKnowledge?: () => void;
  /** Au-dessus des choix : le récapitulatif des mises à jour (parcours 3). */
  children?: React.ReactNode;
}

const ICONS: Record<ConfirmLine['icon'], React.ReactNode> = {
  check: <Check size={20} />, alert: <TriangleAlert size={20} />, pen: <PenLine size={20} />, eye: <Eye size={20} />,
};

/**
 * La fin de l'onboarding (KD-79, maquettes 10 et 10a), pour les trois parcours : les faire relire, ou les
 * publier maintenant. Rien n'est créé ni publié avant « Envoyer en relecture » ou la confirmation de
 * « Publier maintenant ». Tous les nombres viennent du back (`choice`).
 */
export function NextStepScreen({ projectId, planId, state, onState, onReviewLeft, onOpenKnowledge, children }: Props) {
  const toast = useToast();
  const refreshProject = useContext(ProjectRefreshContext);
  const [next, setNext] = useState<NextStep>('review');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const sent = useRef(false);
  /** Une réponse qui arrive après avoir quitté l'écran n'emmène personne ailleurs. */
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const pending = usePendingArticles(projectId);
  const { choice, creation, summary } = state;
  const active = isPublicationActive(creation);
  const failed = creation?.status === 'failed';
  const chosen: NextStep = creation && summary ? summary.next : next;

  usePolling(async () => {
    const s = await onboardingApi.getPublication(projectId, planId);
    if (!here.current) return;
    if (s.creation?.status === 'succeeded') {
      refreshProject?.();
      // Publiée : la page Articles s'ouvre avec le résultat.
      if (s.result && onOpenKnowledge) {
        onboardingResult.set({ ...s.result, tally: s.summary?.tally ?? null });
        onOpenKnowledge();
      }
    }
    onState(s);
  }, PUBLICATION_POLL_MS, active);

  const send = async (step: NextStep) => {
    // Un double clic arrive avant que le bouton soit grisé.
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    try {
      onState(await onboardingApi.publish(projectId, planId, step === 'publish' ? { next: step, stamp: choice.stamp } : { next: step }));
      setConfirming(false);
    } catch (err) {
      setConfirming(false);
      toast.error(getErrorMessage(err));
      // Contenus changés, création déjà lancée ailleurs : l'écran dit l'état d'aujourd'hui.
      if (err instanceof ApiError && (err.status === 409 || err.code === PUBLICATION_CHANGED)) {
        await onboardingApi.getPublication(projectId, planId).then(onState).catch(() => {});
      }
    } finally {
      sent.current = false;
      setBusy(false);
    }
  };

  if (active) {
    const { published } = creation!.progress ?? {};
    return (
      <>
        <section className="rv-writing" aria-live="polite">
          <Loader2 size={32} aria-hidden="true" className="rv-writing__icon" />
          <h2 className="rv-writing__title">{chosen === 'publish' ? 'Publication en cours' : 'Envoi en relecture en cours'}</h2>
          <p className="rv-muted">
            {chosen === 'publish' && published ? `${published} contenu${published > 1 ? 's' : ''} en ligne pour l'instant. ` : ''}
            Cela prend quelques instants. Vous pouvez quitter cette page.
          </p>
        </section>
        <ActionBarContent hidden />
      </>
    );
  }

  if (failed) {
    return (
      <>
        <Alert tone="warning">
          {chosen === 'publish' ? 'La publication s\'est interrompue.' : 'L\'envoi en relecture s\'est interrompu.'}{' '}
          Reprenez : ce qui est déjà dans votre base ne sera pas créé deux fois.
        </Alert>
        <ActionBarContent note={state.launch.allowed ? null : state.launch.message}>
          <Button variant="primary" size="md" loading={busy} disabled={!state.launch.allowed || (chosen === 'publish' && !choice.canPublish)} onClick={() => { void send(chosen); }}>
            {chosen === 'publish' ? 'Reprendre la publication' : 'Reprendre l\'envoi en relecture'}
          </Button>
        </ActionBarContent>
      </>
    );
  }

  const left = reviewLeftLabel(choice);
  const articleChips = chips('article', choice.articles);
  const faqChips = chips('faq', choice.faqs);
  const blocked = !state.launch.allowed;
  const nothing = choice.articles.publishable + choice.faqs.publishable === 0;
  return (
    <div className="end">
      <div className="end__counts">
        {articleChips.length > 0 && <Chips label="Articles" items={articleChips} />}
        {faqChips.length > 0 && <Chips label="FAQ" items={faqChips} />}
        {left && <p className="end__left">Vous pouvez continuer sans avoir tout vérifié. <button type="button" className="end__link" onClick={onReviewLeft}>{left}</button></p>}
      </div>
      {children}
      {pending.length > 0 && (
        <Alert tone="warning">
          Une modification n'est pas enregistrée dans {pending.map(p => `« ${p.title} »`).join(', ')}. Enregistrez-la ou annulez-la avant de continuer.{' '}
          <button type="button" className="end__link" onClick={onReviewLeft}>Revenir aux articles</button>
        </Alert>
      )}
      <div role="radiogroup" aria-label="Que voulez-vous faire de votre base ?" className="end__options">
        <Option name="suite" title="Les faire relire par mon équipe" lead="Vos collègues valident le contenu avant la mise en ligne."
          lines={reviewLines(choice)} checked={next === 'review'} onSelect={() => setNext('review')} />
        <Option name="suite" title="Les publier maintenant" lead={choice.canPublish ? 'La base est en ligne tout de suite.' : ROLE_REFUSED}
          lines={choice.canPublish ? publishLines(choice) : []} checked={next === 'publish'} disabled={!choice.canPublish || nothing} onSelect={() => setNext('publish')} />
      </div>
      <ActionBarContent note={<span role="status" className={blocked ? 'end__blocked' : undefined}>{blocked ? state.launch.message : NOTHING_WARNING}</span>}>
        <Button variant="primary" size="md" loading={busy && !confirming} disabled={blocked || pending.length > 0}
          onClick={() => { if (next === 'publish') setConfirming(true); else void send('review'); }}>
          {next === 'publish' ? 'Publier maintenant' : 'Envoyer en relecture'}
        </Button>
      </ActionBarContent>
      {confirming && <ConfirmPublish tallies={choice} busy={busy} onCancel={() => setConfirming(false)} onConfirm={() => { void send('publish'); }} />}
    </div>
  );
}

function Chips({ label, items }: { label: string; items: ReturnType<typeof chips> }) {
  return (
    <div className="rv-fin__chips" role="group" aria-label={label}>
      {items.map(c => (
        <span key={c.key} className={cn('rv-chip', `rv-chip--${c.tone}`)}>{c.tone === 'success' && <Check size={14} aria-hidden="true" />}{c.label}</span>
      ))}
    </div>
  );
}

function Option({ name, title, lead, lines, checked, disabled = false, onSelect }: {
  name: string; title: string; lead: string; lines: string[]; checked: boolean; disabled?: boolean; onSelect: () => void;
}) {
  return (
    <label className={cn('end__option', checked && 'end__option--on', disabled && 'end__option--off')}>
      <span className="end__option-title">
        <input type="radio" name={name} checked={checked} disabled={disabled} onChange={onSelect} />
        <strong>{title}</strong>
      </span>
      <span>{lead}</span>
      {lines.length > 0 && <ul className="end__lines">{lines.map(l => <li key={l}>{l}</li>)}</ul>}
    </label>
  );
}

/** « Publier 38 articles et 12 FAQ maintenant ? » (maquette 10a) : toujours demandée, articles et FAQ séparés. */
function ConfirmPublish({ tallies, busy, onCancel, onConfirm }: { tallies: EndingTallies; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  const groups = ([['article', 'Articles', tallies.articles], ['faq', 'FAQ', tallies.faqs]] as const).filter(([, , t]) => t.total > 0);
  return (
    <Modal
      title={`${publishLabel(tallies)} maintenant ?`} size="lg" onClose={onCancel} showCloseButton={false} closeOnBackdrop={!busy} closeOnEscape={!busy}
      footer={(
        <>
          <Button variant="secondary" size="md" disabled={busy} onClick={onCancel}>Annuler</Button>
          <Button variant="primary" size="md" loading={busy} onClick={onConfirm}>{publishLabel(tallies)}</Button>
        </>
      )}
    >
      {groups.map(([kind, name, tally]) => (
        <section key={kind} className="end__confirm" aria-label={name}>
          {groups.length > 1 && <h3 className="end__confirm-title">{name}</h3>}
          <ul className="bulk-publish__lines">
            {confirmLines(kind, tally).map(l => (
              <li key={l.key} className="bulk-publish__line">
                <span className={`bulk-publish__icon bulk-publish__icon--${l.tone}`} aria-hidden="true">{ICONS[l.icon]}</span>
                <span><strong>{l.strong}</strong>{l.rest}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="bulk-publish__note">La publication est immédiate et ne peut pas être annulée.</p>
    </Modal>
  );
}
