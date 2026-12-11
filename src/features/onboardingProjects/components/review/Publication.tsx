import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { ActionBarContent } from '../../../../shared/components/ui/ActionBar';
import { Button } from '../../../../shared/components/ui/Button';
import { useToast } from '../../../../shared/lib/useToast';
import { usePolling } from '../../../../shared/lib/usePolling';
import { getErrorMessage } from '../../../../shared/lib/apiErrors';
import { cn } from '../../../../shared/lib/cn';
import { onboardingApi } from '../../api/onboardingApi';
import { ProjectRefreshContext } from '../../lib/steps';
import {
  alreadyMembersMessage, BANNER_TITLE, bannerText, invalidMessage, isPublicationActive, NEXT_STEPS, PUBLICATION_POLL_MS,
  REVIEW_LINK_NOTICE, reviewLink, summaryChips,
  type PublicationSignals, type PublicationState, type PublicationSummary,
} from '../../lib/publication';

interface BarProps {
  projectId: string;
  planId:    string;
  /** Le bandeau : ce que rend chaque écriture de la relecture (à jour à chaque relecture). */
  signals:   Pick<PublicationSignals, 'notReviewed' | 'toComplete'>;
  state:     PublicationState;
  onState:   (s: PublicationState) => void;
  /** La hauteur du bandeau collé en bas (px), mesurée : l'écran réserve autant de place sous son contenu. */
  onHeight?: (px: number) => void;
  /** KD-20 lot 3b : la phrase du bandeau du parcours 3 (« N articles mis à jour, … »), à la place de celle de la relecture. */
  text?:     string;
}

/**
 * Le bandeau en bas de l'étape 5 (US 6.1, maquette Relecture.dc.html) : ce qui sera signalé aux
 * relecteurs, et « Publier pour relecture », jamais bloqué par le contenu ; grisé seulement avec le
 * message du back (article en rédaction, plan rouvert…). Pendant la publication, l'état se relit ;
 * en échec, « Reprendre la publication » reprend la même publication, sans doublon.
 */
