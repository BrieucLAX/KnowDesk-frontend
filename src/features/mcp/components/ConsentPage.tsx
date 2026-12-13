import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, CircleAlert, ExternalLink, FilePlus, LogOut, ShieldCheck, Unplug } from 'lucide-react';
import { Button } from '../../../shared/components/ui/Button';
import { Alert } from '../../../shared/components/ui/Alert';
import { Skeleton } from '../../../shared/components/ui/Skeleton';
import { useAuthStore } from '../../../store/authStore';
import { mcpApi, type ConsentRequest } from '../api/mcpApi';
import {
  CONSENT_TEXT, accountLabel, capabilityText, consentProblem, draftsCapabilityText, hasDraftsScope, requestIdFrom, safeRedirect,
  type ConsentProblem,
} from '../lib/consent';
import './ConsentPage.css';

/**
 * Écran de consentement OAuth du serveur MCP (`/oauth/consent?request=<id>`, contrat : `docs/mcp.md`
 * §5 du back). Hors de la navigation de l'app ; l'utilisateur non connecté passe d'abord par la
 * connexion (`App.tsx`), puis revient ici avec la même adresse.
 */

type State =
  | { kind: 'loading' }
  | { kind: 'problem'; problem: ConsentProblem }
  | { kind: 'ready'; request: ConsentRequest }
  | { kind: 'redirecting' };

export function ConsentPage({ search = window.location.search, navigate = (url: string) => window.location.assign(url) }: {
  /** Pour les tests : la chaîne de requête de l'adresse. */
  search?:   string;
  /** Pour les tests : le départ vers l'adresse de retour. */
  navigate?: (url: string) => void;
}) {
  const requestId = requestIdFrom(search);
  const impersonating = useAuthStore(s => s.impersonating !== null);
  const logout = useAuthStore(s => s.logout);

  const [state, setState] = useState<State>(requestId ? { kind: 'loading' } : { kind: 'problem', problem: 'notFound' });
  const [answering, setAnswering] = useState<'approve' | 'deny' | null>(null);
  const [answerProblem, setAnswerProblem] = useState<ConsentProblem | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    if (!requestId) return;
    setState({ kind: 'loading' });
    try {
      setState({ kind: 'ready', request: await mcpApi.getRequest(requestId) });
    } catch (err) {
      setState({ kind: 'problem', problem: consentProblem(err) });
    }
  }, [requestId]);

  useEffect(() => { void load(); }, [load]);

  // Le titre change avec l'état : le focus le suit, pour qu'un lecteur d'écran l'annonce.
  useEffect(() => { if (state.kind !== 'loading') headingRef.current?.focus(); }, [state.kind]);

  const answer = async (choice: 'approve' | 'deny') => {
    if (!requestId) return;
    setAnswering(choice);
    setAnswerProblem(null);
    try {
      const { redirectTo } = choice === 'approve' ? await mcpApi.approve(requestId) : await mcpApi.deny(requestId);
      const target = safeRedirect(redirectTo);
      if (!target) { setAnswerProblem('unexpected'); setAnswering(null); return; }
      setState({ kind: 'redirecting' });
      navigate(target);
    } catch (err) {
      setAnswerProblem(consentProblem(err));
      setAnswering(null);
    }
  };

  return (
    <main className="consent-page">
      <div className="consent-card">
        <div className="consent-brand">
          <span className="consent-brand__mark" aria-hidden="true">K</span>
          <span className="consent-brand__name">KnowDesk</span>
        </div>

        {state.kind === 'loading' && (
          <div aria-busy="true" aria-label="Chargement de la demande de connexion">
            <Skeleton className="consent-skeleton consent-skeleton--title" />
            <Skeleton className="consent-skeleton consent-skeleton--facts" />
            <Skeleton className="consent-skeleton consent-skeleton--actions" />
          </div>
        )}

        {state.kind === 'redirecting' && (
          <h1 ref={headingRef} tabIndex={-1} className="consent-title" role="status">{CONSENT_TEXT.redirecting}</h1>
        )}

        {state.kind === 'problem' && (
          <ProblemView problem={state.problem} headingRef={headingRef} onRetry={state.problem === 'network' ? load : undefined} />
        )}

        {state.kind === 'ready' && (
          <ReadyView
            request={state.request}
            headingRef={headingRef}
            impersonating={impersonating}
            answering={answering}
            answerProblem={answerProblem}
            onAnswer={answer}
            onSwitchAccount={() => { void logout(); }}
          />
        )}
      </div>
    </main>
  );
}

const PROBLEM_TITLE: Record<ConsentProblem, string> = {
  notFound:      'Demande introuvable',
  mcpDisabled:   'Fonction non activée',
  impersonating: 'Compte personnel requis',
  network:       'Connexion impossible',
  unexpected:    'Demande interrompue',
};

