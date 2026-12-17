import type { EndingTallies, PublicationResult } from '../../onboardingProjects/lib/ending';

/**
 * Le résultat de « Les publier maintenant » (KD-79), porté de l'onboarding à la page Articles, qui le dit
 * une seule fois. En mémoire : recharger la page l'oublie, l'écran du projet le redit.
 */
export interface OnboardingResult extends PublicationResult { tally: EndingTallies | null }
let pending: OnboardingResult | null = null;
export const onboardingResult = {
  set(r: OnboardingResult): void { pending = r; },
  peek: (): OnboardingResult | null => pending,
  clear(): void { pending = null; },
};