export function PublicationBar({ projectId, planId, signals, state, onState, onHeight, text: given }: BarProps) {
  const toast = useToast();
  const refreshProject = useContext(ProjectRefreshContext);
  const [busy, setBusy] = useState(false);
  const active = isPublicationActive(state.creation);
  const failed = state.creation?.status === 'failed';
  const noteRef = useRef<HTMLParagraphElement>(null);

  // Le bandeau est collé en bas de l'écran : sa hauteur (barre de la page qui le porte) est
  // remontée pour que la liste et l'article gardent autant de marge en bas.
  useLayoutEffect(() => {
    const bar = noteRef.current?.closest<HTMLElement>('.actionbar');
    if (!bar || !onHeight) return;
    const report = () => onHeight(bar.offsetHeight);
    report();
    if (typeof ResizeObserver === 'undefined') return () => onHeight(0);
    const observer = new ResizeObserver(report);
    observer.observe(bar);
    return () => { observer.disconnect(); onHeight(0); };
  }, [onHeight]);

  usePolling(async () => {
    const next = await onboardingApi.getPublication(projectId, planId);
    onState(next);
    if (next.creation?.status === 'succeeded') refreshProject?.();
  }, PUBLICATION_POLL_MS, active);

  const publish = async () => {
    setBusy(true);
    try {
      onState(await onboardingApi.publish(projectId, planId));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const blocked = !state.launch.allowed && !active && !failed;
  // Une seule ligne (retours du test du 29/11) : le titre, puis une phrase courte ; grisé, le
  // message du back prend la place de la phrase.
  const text = failed
    ? 'Reprenez-la : ce qui a déjà été publié ne sera pas publié deux fois.'
    : blocked && state.launch.message ? state.launch.message : given ?? bannerText(signals);
  return (
    <ActionBarContent
      note={(
        <p className="rv-pub" ref={noteRef}>
          <span className="rv-pub__title">{failed ? 'La publication s\'est interrompue.' : BANNER_TITLE}</span>{' '}
          <span className={blocked ? 'rv-pub__blocked' : 'rv-pub__text'} role="status">{text}</span>
        </p>
      )}
    >
      <Button variant="primary" size="md" disabled={blocked} loading={busy || active} onClick={() => { void publish(); }}>
        {active ? 'Publication en cours…' : failed ? 'Reprendre la publication' : 'Publier pour relecture'}
      </Button>
    </ActionBarContent>
  );
}

interface FinProps {
  projectId: string;
  summary:   PublicationSummary;
  /** KD-20 lot 3b : les pastilles du bilan du parcours 3 (ce qui est signalé), à la place de celles de la relecture. */
  chips?:    Array<{ key: string; tone: 'success' | 'warning'; label: string }>;
  knowledgeEnabled: boolean;
  onOpenKnowledge?: () => void;
}

/**
 * L'écran de fin (US 6.2, maquette Fin.dc.html) : le bilan, les invitations des relecteurs, le lien
 * de relecture à copier, « Et ensuite ? », et « Aller à ma base ». Le titre et la phrase sont ceux
 * de l'en-tête de la page (`FIN_TITLE`, `finLead`).
 */
export function PublishedScreen({ projectId, summary, chips, knowledgeEnabled, onOpenKnowledge }: FinProps) {
  const toast = useToast();
  const emailsId = useId();
  const linkId = useId();
  const [emails, setEmails] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ sent: number; invalid: string[]; alreadyMembers: string[] } | null>(null);
  const [copied, setCopied] = useState(false);
  const link = reviewLink(window.location.origin);

  useEffect(() => { if (copied) { const t = setTimeout(() => setCopied(false), 2500); return () => clearTimeout(t); } }, [copied]);

  const send = async () => {
    if (emails.trim() === '') { setResult({ sent: 0, invalid: [], alreadyMembers: [] }); return; }
    setSending(true);
    try {
      const r = await onboardingApi.inviteReviewers(projectId, emails);
      setResult({ sent: r.sent.length, invalid: r.invalid, alreadyMembers: r.alreadyMembers });
      // Seules les adresses à corriger restent dans le champ.
      setEmails(r.invalid.join(', '));
      if (r.failed.length) toast.error(`L'invitation n'a pas pu être envoyée à ${r.failed.join(', ')}. Réessayez.`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      toast.error('Le lien n\'a pas pu être copié : sélectionnez-le et copiez-le.');
    }
  };

  const invalid = result ? invalidMessage(result.invalid) : null;
  const members = result ? alreadyMembersMessage(result.alreadyMembers) : null;
  return (
    <div className="rv-fin">
      <section className="rv-fin__card rv-fin__summary" aria-label="Bilan de la relecture">
        <span className="rv-fin__check" aria-hidden="true"><Check size={24} /></span>
        <div className="rv-fin__summary-body">
          <span className="rv-fin__summary-title">{chips ? 'Bilan de vos mises à jour' : 'Bilan de votre relecture'}</span>
          <div className="rv-fin__chips">
            {(chips ?? summaryChips(summary)).map(c => <span key={c.key} className={cn('rv-chip', `rv-chip--${c.tone}`)}>{c.label}</span>)}
          </div>
          {summary.faqs ? (
            <span className="rv-small rv-muted">
              {summary.faqs > 1 ? `${summary.faqs} questions rejoignent` : '1 question rejoint'} votre FAQ ; elles seront publiées à l'ouverture de la base.
            </span>
          ) : null}
        </div>
      </section>

      <section className="rv-fin__card" aria-labelledby={`${emailsId}-title`}>
        <h2 id={`${emailsId}-title`} className="rv-fin__h2">Invitez vos relecteurs</h2>
        <div className="rv-fin__field">
          <label htmlFor={emailsId} className="field-label">Adresses e-mail, séparées par des virgules</label>
          <div className="rv-fin__row">
            <input
              id={emailsId} type="text" className="field-input rv-fin__input" placeholder="prenom.nom@entreprise.fr" value={emails}
              aria-invalid={invalid ? true : undefined} aria-describedby={invalid ? `${emailsId}-error` : undefined}
              onChange={e => setEmails(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void send(); } }}
            />
            <Button variant="primary" size="md" loading={sending} onClick={() => { void send(); }}>Envoyer les invitations</Button>
          </div>
        </div>
        {result && result.sent === 0 && result.invalid.length === 0 && result.alreadyMembers.length === 0 && (
          <p className="rv-fin__error" role="alert">Saisissez au moins une adresse e-mail.</p>
        )}
        {result && result.sent > 0 && (
          <p className="rv-fin__sent" role="status"><Check size={16} aria-hidden="true" />Invitations envoyées</p>
        )}
        {invalid && <p id={`${emailsId}-error`} className="rv-fin__error" role="alert">{invalid}</p>}
        {members && <p className="rv-fin__muted" role="status">{members}</p>}
        <div className="rv-fin__field rv-fin__link">
          <label htmlFor={linkId} className="field-label">Ou partagez ce lien avec votre équipe</label>
          <div className="rv-fin__row">
            <input id={linkId} type="text" readOnly className="field-input rv-fin__input rv-fin__input--readonly" value={link} onFocus={e => e.currentTarget.select()} />
            <Button variant="secondary" size="md" onClick={() => { void copy(); }}>{copied ? 'Lien copié' : 'Copier le lien'}</Button>
          </div>
          <span className="rv-fin__muted">{REVIEW_LINK_NOTICE}</span>
        </div>
      </section>

      <section className="rv-fin__next" aria-labelledby={`${linkId}-next`}>
        <h2 id={`${linkId}-next`} className="rv-fin__h2">Et ensuite ?</h2>
        <ol className="rv-fin__steps">
          {NEXT_STEPS.map((s, i) => (
            <li key={s.title} className="rv-fin__step">
              <span className="rv-fin__step-n">{i + 1}</span>
              <span className="rv-fin__step-title">{s.title}</span>
              <span className="rv-fin__muted">{s.text}</span>
            </li>
          ))}
        </ol>
      </section>

      {knowledgeEnabled && onOpenKnowledge && (
        <ActionBarContent>
          <Button variant="primary" size="md" onClick={onOpenKnowledge}>Aller à ma base</Button>
        </ActionBarContent>
      )}
    </div>
  );
}