function ProblemView({ problem, headingRef, onRetry }: {
  problem: ConsentProblem; headingRef: React.RefObject<HTMLHeadingElement>; onRetry?: () => void;
}) {
  return (
    <div className="consent-problem">
      <CircleAlert size={32} className="consent-problem__icon" aria-hidden="true" />
      <h1 ref={headingRef} tabIndex={-1} className="consent-title">{PROBLEM_TITLE[problem]}</h1>
      <p className="consent-text" role="alert">{CONSENT_TEXT[problem]}</p>
      {onRetry && <Button variant="primary" onClick={onRetry}>Réessayer</Button>}
    </div>
  );
}

function ReadyView({ request, headingRef, impersonating, answering, answerProblem, onAnswer, onSwitchAccount }: {
  request:         ConsentRequest;
  headingRef:      React.RefObject<HTMLHeadingElement>;
  impersonating:   boolean;
  answering:       'approve' | 'deny' | null;
  answerProblem:   ConsentProblem | null;
  onAnswer:        (choice: 'approve' | 'deny') => void;
  onSwitchAccount: () => void;
}) {
  const app = request.client.name;
  // KD-45 : le droit de créer des brouillons, s'il est demandé (les deux, pour un chat qui se connecte aujourd'hui).
  const drafts = hasDraftsScope(request.scopes.map(s => s.name));
  // Refus seul : fonction non activée, ou superadmin qui agit au nom d'un utilisateur.
  const blocked: ConsentProblem | null = answerProblem === 'mcpDisabled' || answerProblem === 'impersonating'
    ? answerProblem
    : !request.mcpEnabled ? 'mcpDisabled' : impersonating ? 'impersonating' : null;
  const gone = answerProblem === 'notFound';

  return (
    <>
      <h1 ref={headingRef} tabIndex={-1} className="consent-title">
        {app} demande l'accès à votre base de connaissance
      </h1>

      <dl className="consent-facts">
        <div className="consent-fact">
          <dt>Application</dt>
          <dd>{app}</dd>
        </div>
        <div className="consent-fact consent-fact--host">
          <dt>Retour vers</dt>
          <dd>
            <span className="consent-host"><ExternalLink size={16} aria-hidden="true" />{request.client.redirectHost}</span>
            <span className="consent-help">Vérifiez que c'est bien l'adresse de votre chat.</span>
          </dd>
        </div>
        <div className="consent-fact">
          <dt>Organisation</dt>
          <dd>{request.organization.name}</dd>
        </div>
        <div className="consent-fact">
          <dt>Compte</dt>
          <dd>
            {accountLabel(request.user)}
            {!impersonating && (
              <button type="button" className="consent-link" onClick={onSwitchAccount}>
                <LogOut size={14} aria-hidden="true" />Utiliser un autre compte
              </button>
            )}
          </dd>
        </div>
      </dl>

      <section className="consent-scope" aria-labelledby="consent-scope-title">
        <h2 id="consent-scope-title" className="consent-scope__title">Ce que {app} pourra faire</h2>
        <p className="consent-scope__line"><BookOpen size={18} aria-hidden="true" />{capabilityText(request.organization.name, drafts)}</p>
        {drafts && (
          <p className="consent-scope__line"><FilePlus size={18} aria-hidden="true" />{draftsCapabilityText(request.organization.name, app)}</p>
        )}
        <p className="consent-scope__line consent-scope__line--muted">
          <ShieldCheck size={18} aria-hidden="true" />Vos droits restent ceux de votre compte : {app} ne voit {drafts ? 'et ne crée ' : ''}que ce que votre compte permet dans KnowDesk.
        </p>
        <p className="consent-scope__line consent-scope__line--muted">
          <Unplug size={18} aria-hidden="true" />Vous pourrez déconnecter {app} à tout moment dans Mon compte.
        </p>
      </section>

      {blocked && <Alert tone="warning" role="alert">{CONSENT_TEXT[blocked]}</Alert>}
      {answerProblem && !blocked && <Alert tone="danger">{CONSENT_TEXT[answerProblem]}</Alert>}

      {!gone && (
        <div className="consent-actions">
          <Button variant="secondary" size="lg" onClick={() => onAnswer('deny')} loading={answering === 'deny'} disabled={answering !== null}>
            Refuser
          </Button>
          {!blocked && (
            <Button variant="primary" size="lg" onClick={() => onAnswer('approve')} loading={answering === 'approve'} disabled={answering !== null}>
              Autoriser
            </Button>
          )}
        </div>
      )}
    </>
  );
}
