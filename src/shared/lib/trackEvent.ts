import { apiClient } from './apiClient';
import { hasModule } from './modules';
import { useAuthStore } from '../../store/authStore';

/**
 * Envoie un événement d'analytics au backend en mode fire-and-forget.
 * N'attend pas la réponse, ignore silencieusement les erreurs — un
 * échec de tracking ne doit jamais casser l'UX.
 */
export function trackEvent(
  type: string,
  opts?: { targetType?: string; targetId?: string; payload?: Record<string, unknown> },
): void {
  // Même règle que le back (404 sinon) : une consultation d'article est gardée dès que l'organisation a
  // la base de connaissance (KD-36) ; les autres événements demandent le module de collecte.
  const organization = useAuthStore.getState().session?.organization;
  if (!hasModule(organization, type === 'article.view' ? 'knowledge' : 'analytics_collect')) return;
  apiClient.post('/events', { type, ...opts }).catch(() => { /* ignore */ });
}
