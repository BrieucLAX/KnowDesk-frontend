import type { Organization } from '../types';

/**
 * Modules activables par organisation (`organization.enabledModules`), miroir
 * de `src/shared/modules.ts` côté back.
 *
 * Le back renvoie 404 sur toute route d'un module absent : c'est lui qui ferme
 * l'accès. Le front masque la navigation, l'écran et les appels en arrière-plan
 * pour qu'une organisation de test (`{onboarding}` seul) ne voie ni n'appelle
 * rien d'autre.
 */
export const LEGACY_MODULES = [
  'dashboard',
  'knowledge',
  'faqs',
  'trees',
  'learning',
  'analytics',
  'chats',
  'chatbot',
  'ai_answer',
  'article_quality',
  'imports',
  'brand_monitoring',
  'notifications',
  'members',
  'api_keys',
  'help',
  'settings',
] as const;

export const ONBOARDING_MODULE = 'onboarding' as const;

/**
 * Serveur MCP (back, `docs/mcp.md`) : relier son chat (Claude, Le Chat) à la base. Jamais par
 * défaut : posé par organisation. Garde la section « Connecter à votre chat » de Mon compte.
 */
export const MCP_MODULE = 'mcp' as const;

/**
 * KD-20, lot 3a : le parcours 3 « Intégrer ma base et la mettre à jour avec mes documents ». Jamais
 * par défaut : posé à la main par le back (Test Alviva) ; il rend la troisième carte du choix du
 * parcours visible. Retiré à la livraison du lot 3b.
 */
export const BASE_DOCUMENTS_MODULE = 'parcours3' as const;
/**
 * KD-20 : la carte 3 du choix du parcours n'était visible qu'avec le module `parcours3`. Validé par
 * le porteur le 11/12 : le module est retiré, la carte 3 et le bandeau du parcours 2 (KD-32) valent
 * pour toutes les organisations (même constante du back, `JOURNEY_3_BEHIND_MODULE`).
 */
export const JOURNEY_3_BEHIND_MODULE = false;

/**
 * Modules dérivés (séquence 1 du masquage, 2026-11-15), donnés par le back à toute organisation
 * qui a le module source, sauf s'ils sont dans la liste globale `DISABLED_MODULES` :
 * `kbscore` (score de la base, depuis `knowledge`), `analytics_collect` (collecte des vues, depuis
 * `analytics`), `audit` (écran du journal, depuis `settings`), `search_insights` (KD-47 : compteurs
 * des recherches, rattachés à aucune personne, et écran « Recherches », depuis `knowledge`, indépendant d'`analytics`).
 */
export const DERIVED_MODULES = {
  kbscore:           'knowledge',
  analytics_collect: 'analytics',
  audit:             'settings',
  search_insights:   'knowledge',
} as const;

export type ModuleName =
  | typeof LEGACY_MODULES[number] | typeof ONBOARDING_MODULE | typeof MCP_MODULE | typeof BASE_DOCUMENTS_MODULE
  | keyof typeof DERIVED_MODULES;

/** Modules d'une organisation historique sans `enabledModules` : tout, modules dérivés compris. */
const FALLBACK_MODULES: readonly string[] = [...LEGACY_MODULES, ...Object.keys(DERIVED_MODULES)];

/**
 * Vrai si l'organisation a le module. Sans `enabledModules` (session gardée
 * dans le navigateur avant que le back ne l'expose), l'organisation est
 * considérée comme historique : elle garde tout, sauf `onboarding`.
 */
export function hasModule(org: Pick<Organization, 'enabledModules'> | null | undefined, module: ModuleName): boolean {
  if (!org) return false;
  const modules: readonly string[] = org.enabledModules ?? FALLBACK_MODULES;
  return modules.includes(module);
}

/** Organisation de test : celles qui ont le module onboarding. */
export function isTestOrganization(org: Pick<Organization, 'enabledModules'> | null | undefined): boolean {
  return hasModule(org, ONBOARDING_MODULE);
}

/**
 * Module requis par chaque écran de l'aiguillage d'`App.tsx`. `null` : écran
 * toujours accessible à un utilisateur connecté.
 */
export const SCREEN_MODULES: Record<string, ModuleName | null> = {
  'dashboard':        'dashboard',
  'knowledge':        'knowledge',
  'article':          'knowledge',
  'editor':           'knowledge',
  'tree':             'trees',
  'trees':            'trees',
  'tree-editor':      'trees',
  'faqs':             'faqs',
  'faq-editor':       'faqs',
  'learning':         'learning',
  'learning-edit':    'learning',
  'learning-play':    'learning',
  'analytics':        'analytics',
  'chats':            'chats',
  'brand-monitoring': 'brand_monitoring',
  'members':          'members',
  'settings':         'settings',
  'onboarding':         ONBOARDING_MODULE,
  'onboarding-project': ONBOARDING_MODULE,
  // KD-56 : la file des demandes et le détail (`/demandes`, ancienne adresse `/reports`).
  'requests':         'knowledge',
  'request':          'knowledge',
  'searches':         'search_insights',
  'account':          null,
};

/** Vrai si l'écran est permis ; un écran inconnu de la table est refusé. */
export function canSeeScreen(org: Pick<Organization, 'enabledModules'> | null | undefined, screen: string): boolean {
  if (!(screen in SCREEN_MODULES)) return false;
  const module = SCREEN_MODULES[screen];
  return module === null || hasModule(org, module);
}

/**
 * L'assistant de configuration historique (`features/onboarding/`) invite des
 * membres et crée une catégorie : il n'a de sens qu'avec ces deux modules.
 */
export function canRunSetupWizard(org: Pick<Organization, 'enabledModules'> | null | undefined): boolean {
  return hasModule(org, 'members') && hasModule(org, 'knowledge');
}

/**
 * Module de l'écran vers lequel pointe un lien interne (liste « Démarrer avec KnowDesk », etc.) ;
 * `null` : lien toujours permis. Sert à retirer un lien vers une fonction masquée.
 */
const PATH_MODULES: Array<[RegExp, ModuleName]> = [
  [/^\/(faqs)(\/|$|\?)/,                 'faqs'],
  [/^\/(trees)(\/|$|\?)/,                'trees'],
  [/^\/(learning)(\/|$|\?)/,             'learning'],
  [/^\/(analytics)(\/|$|\?)/,            'analytics'],
  [/^\/(searches)(\/|$|\?)/,             'search_insights'],
  [/^\/(chats)(\/|$|\?)/,                'chats'],
  [/^\/(brand-monitoring)(\/|$|\?)/,     'brand_monitoring'],
  [/^\/(onboarding)(\/|$|\?)/,           ONBOARDING_MODULE],
  [/^\/(team|members|settings\/members)(\/|$|\?)/, 'members'],
  [/^\/(audit)(\/|$|\?)/,                'audit'],
];

export function linkAllowed(org: Pick<Organization, 'enabledModules'> | null | undefined, href: string): boolean {
  const entry = PATH_MODULES.find(([re]) => re.test(href));
  return !entry || hasModule(org, entry[1]);
}
