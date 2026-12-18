import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LoginPage }        from './features/auth/components/LoginPage';
import { ConsentPage }      from './features/mcp/components/ConsentPage';
import { ZohoReturnPage }   from './features/onboardingProjects/components/zoho/ZohoReturnPage';
import { ZOHO_RETURN_PATH } from './features/onboardingProjects/lib/zoho';
import { VerifyEmailPage }  from './features/auth/components/VerifyEmailPage';
import { PrivacyPage }      from './features/privacy/PrivacyPage';
import { EmailVerificationBanner } from './features/auth/components/EmailVerificationBanner';
import { OnboardingPage }   from './features/onboarding/components/OnboardingPage';
import { DashboardPage }    from './features/dashboard/components/DashboardPage';
import { ArticlePage }      from './features/articles/components/ArticlePage';
import { KnowledgePage }    from './features/knowledge/components/KnowledgePage';
import { QuestionTreePage } from './features/knowledge/components/QuestionTreePage';
import { ArticleEditor }    from './features/editor/components/ArticleEditor';
import { AcceptInvitationPage } from './features/invitation/components/AcceptInvitationPage';
import { TreesPage }    from './features/trees/components/TreesPage';
import { TreeEditor }  from './features/trees/components/TreeEditor';
import { AccountPage }      from './features/account/components/AccountPage';
import { OnboardingHomePage }    from './features/onboardingProjects/components/OnboardingHomePage';
import { OnboardingProjectPage, type ProjectTab } from './features/onboardingProjects/components/OnboardingProjectPage';
import { FaqsPage }         from './features/faqs/components/FaqsPage';
import { FaqEditor }        from './features/faqs/components/FaqEditor';
import { SuperadminApp }   from './features/superadmin/components/SuperadminApp';
import { HelpPanel }       from './features/help/components/HelpPanel';
import { ApiDocsApp }     from './features/apidocs/components/ApiDocsApp';
import { MembersPage }      from './features/members/components/MembersPage';
import { SettingsPage }     from './features/settings/components/SettingsPage';
import { AnalyticsPage }    from './features/analytics/components/AnalyticsPage';
import { RequestsPage }     from './features/requests/components/RequestsPage';
import { RequestPage }      from './features/requests/components/RequestPage';
import { NoAccessPage }     from './features/requests/components/NoAccessPage';
import { canHandleRequests } from './features/requests/lib/texts';
import { SearchInsightsPage } from './features/searchInsights/components/SearchInsightsPage';
import { ChatsPage }        from './features/chats/components/ChatsPage';
import { BrandMonitoringPage } from './features/brandMonitoring/BrandMonitoringPage';
import { LearningPage }     from './features/learning/components/LearningPage';
import { LearningPathEditor } from './features/learning/components/LearningPathEditor';
import { LearningPlayer }     from './features/learning/components/LearningPlayer';
import { SearchBar }        from './features/search/components/SearchBar';
import { CommandPalette }   from './features/search/components/CommandPalette';
import { AppLayout }        from './shared/components/layout/AppLayout';
import { ImpersonateBanner } from './shared/components/ui/ImpersonateBanner';
import { NetworkErrorBanner } from './shared/components/ui/NetworkErrorBanner';
import { ToastContainer }   from './shared/components/ui/ToastContainer';
import { ProtectedRoute }   from './router/ProtectedRoute';
import { apiClient, ApiError } from './shared/lib/apiClient';
import {
  useAuthStore, selectIsLoggedIn, selectUserRole, selectOrganization,
} from './store/authStore';
import { canRunSetupWizard, canSeeScreen, hasModule } from './shared/lib/modules';
import { sectionAllowed } from './features/settings/components/SettingsPage';
import type { SettingsSection } from './features/settings/types';
import type { AuthSession }  from './features/auth/types';
import type { SearchResult } from './features/search/types';



type Screen =
  | 'dashboard'
  | 'knowledge'
  | 'article'
  | 'tree'
  | 'editor'
  | 'members'
  | 'analytics'
  | 'chats'
  | 'brand-monitoring'
  | 'settings'
  | 'trees'
  | 'tree-editor'
  | 'account'
  | 'faqs'
  | 'faq-editor'
  | 'learning'
  | 'learning-edit'
  | 'learning-play'
  | 'onboarding'
  | 'onboarding-project'
  | 'requests'
  | 'request'
  | 'searches';

