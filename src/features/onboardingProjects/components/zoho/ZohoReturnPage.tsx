import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, CircleAlert } from 'lucide-react';
import { Button } from '../../../../shared/components/ui/Button';
import { ApiError } from '../../../../shared/lib/apiClient';
import { onboardingApi } from '../../api/onboardingApi';
import { readZohoReturn, takeZohoProject, ZOHO_RETURN_TEXT, type ZohoReturnProblem } from '../../lib/zoho';
import './ZohoReturnPage.css';

type State =
  | { kind: 'loading' }
  | { kind: 'connected'; projectId: string }
  | { kind: 'problem'; problem: ZohoReturnProblem; projectId: string | null; message?: string };

/** Le délai avant le retour automatique au projet, une fois connecté. */
export const ZOHO_RETURN_DELAY_MS = 1500;

const projectBase = (projectId: string) => `/onboarding/projects/${projectId}/base-existante`;

/**
 * KD-82 (lot 3) : la page de retour de Zoho (`/onboarding/zoho/retour`, déclarée telle quelle chez
 * Zoho). Elle retrouve le projet par le `state` retenu dans ce navigateur, relaie le retour au back
 * (qui vérifie que le `state` est celui de cette personne et de ce projet), puis ramène au projet.
 * Quatre issues : connecté, accès refusé, lien expiré, lien non valable ou autre erreur ; chacune
 * avec un message simple et un bouton pour recommencer.
 */
export function ZohoReturnPage({ search = window.location.search, navigate: go }: {
  /** Pour les tests : la chaîne de requête de l'adresse. */
  search?: string;
  navigate?: (path: string) => void;
}) {
  const routerNavigate = useNavigate();
  const navigate = go ?? ((path: string) => routerNavigate(path, { replace: true }));
  const [state, setState] = useState<State>({ kind: 'loading' });
  const sent = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    // Un seul envoi : le `state` est à usage unique.
    if (sent.current) return;
    sent.current = true;
    const params = readZohoReturn(search);
    const projectId = params.state ? takeZohoProject(params.state) : null;
    if (!params.state || !projectId) { setState({ kind: 'problem', problem: 'invalid', projectId: null }); return; }
    onboardingApi.zohoCallback(projectId, {
      state: params.state,
      ...(params.code ? { code: params.code } : {}),
      ...(params.error ? { error: params.error } : {}),
      ...(params.location ? { location: params.location } : {}),
      ...(params.accountsServer ? { accountsServer: params.accountsServer } : {}),
    }).then(result => {
      setState(result.outcome === 'connected' ? { kind: 'connected', projectId } : { kind: 'problem', problem: 'denied', projectId });
    }).catch(err => {
      const code = err instanceof ApiError ? err.code : null;
      if (code === 'ZOHO_LINK_EXPIRED') setState({ kind: 'problem', problem: 'expired', projectId });
      else if (code === 'ZOHO_STATE_INVALID' || code === 'NOT_FOUND') setState({ kind: 'problem', problem: 'invalid', projectId });
      // Une région non prise en charge, un compte sans droits… : le message du back, sans mot technique.
      else setState({ kind: 'problem', problem: 'error', projectId, message: err instanceof ApiError && code?.startsWith('ZOHO_') ? err.message : undefined });
    });
  }, [search]);

  useEffect(() => {
    if (state.kind !== 'loading') headingRef.current?.focus();
    if (state.kind !== 'connected') return undefined;
    const timer = setTimeout(() => navigate(projectBase(state.projectId)), ZOHO_RETURN_DELAY_MS);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const back = (projectId: string | null) => navigate(projectId ? projectBase(projectId) : '/onboarding');

  return (
    <main className="zr-page">
      <div className="zr-card">
        {state.kind === 'loading' && (
          <h1 ref={headingRef} tabIndex={-1} className="zr-title" role="status">Connexion à Zoho Desk…</h1>
        )}
        {state.kind === 'connected' && (
          <>
            <CheckCircle2 size={32} className="zr-icon--ok" aria-hidden="true" />
            <h1 ref={headingRef} tabIndex={-1} className="zr-title">{ZOHO_RETURN_TEXT.connected.title}</h1>
            <p className="zr-text" role="status">{ZOHO_RETURN_TEXT.connected.text}</p>
            <div className="zr-actions">
              <Button variant="primary" size="md" onClick={() => back(state.projectId)}>Revenir à mon projet</Button>
            </div>
          </>
        )}
        {state.kind === 'problem' && (
          <>
            <CircleAlert size={32} className="zr-icon--problem" aria-hidden="true" />
            <h1 ref={headingRef} tabIndex={-1} className="zr-title">{ZOHO_RETURN_TEXT[state.problem].title}</h1>
            <p className="zr-text" role="alert">{state.message ?? ZOHO_RETURN_TEXT[state.problem].text}</p>
            <div className="zr-actions">
              <Button variant="primary" size="md" onClick={() => back(state.projectId)}>
                {state.projectId ? 'Recommencer' : 'Revenir à mes projets'}
              </Button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
