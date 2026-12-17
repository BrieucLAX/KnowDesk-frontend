import { useEffect, useId, useState } from 'react';
import { Check } from 'lucide-react';
import { ActionBarContent } from '../../../../shared/components/ui/ActionBar';
import { Button } from '../../../../shared/components/ui/Button';
import { useToast } from '../../../../shared/lib/useToast';
import { getErrorMessage } from '../../../../shared/lib/apiErrors';
import { cn } from '../../../../shared/lib/cn';
import { onboardingApi } from '../../api/onboardingApi';
import { failedHint, failedTitle, resultText } from '../../lib/ending';
import {
  alreadyMembersMessage, invalidMessage, NEXT_STEPS, REVIEW_LINK_NOTICE, reviewLink, summaryChips, type PublicationState,
} from '../../lib/publication';
import '../../../articles/components/publication.css';
import './ending.css';

interface FinProps {
  projectId: string;
  /** La création réussie : son bilan, et le résultat de « Les publier maintenant ». */
  state:     PublicationState;
  /** Parcours 3, base créée avant KD-79 : les pastilles de ses mises à jour. */
  chips?:    Array<{ key: string; tone: 'success' | 'warning'; label: string }>;
  knowledgeEnabled: boolean;
  onOpenKnowledge?: () => void;
}

/** La base créée : en ligne, ou en relecture ; le titre et la phrase sont dans l'en-tête de la page (`endingHead`). */
export function PublishedScreen(props: FinProps) {
  return props.state.summary?.next === 'publish' ? <OnlineScreen {...props} /> : <InReviewScreen {...props} />;
}

/** « Les publier maintenant », en revenant sur le projet : ce qui est en ligne, et ce qui ne l'est pas, avec sa raison. */
function OnlineScreen({ state, knowledgeEnabled, onOpenKnowledge }: FinProps) {
  const result = state.result ?? { articles: 0, faqs: 0, failed: [] };
  return (
    <div className="rv-fin">
      <section className="rv-fin__card rv-fin__summary" aria-label="Bilan de la publication">
        <span className="rv-fin__check" aria-hidden="true"><Check size={24} /></span>
        <div className="rv-fin__summary-body"><span className="rv-fin__summary-title">{resultText(result, state.summary!.tally)}</span></div>
      </section>
      {result.failed.length > 0 && (
        <section className="rv-fin__card" aria-label="Contenus non publiés">
          <h2 className="rv-fin__h2">{failedTitle(result.failed.length)}</h2>
          <p className="rv-fin__muted">{failedHint(result.failed.length)}</p>
          <ul className="bulk-publish__failures end__failures">
            {result.failed.map(f => <li key={f.id}><strong>{f.title}</strong><span>{f.message}</span></li>)}
          </ul>
        </section>
      )}
      {knowledgeEnabled && onOpenKnowledge && (
        <ActionBarContent><Button variant="primary" size="md" onClick={onOpenKnowledge}>Aller à ma base</Button></ActionBarContent>
      )}
    </div>
  );
}

/**
 * Après « Envoyer en relecture » (US 6.2, maquette Fin.dc.html) : le bilan, les invitations des relecteurs,
 * le lien de relecture à copier, « Et ensuite ? », et « Aller à ma base ».
 */
function InReviewScreen({ projectId, state, chips, knowledgeEnabled, onOpenKnowledge }: FinProps) {
  const summary = state.summary!;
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
      <section className="rv-fin__card rv-fin__summary" aria-label="Bilan de l'onboarding">
        <span className="rv-fin__check" aria-hidden="true"><Check size={24} /></span>
        <div className="rv-fin__summary-body">
          <span className="rv-fin__summary-title">Ce que vos relecteurs reçoivent</span>
          <div className="rv-fin__chips">
            {(chips ?? summaryChips(summary)).map(c => <span key={c.key} className={cn('rv-chip', `rv-chip--${c.tone}`)}>{c.label}</span>)}
          </div>
          <span className="rv-small rv-muted">
            Les contenus non vérifiés portent le repère « Non vérifié », les contenus vides le repère « Vide ».
          </span>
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