type View =
  | { screen: 'dashboard' }
  | { screen: 'knowledge' }
  | { screen: 'article';  articleId: string; from: Screen; returnTo?: string }
  | { screen: 'tree';     treeId: string;    from: Screen }
  | { screen: 'editor';   articleId?: string; from: Screen; returnTo?: string }
  | { screen: 'members'  }
  | { screen: 'analytics' }
  | { screen: 'chats' }
  | { screen: 'brand-monitoring' }
  | { screen: 'settings'; section?: string  }
  | { screen: 'trees' }
  | { screen: 'tree-editor'; treeId: string }
  | { screen: 'account' }
  | { screen: 'faqs' }
  | { screen: 'faq-editor'; faqId?: string }
  | { screen: 'learning' }
  | { screen: 'learning-edit'; pathId: string }
  | { screen: 'learning-play'; moduleId: string }
  /** KD-56 : la file ; l'onglet et la page sont dans `?onglet=&page=`, lus par la page. */
  | { screen: 'requests' }
  | { screen: 'request'; requestId: string }
  | { screen: 'searches' }
  | { screen: 'onboarding' }
  /** `tab` null : l'étape en cours du projet (statut du parcours), choisie par la page. */
  | { screen: 'onboarding-project'; projectId: string; tab: ProjectTab | null; validationId?: string; knowledgeBase?: boolean };

/** Suffixe d'URL de chaque étape d'un projet d'onboarding (parcours cible, lot 1 « Socle »). */
const ONBOARDING_TAB_PATHS: Record<ProjectTab, string> = {
  documents: '/documents', cadrage: '/cadrage', audit: '/audit', plan: '/plan', relecture: '/relecture',
  // KD-20, parcours 1 : `/base` reste l'ancienne adresse de l'étape en cours.
  base: '/base-existante', publication: '/publication',
  // KD-20, lot 3a (parcours 3) : l'étape « Mises à jour » (lot 3b).
  mises_a_jour: '/mises-a-jour',
};

