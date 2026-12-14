import type { UserRole } from '../../../shared/types';

export type MemberStatus = 'active' | 'invited' | 'expired' | 'disabled';

/** KD-56, décision 2 : équipe du membre dans l'organisation. */
export type MemberTeam = 'qualite' | 'formation' | 'service_client';
export const TEAM_LABEL: Record<MemberTeam, string> = { qualite: 'Qualité', formation: 'Formation', service_client: 'Service client' };

export interface Member {
  id:         string;
  firstName:  string;
  lastName:   string;
  email:      string;
  role:       UserRole;
  status:     MemberStatus;
  joinedAt?:  string;   // ISO — undefined when still invited
  invitedAt:  string;   // ISO
  avatarUrl?: string;
  /** null : aucune équipe ; absent : back d'avant la migration 88 (colonne cachée). */
  team?:      MemberTeam | null;
}

export interface InviteFormState {
  email: string;
  role:  UserRole;
}

export interface InviteFormErrors {
  email?: string;
  role?:  string;
}

export type MemberAction =
  | { type: 'change_role';  memberId: string; newRole: UserRole }
  | { type: 'disable';      memberId: string }
  | { type: 'resend';       memberId: string }
  | { type: 'reinstate';    memberId: string };
