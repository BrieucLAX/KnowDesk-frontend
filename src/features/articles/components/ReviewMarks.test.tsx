import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ArticleMarks } from './ReviewMarks';
import { timelineText } from './ArticleTimeline';
import { stateLine } from '../../faqs/components/FaqHistoryPanel';

/** KD-79 : « Non vérifié » pendant l'onboarding, et sa trace inverse, « Vérifié par … ». */
const review = { inReview: true, signal: 'non_relu' as const, replaced: false, comments: 0 };
const shown = () => screen.queryByText('Non vérifié') !== null;

describe('repère « Non vérifié »', () => {
  it.each([
    ['article en relecture, pas vérifié', { status: 'in_review' as const, review, missing: [] }, true],
    ['FAQ en relecture, pas vérifiée', { status: 'in_review' as const, unverified: true, missing: [] }, true],
    ['vide : le repère « Vide » suffit', { status: 'in_review' as const, review, missing: ['content' as const] }, false],
    ['validé', { status: 'validated' as const, review, missing: [] }, false],
    ['publié', { status: 'published' as const, unverified: true, missing: [] }, false],
    ['vérifié', { status: 'in_review' as const, review: { ...review, signal: null }, missing: [] }, false],
  ])('%s', (_, props, expected) => {
    render(<ArticleMarks {...props} toCompleteCount={0} />);
    expect(shown()).toBe(expected);
  });

  it('historique : « Vérifié par Nadia R., pendant l\'onboarding »', () => {
    const e = { id: '1', at: '2026-12-17T10:00:00Z', by: 'Nadia R.', type: 'verified' as const, withoutValidation: false, republished: false, reason: null };
    expect(timelineText(e)).toBe('Vérifié par Nadia R., pendant l\'onboarding');
    expect(stateLine(e).text).toBe('a vérifié la FAQ, pendant l\'onboarding');
  });
});