/** Maps URL pathname to a View. Returns null for unmapped paths. */
function pathToView(pathname: string, fallbackFrom: Screen): View | null {
  if (pathname === '/' || pathname === '')        return { screen: 'dashboard' };
  if (pathname === '/knowledge')                  return { screen: 'knowledge' };
  if (pathname === '/articles/new')               return { screen: 'editor', from: fallbackFrom };
  if (pathname === '/members')                    return { screen: 'members' };
  if (pathname === '/analytics')                  return { screen: 'analytics' };
  if (pathname === '/chats')                      return { screen: 'chats' };
  if (pathname === '/brand-monitoring')           return { screen: 'brand-monitoring' };
  // /audit reste un deep-link mais ouvre désormais la section Audit
  // dans /settings — la page standalone a été dépréciée.
  if (pathname === '/audit')                      return { screen: 'settings', section: 'audit' };
  if (pathname === '/learning')                   return { screen: 'learning' };
  const learningEditMatch = pathname.match(/^\/learning\/([^/]+)\/edit$/);
  if (learningEditMatch) return { screen: 'learning-edit', pathId: learningEditMatch[1] };
  const learningPlayMatch = pathname.match(/^\/learning\/play\/([^/]+)$/);
  if (learningPlayMatch) return { screen: 'learning-play', moduleId: learningPlayMatch[1] };
  if (pathname === '/settings')                   return { screen: 'settings' };
  if (pathname === '/account')                    return { screen: 'account' };
  // KD-56 : « Signalements » devient « Demandes » ; l'ancienne adresse y mène.
  if (pathname === '/reports' || pathname === '/demandes') return { screen: 'requests' };
  const requestMatch = pathname.match(/^\/demandes\/([^/]+)$/);
  if (requestMatch) return { screen: 'request', requestId: requestMatch[1] };
  if (pathname === '/searches')                   return { screen: 'searches' };
  if (pathname === '/trees')                      return { screen: 'trees' };
  if (pathname === '/faqs')                       return { screen: 'faqs' };
  if (pathname === '/faqs/new')                   return { screen: 'faq-editor' };
  if (pathname === '/onboarding')                 return { screen: 'onboarding' };
  // Version propre d'une base validée : un écran à part, sous l'onglet « Nouvelle base ».
  const knowledgeBaseMatch = pathname.match(/^\/onboarding\/projects\/([^/]+)\/base\/validee\/([^/]+)\/base-de-connaissance$/);
  if (knowledgeBaseMatch) {
    return { screen: 'onboarding-project', projectId: knowledgeBaseMatch[1], tab: 'relecture', validationId: knowledgeBaseMatch[2], knowledgeBase: true };
  }
  const validatedMatch = pathname.match(/^\/onboarding\/projects\/([^/]+)\/base\/validee\/([^/]+)$/);
  if (validatedMatch) return { screen: 'onboarding-project', projectId: validatedMatch[1], tab: 'relecture', validationId: validatedMatch[2] };
  // Sans suffixe : l'étape en cours. Anciennes adresses : `analyse` ouvre l'étape 3 (l'attente de
  // l'analyse), `base` l'étape en cours (le plan ou la relecture).
  const onboardingMatch = pathname.match(/^\/onboarding\/projects\/([^/]+)(?:\/(documents|cadrage|analyse|audit|base|base-existante|plan|relecture|publication|mises-a-jour))?$/);
  if (onboardingMatch) {
    const suffix = onboardingMatch[2];
    const tab: ProjectTab | null = suffix === 'analyse' ? 'audit'
      : suffix === undefined || suffix === 'base' ? null
      : suffix === 'base-existante' ? 'base'
      : suffix === 'mises-a-jour' ? 'mises_a_jour'
      : suffix as ProjectTab;
    return { screen: 'onboarding-project', projectId: onboardingMatch[1], tab };
  }

  const faqEditMatch = pathname.match(/^\/faqs\/([^/]+)\/edit$/);
  if (faqEditMatch) return { screen: 'faq-editor', faqId: faqEditMatch[1] };

  const editMatch = pathname.match(/^\/articles\/([^/]+)\/edit$/);
  if (editMatch) return { screen: 'editor', articleId: editMatch[1], from: 'article' };

  const articleMatch = pathname.match(/^\/articles\/([^/]+)$/);
  if (articleMatch) return { screen: 'article', articleId: articleMatch[1], from: fallbackFrom };

  // /trees/:id/edit AVANT /trees/:id (sinon le second matche aussi)
  const treeEditMatch = pathname.match(/^\/trees\/([^/]+)\/edit$/);
  if (treeEditMatch) return { screen: 'tree-editor', treeId: treeEditMatch[1] };

  const treeMatch = pathname.match(/^\/trees\/([^/]+)$/);
  if (treeMatch) return { screen: 'tree', treeId: treeMatch[1], from: fallbackFrom };

  return null;
}

/**
 * Paths gérés par les early-returns de l'App (rendu spécial, hors du
 * système de Views) : le bridge View→URL ne doit PAS les remplacer par
 * `/` quand `pathToView` retourne null, sinon on perd le query param
 * (`?token=…`) et l'utilisateur tombe sur LoginPage au lieu du flow
 * d'invitation / vérif email / privacy.
 */
function isSpecialPath(pathname: string, search: string): boolean {
  if (pathname === '/accept-invitation') return true;
  if (pathname === '/verify-email')      return true;
  if (pathname === '/privacy')           return true;
  if (pathname === '/oauth/consent')     return true;
  if (pathname === ZOHO_RETURN_PATH)     return true;
  if (search.includes('superadmin'))     return true;
  if (search.includes('api-docs'))       return true;
  return false;
}

