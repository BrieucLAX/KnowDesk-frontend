import type { UserRole } from '../../../shared/types';
import { canPublishArticles, isUnpublished } from '../../articles/lib/states';
import type { FaqStatus } from '../types';

/** Qui modifie une FAQ : administrateur et responsable, toutes ; relecteur, celles qui ne sont pas publiées. Le back refuse le reste. */
export const mayEditFaq = (role: UserRole | null | undefined, faq: { status: FaqStatus }): boolean =>
  canPublishArticles(role) || (role === 'reviewer' && isUnpublished(faq.status));
