import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { FaqDetail } from '../types';

const state = vi.hoisted(() => ({ faq: null as FaqDetail | null }));
vi.mock('../hooks/useFaq', () => ({
  useFaq: () => ({ faq: state.faq, loading: false, saving: false, create: vi.fn(), update: vi.fn(), setTags: vi.fn(), reload: vi.fn() }),
}));
vi.mock('../../../shared/lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  apiClient: { get: vi.fn(async () => []) },
}));
vi.mock('../../editor/components/RichTextEditor', () => ({
  RichTextEditor: ({ value, toolbar }: { value: string; toolbar?: string }) => <div data-testid="rte" data-toolbar={toolbar}>{value}</div>,
}));

import { FaqEditor } from './FaqEditor';
import { useAuthStore } from '../../../store/authStore';

const faq = (extra: Partial<FaqDetail>): FaqDetail => ({
  id: 'f1', question: 'Comment ouvrir un abonnement ?', answer: 'Depuis l\'espace client.', status: 'draft', visibility: 'internal',
  category_id: null, category_name: null, linked_article_id: null, position: 1, views: 0, views_30d: 0, helpful_yes: 0, helpful_no: 0,
  last_reviewed_at: null, updated_at: '2026-12-10T10:00:00Z', tags: [], created_by: null, created_at: '2026-12-10T10:00:00Z',
  ...extra,
});

/** KD-20 (retours du 10/12, Q1 b) : la réponse d'une FAQ importée se modifie en gardant sa mise en forme. */
describe('Éditeur de FAQ', () => {
  beforeEach(() => {
    state.faq = null;
    useAuthStore.setState({
      session: {
        user: { id: 'u1', email: 'a@fixtures.local', role: 'admin', onboardingDone: true, emailVerified: true },
        organization: { id: 'o1', name: 'Org', slug: 'org', plan: 'free', enabledModules: ['knowledge', 'faqs'] },
      }, isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null,
    });
  });

  it('une FAQ en texte garde la zone de texte, comme avant', () => {
    state.faq = faq({});
    render(<MemoryRouter><FaqEditor faqId="f1" onSaved={() => {}} onCancel={() => {}} /></MemoryRouter>);
    expect(screen.getByRole('textbox', { name: /Réponse/ })).toHaveValue('Depuis l\'espace client.');
    expect(screen.queryByTestId('rte')).not.toBeInTheDocument();
  });

  it('une FAQ importée en HTML s\'édite avec mise en forme, sans encadré « Réservé aux conseillers »', () => {
    state.faq = faq({ answer: '<p><strong>Depuis</strong> l\'espace client.</p>', answer_format: 'html' });
    render(<MemoryRouter><FaqEditor faqId="f1" onSaved={() => {}} onCancel={() => {}} /></MemoryRouter>);
    expect(screen.getByTestId('rte')).toHaveAttribute('data-toolbar', 'faq');
    expect(screen.queryByRole('textbox', { name: /Réponse/ })).not.toBeInTheDocument();
  });
});