/** Maps a View back to the canonical URL pathname. */
function viewToPath(view: View): string | null {
  switch (view.screen) {
    case 'dashboard':   return '/';
    case 'knowledge':   return '/knowledge';
    case 'article':     return `/articles/${view.articleId}`;
    case 'editor':      return view.articleId ? `/articles/${view.articleId}/edit` : '/articles/new';
    case 'tree':        return `/trees/${view.treeId}`;
    case 'tree-editor': return `/trees/${view.treeId}/edit`;
    case 'trees':       return '/trees';
    case 'members':     return '/members';
    case 'analytics':   return '/analytics';
    case 'chats':       return '/chats';
    case 'brand-monitoring': return '/brand-monitoring';
    case 'learning':      return '/learning';
    case 'learning-edit': return `/learning/${view.pathId}/edit`;
    case 'learning-play': return `/learning/play/${view.moduleId}`;
    // /audit garde son adresse : sans elle, un lien direct masqué réécrivait l'URL pendant le
    // retour à l'accueil, et les deux synchronisations se relançaient sans fin.
    case 'settings':    return view.section === 'audit' ? '/audit' : '/settings';
    case 'account':     return '/account';
    case 'requests':    return '/demandes';
    case 'request':     return `/demandes/${view.requestId}`;
    case 'searches':    return '/searches';
    case 'faqs':        return '/faqs';
    case 'faq-editor':  return view.faqId ? `/faqs/${view.faqId}/edit` : '/faqs/new';
    case 'onboarding':  return '/onboarding';
    case 'onboarding-project':
      return view.validationId
        ? `/onboarding/projects/${view.projectId}/base/validee/${view.validationId}${view.knowledgeBase ? '/base-de-connaissance' : ''}`
        : `/onboarding/projects/${view.projectId}${view.tab === null ? '' : ONBOARDING_TAB_PATHS[view.tab]}`;
    default:            return null;
  }
}

/**
 * Écrans réservés aux admins et managers, comme leurs routes côté back.
 * (Les écrans historiques ne sont pas gardés ici : voir S12.)
 */
const MANAGER_SCREENS: ReadonlySet<string> = new Set(['onboarding', 'onboarding-project', 'searches']);
/** KD-56 : un rôle qui ne modifie pas les articles voit « Vous n'avez pas accès à cette page. » (le back répond 403). */
const REQUEST_SCREENS: ReadonlySet<string> = new Set(['requests', 'request']);

function isScreenAllowed(org: Parameters<typeof canSeeScreen>[0], role: string | null, screen: string): boolean {
  if (!canSeeScreen(org, screen)) return false;
  return !MANAGER_SCREENS.has(screen) || role === 'admin' || role === 'manager';
}

/**
 * Écran d'accueil d'une organisation : le tableau de bord si elle a le module,
 * sinon les articles, sinon l'Onboarding, sinon Mon compte (toujours permis).
 */
function homeView(org: Parameters<typeof canSeeScreen>[0], role: string | null): View {
  if (isScreenAllowed(org, role, 'dashboard'))  return { screen: 'dashboard' };
  if (isScreenAllowed(org, role, 'knowledge'))  return { screen: 'knowledge' };
  if (isScreenAllowed(org, role, 'onboarding')) return { screen: 'onboarding' };
  return { screen: 'account' };
}

