import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemberRow } from './MemberRow';
import type { Member } from '../types';

const reviewer: Member = {
  id: 'm1', firstName: 'Lou', lastName: 'Relit', email: 'lou@exemple.fr', role: 'reviewer',
  status: 'active', invitedAt: '2026-11-29T10:00:00Z', joinedAt: '2026-11-29T10:00:00Z',
};

const row = (member: Member, currentUserId = 'moi') => render(
  <table><tbody>
    <MemberRow member={member} isMutating={false} currentUserId={currentUserId}
      onChangeRole={vi.fn()} onDisable={vi.fn()} onReactivate={vi.fn()} onResend={vi.fn()} />
  </tbody></table>,
);

describe('MemberRow : rôle relecteur (lot 5b, US 6.2)', () => {
  it('le sélecteur propose « Relecteur » et le montre pour un relecteur', () => {
    row(reviewer);
    const select = screen.getByRole('combobox', { name: 'Rôle de Lou' }) as HTMLSelectElement;
    expect(select.value).toBe('reviewer');
    expect(screen.getByRole('option', { name: 'Relecteur' })).toBeTruthy();
  });

  it('le libellé fixe dit « Relecteur »', () => {
    row(reviewer, 'm1');
    expect(screen.getByText('Relecteur')).toBeTruthy();
  });
});