export function App() {


  const isLoggedIn        = useAuthStore(selectIsLoggedIn);
  const organization      = useAuthStore(selectOrganization);
  const setSession        = useAuthStore(s => s.setSession);
  const role              = useAuthStore(selectUserRole);
  const onboardingDone    = useAuthStore(s => s.onboardingDone);
  const setOnboardingDone = useAuthStore(s => s.setOnboardingDone);

  const location = useLocation();
  const navigate = useNavigate();

  // Initial view derived from URL — supports deep-linking on G1 routes.
  const [view, setView] = useState<View>(() => {
    return pathToView(location.pathname, 'dashboard') ?? { screen: 'dashboard' };
  });
  const [helpOpen, setHelpOpen] = useState(false);

  // URL → View : back/forward du navigateur, deep-link, paste d'URL
  useEffect(() => {
    const next = pathToView(location.pathname, view.screen as Screen);
    if (!next) return;
    // Si on cible déjà la même ressource (même screen + même id), on ne touche pas
    // au view actuel pour préserver le `from` posé par la nav interne.
    const sameTarget =
      next.screen === view.screen &&
      (next as { articleId?: string }).articleId === (view as { articleId?: string }).articleId &&
      (next as { treeId?: string }).treeId       === (view as { treeId?: string }).treeId &&
      (next as { faqId?: string }).faqId         === (view as { faqId?: string }).faqId &&
      (next as { projectId?: string }).projectId === (view as { projectId?: string }).projectId &&
      (next as { requestId?: string }).requestId === (view as { requestId?: string }).requestId &&
      (next as { tab?: string }).tab             === (view as { tab?: string }).tab;
    if (sameTarget) return;
    setView(next);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // View → URL : synchronise l'URL quand la navigation est faite via setView, et quand l'écran
  // devient permis (session ouverte depuis un lien : `/reports` → `/demandes`).
  const viewAllowed = isScreenAllowed(organization, role, view.screen);
  useEffect(() => {
    // Sur les paths spéciaux gérés par early-return (invitation, verify-email,
    // privacy…), on ne touche pas à l'URL — sinon on remplace `/accept-invitation
    // ?token=…` par `/` et le token est perdu.
    if (isSpecialPath(location.pathname, location.search)) return;
    // Écran refusé : l'effet d'aiguillage le remplace par l'accueil, qui réécrira l'adresse. Sans ce
    // garde, une adresse qui change de nom (`/reports` → `/demandes`) ferait des allers-retours.
    if (!viewAllowed) return;
    const expected = viewToPath(view);
    // Ancienne adresse de « Signalements » (liens des e-mails et des notifications) : remplacée, sans entrée d'historique.
    if (location.pathname === '/reports' && expected === '/demandes') {
      navigate(`/demandes${location.search}`, { replace: true });
      return;
    }
    if (expected && expected !== location.pathname) {
      navigate(expected);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, viewAllowed]);
  
  // Détection du token d'invitation dans l'URL
  const urlParams = new URLSearchParams(window.location.search);
  const invitationToken = urlParams.get('token');
  const isAcceptInvitation = !!invitationToken;

  // Bootstrap session depuis le cookie quand le store local n'a pas de session
  // (cas typique : nouvel onglet ouvert depuis l'extension Chrome qui démarre
  // sans rien en localStorage mais avec un cookie auth `.knowdesk.fr` valide).
  // On bloque le render initial pendant ce check pour éviter un flash de
  // LoginPage avant la rehydratation.
  const [bootValidated, setBootValidated] = useState(isLoggedIn);
  useEffect(() => {
    if (isLoggedIn) {
      setBootValidated(true);
      // Session déjà en localStorage : on relit /auth/me en arrière-plan pour
      // rafraîchir organization.enabledModules (un changement de modules prend
      // effet au prochain chargement). /auth/me ne renvoie pas `plan` : on
      // fusionne au lieu de remplacer.
      apiClient.get<{ user: AuthSession['user']; organization: Partial<AuthSession['organization']> }>('/auth/me')
        .then(data => {
          const current = useAuthStore.getState().session;
          if (!current || !data?.user || !data?.organization) return;
          setSession({
            ...current,
            user:         { ...current.user, ...data.user },
            organization: { ...current.organization, ...data.organization },
          });
        })
        .catch(() => { /* 401 : apiClient efface la session ; réseau : on garde l'état local */ });
      return;
    }
    let alive = true;
    apiClient.get<{ user: AuthSession['user']; organization: AuthSession['organization'] }>('/auth/me')
      .then(data => {
        if (!alive) return;
        if (data?.user && data?.organization) {
          setSession({ user: data.user, organization: data.organization });
        }
      })
      .catch(err => {
        // Cookie valide mais espace désactivé : l'écran de connexion le dit.
        if (alive && err instanceof ApiError && err.code === 'ORG_DISABLED') {
          useAuthStore.getState().endSession(err.message);
        }
        /* 401/réseau : on tombe sur LoginPage, comportement par défaut */
      })
      .finally(() => { if (alive) setBootValidated(true); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const needsOnboarding = isLoggedIn && role === 'admin' && !onboardingDone && canRunSetupWizard(organization);

  // Aiguillage filtré par les modules de l'organisation : un écran non permis
  // (lien direct, URL inconnue, retour arrière) est remplacé par l'accueil de
  // l'organisation. `shown` est rendu tout de suite, sans monter l'écran refusé
  // ni déclencher ses appels ; l'effet réaligne l'état et l'URL.
  // Un onglet des Paramètres masqué ouvert par lien direct (/audit) mène aussi à l'accueil.
  const allowed = isScreenAllowed(organization, role, view.screen)
    && (view.screen !== 'settings' || !view.section || sectionAllowed(organization, view.section as SettingsSection));
  const shown: View = allowed ? view : homeView(organization, role);
  useEffect(() => {
    if (isLoggedIn && !allowed) setView(homeView(organization, role));
  }, [isLoggedIn, allowed, organization, role]);

  const go = useCallback((v: View) => setView(v), []);

  // Retourne à l'écran précédent selon le contexte
  const goBack = useCallback(() => {
    // Ouvert depuis une demande (KD-58) : retour à la même adresse, onglet et page compris.
    if ((view.screen === 'article' || view.screen === 'editor') && view.returnTo) {
      navigate(view.returnTo);
      return;
    }
    if (
      view.screen === 'article' ||
      view.screen === 'tree'    ||
      view.screen === 'editor'
    ) {
      const from = view.from ?? 'dashboard';
      if (from === 'knowledge') go({ screen: 'knowledge' });
      else if (from === 'editor') go({ screen: 'knowledge' });
      else if (from === 'requests' || from === 'request') go({ screen: 'requests' });
      else go(homeView(organization, role));
    } else {
      go(homeView(organization, role));
    }
  }, [view, go, organization, role, navigate]);

  const handleSearchSelect = useCallback((result: SearchResult) => {
    if (result.type === 'tree') {
      go({ screen: 'tree', treeId: result.id, from: view.screen as Screen });
    } else {
      go({ screen: 'article', articleId: result.id, from: view.screen as Screen });
    }
  }, [go, view.screen]);

  const activeRoute = (
    shown.screen === 'trees' || shown.screen === 'tree-editor' || shown.screen === 'tree' ? 'trees' :
    shown.screen === 'faqs'  || shown.screen === 'faq-editor'  ? 'faqs' :
    shown.screen === 'account' ? 'account' :
    shown.screen === 'requests' || shown.screen === 'request' ? 'reports' :
    shown.screen === 'searches' ? 'searches' :
    shown.screen === 'knowledge' || shown.screen === 'article' || shown.screen === 'editor'
      ? 'knowledge'
    : shown.screen === 'members'   ? 'team'
    : shown.screen === 'analytics' ? 'analytics'
    : shown.screen === 'chats'     ? 'chats'
    : shown.screen === 'brand-monitoring' ? 'brand-monitoring'
    : shown.screen === 'learning' || shown.screen === 'learning-edit' || shown.screen === 'learning-play' ? 'learning'
    : shown.screen === 'settings'  ? 'settings'
    : shown.screen === 'onboarding' || shown.screen === 'onboarding-project' ? 'onboarding'
    : 'dashboard'
  ) as 'dashboard' | 'search' | 'knowledge' | 'faqs' | 'trees' | 'learning' | 'team' | 'analytics' | 'chats' | 'brand-monitoring' | 'settings' | 'account' | 'onboarding' | 'reports' | 'searches';

// Mode superadmin — accessible via ?superadmin dans l'URL
if (window.location.search.includes('superadmin')) {
  return <SuperadminApp />;
}
  if (window.location.search.includes('api-docs')) {
return <ApiDocsApp />;

}

// Confirmation d'email — accessible sans être connecté.
if (window.location.pathname === '/verify-email') {
  return <VerifyEmailPage />;
}

// Politique de confidentialité — page publique, requise par Chrome Web Store.
if (window.location.pathname === '/privacy') {
  return <PrivacyPage />;
}

// Page d'acceptation d'invitation — accessible sans être connecté
if (isAcceptInvitation && invitationToken) {
  return (
    <AcceptInvitationPage
      token={invitationToken}
      onSuccess={async () => {
        // Invalide tout cookie auth résiduel (cas typique : admin invité un
        // collègue, ouvre lui-même le lien en étant encore connecté). Sans ce
        // logout, le reload rebascule sur l'ancienne session via /auth/me.
        await useAuthStore.getState().logout();
        window.history.replaceState({}, '', '/');
        window.location.reload();
      }}
    />
  );
}


// Tant que le check session-via-cookie tourne, on évite de flasher la
// LoginPage : écran neutre minimal. ProtectedRoute fait quelque chose
// d'analogue sur les routes protégées, ici on couvre le boot global.
if (!isLoggedIn && !bootValidated) {
  return <div style={{ minHeight: '100vh' }} aria-busy="true" aria-label="Chargement de la session" />;
}

// Consentement OAuth du serveur MCP (`/oauth/consent?request=<id>`) : hors de la navigation de
// l'app ; sans session, la connexion d'abord, puis retour ici avec la même adresse (le chemin est
// spécial : l'adresse et son paramètre `request` ne sont jamais réécrits).
if (window.location.pathname === '/oauth/consent') {
  return isLoggedIn
    ? <><ImpersonateBanner /><ConsentPage /></>
    : <LoginPage onLoginSuccess={setSession} />;
}

// KD-82 : retour de Zoho (`/onboarding/zoho/retour?code=…&state=…`), hors de la navigation de l'app ;
// sans session, la connexion d'abord, puis retour ici avec la même adresse (chemin spécial).
if (location.pathname === ZOHO_RETURN_PATH) {
  return isLoggedIn
    ? <><ImpersonateBanner /><ZohoReturnPage /></>
    : <LoginPage onLoginSuccess={setSession} />;
}

if (!isLoggedIn) {
  return (
    <>
      <ImpersonateBanner />
      <LoginPage onLoginSuccess={setSession} />
    </>
  );
}
  if (needsOnboarding) return <OnboardingPage onComplete={setOnboardingDone} />;

  return (
    <>
      <ImpersonateBanner />
      <EmailVerificationBanner />
      <ProtectedRoute>
        <AppLayout
          onHelp={hasModule(organization, 'help') ? () => setHelpOpen(true) : undefined}
          activeRoute={activeRoute}
          onNavigate={route => {
            if (route === 'dashboard') go({ screen: 'dashboard' });
            if (route === 'knowledge') go({ screen: 'knowledge' });
            if (route === 'team')      go({ screen: 'members'   });
            if (route === 'analytics') go({ screen: 'analytics' });
            if (route === 'chats')     go({ screen: 'chats'     });
            if (route === 'brand-monitoring') go({ screen: 'brand-monitoring' });
            if (route === 'settings')  go({ screen: 'settings'  });
            if (route === 'trees')     go({ screen: 'trees'     });
            if (route === 'learning')  go({ screen: 'learning'  });
            if (route === 'faqs')      go({ screen: 'faqs'      });
            if (route === 'account')   go({ screen: 'account'   });
            if (route === 'reports')   go({ screen: 'requests'  });
            if (route === 'searches')  go({ screen: 'searches'  });
            if (route === 'onboarding') go({ screen: 'onboarding' });
          }}
          searchSlot={hasModule(organization, 'knowledge') ? <SearchBar onSelect={handleSearchSelect} /> : null}
          hideTopbar={shown.screen === 'onboarding-project'}
        >
          {shown.screen === 'dashboard' && (
            <DashboardPage
              onArticleClick={id => go({ screen: 'article', articleId: id, from: 'dashboard' })}
              onNewArticle={() => go({ screen: 'editor', from: 'dashboard' })}
            />
          )}
          {shown.screen === 'knowledge' && (
            <KnowledgePage
              onOpenArticle={id  => go({ screen: 'article', articleId: id, from: 'knowledge' })}
              onNewArticle={() => go({ screen: 'editor', from: 'knowledge' })}
            />
          )}
          {shown.screen === 'article' && (
            <ArticlePage
              key={shown.articleId}
              articleId={shown.articleId}
              onBack={goBack}
              onOpenArticle={id => go({ screen: 'article', articleId: id, from: shown.from })}
              onBackToList={() => go({ screen: 'knowledge' })}
              onEdit={id => go({ screen: 'editor', articleId: id, from: 'article' })}
            />
          )}
          {shown.screen === 'tree' && (
            <QuestionTreePage
              treeId={shown.treeId}
              onBack={goBack}
              onViewArticle={id => go({ screen: 'article', articleId: id, from: 'tree' })}
            />
          )}
          {shown.screen === 'editor' && (
            <ArticleEditor
              articleId={shown.articleId}
              onSaved={id => go({ screen: 'article', articleId: id, from: 'editor' })}
              onCancel={goBack}
            />
          )}
          {shown.screen === 'members'  && <MembersPage />}
          {shown.screen === 'faqs' && (
            <FaqsPage
              onNewFaq={() => go({ screen: 'faq-editor' })}
              onEditFaq={id => go({ screen: 'faq-editor', faqId: id })}
            />
          )}
          {shown.screen === 'faq-editor' && (
            // Une FAQ par éditeur : « Publier et passer au suivant » n'emporte rien de la précédente.
            <FaqEditor
              key={shown.faqId ?? 'new'}
              faqId={shown.faqId}
              onOpenFaq={id => go({ screen: 'faq-editor', faqId: id })}
              onSaved={() => go({ screen: 'faqs' })}
              onCancel={() => go({ screen: 'faqs' })}
            />
          )}
          {shown.screen === 'analytics' && (
            <AnalyticsPage
              onOpenArticle={id => go({ screen: 'article', articleId: id, from: 'analytics' })}
              onCreateFaq={question => {
                // Navigate vers /faqs/new?question=... — le bridge URL→View va
                // pousser screen='faq-editor', et FaqEditor lit le query param
                navigate(`/faqs/new?question=${encodeURIComponent(question)}`);
              }}
            />
          )}
          {shown.screen === 'settings' && (
            <SettingsPage initialSection={shown.section as any} />
          )}
          {shown.screen === 'chats' && <ChatsPage />}
          {shown.screen === 'brand-monitoring' && <BrandMonitoringPage />}
          {shown.screen === 'learning' && (
            <LearningPage
              onEditPath={id => go({ screen: 'learning-edit', pathId: id })}
              onOpenModule={moduleId => go({ screen: 'learning-play', moduleId })}
            />
          )}
          {shown.screen === 'learning-edit' && (
            <LearningPathEditor
              pathId={shown.pathId}
              onBack={() => go({ screen: 'learning' })}
            />
          )}
          {shown.screen === 'learning-play' && (
            <LearningPlayer
              moduleId={shown.moduleId}
              onBack={() => go({ screen: 'learning' })}
            />
          )}
          {shown.screen === 'trees' && (
  <TreesPage
    onOpenTree={id    => go({ screen: 'tree-editor', treeId: id })}
    onEditTree={id    => go({ screen: 'tree-editor', treeId: id })}
    onPreviewTree={id => go({ screen: 'tree',        treeId: id, from: 'trees' })}
  />
)}
{shown.screen === 'tree-editor' && (
  <TreeEditor
    treeId={shown.treeId}
    onBack={() => go({ screen: 'trees' })}
    onPreview={id => go({ screen: 'tree', treeId: id, from: 'tree-editor' })}
  />
)}
{shown.screen === 'account' && <AccountPage />}
{shown.screen === 'searches' && (
            <SearchInsightsPage
              onCreateFaq={hasModule(organization, 'faqs') ? question => navigate(`/faqs/new?question=${encodeURIComponent(question)}`) : undefined}
            />
          )}
{(shown.screen === 'requests' || shown.screen === 'request') && !canHandleRequests(role) && <NoAccessPage />}
{shown.screen === 'requests' && canHandleRequests(role) && (
            <RequestsPage onOpen={(id, search) => navigate(`/demandes/${id}${search}`)} />
          )}
{shown.screen === 'request' && canHandleRequests(role) && (
            <RequestPage
              key={shown.requestId}
              requestId={shown.requestId}
              onBack={search => navigate(`/demandes${search}`)}
              onOpenRequest={(id, search) => navigate(`/demandes/${id}${search}`)}
              onOpenArticle={id => go({ screen: 'article', articleId: id, from: 'request', returnTo: `${location.pathname}${location.search}` })}
              onEditArticle={id => go({ screen: 'editor', articleId: id, from: 'request', returnTo: `${location.pathname}${location.search}` })}
            />
          )}
{shown.screen === 'onboarding' && (
  <OnboardingHomePage
    onOpenProject={projectId => go({ screen: 'onboarding-project', projectId, tab: null })}
  />
)}
{shown.screen === 'onboarding-project' && (
  <OnboardingProjectPage
    projectId={shown.projectId}
    tab={shown.tab}
    validationId={shown.validationId ?? null}
    knowledgeBase={shown.knowledgeBase ?? false}
    onTabChange={tab => go({ screen: 'onboarding-project', projectId: shown.projectId, tab })}
    onOpenValidation={validationId => go({ screen: 'onboarding-project', projectId: shown.projectId, tab: 'relecture', validationId })}
    onOpenKnowledgeBase={validationId => go({ screen: 'onboarding-project', projectId: shown.projectId, tab: 'relecture', validationId, knowledgeBase: true })}
    onOpenKnowledge={() => go({ screen: 'knowledge' })}
    onBack={() => go({ screen: 'onboarding' })}
  />
)}
        </AppLayout>
      </ProtectedRoute>
      {helpOpen && hasModule(organization, 'help') && (
  <HelpPanel
    onClose={() => setHelpOpen(false)}
    currentScreen={shown.screen}
  />
)}

      <NetworkErrorBanner />
      {hasModule(organization, 'knowledge') && <CommandPalette />}
      <ToastContainer />
    </>
  );
}
