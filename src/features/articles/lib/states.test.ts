import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../shared/lib/fetchAllPages', () => ({ fetchAllPages: vi.fn() }));
import { fetchAllPages } from '../../../shared/lib/fetchAllPages';
import type { ArticleStatus } from '../types';
import { isEmptyHtml, isMissingTitle, matchesFilter, mayPublish, maySendToReview, missingSentence, tabCounts, toCompleteLabel } from './states';
import { candidatesAfter, ensureSequence, positionOf, saveSequence, setSequenceStatus } from './sequence';

const many = (n: number, status: ArticleStatus) => Array.from({ length: n }, () => ({ status }));

describe('États et onglets (KD-80)', () => {
  it('3 brouillons, 31 en relecture, 8 publiés : 42 / 3 / 31 / 0 / 8 ; les archivés ne comptent nulle part', () => {
    expect(tabCounts([...many(3, 'draft'), ...many(31, 'in_review'), ...many(8, 'published'), ...many(5, 'archived')]))
      .toEqual({ all: 42, draft: 3, in_review: 31, validated: 0, published: 8 });
    expect(matchesFilter({ status: 'archived' }, 'all')).toBe(false);
    expect(matchesFilter({ status: 'archived' }, 'archived')).toBe(true);
  });

  it('KD-72 : 39 articles dont 1 publié → 38 en relecture', () => {
    expect(tabCounts([...many(38, 'in_review'), ...many(1, 'published')])).toMatchObject({ all: 39, in_review: 38, published: 1 });
  });

  it('qui publie, qui envoie en relecture ; jamais un brouillon « [Correction] »', () => {
    const a = (status: ArticleStatus, isCorrection = false) => ({ status, mcpDraft: isCorrection ? { isCorrection } as never : null });
    for (const s of ['draft', 'in_review', 'validated'] as const) {
      expect([mayPublish('admin', a(s)), mayPublish('manager', a(s)), mayPublish('reviewer', a(s)), mayPublish('advisor', a(s))]).toEqual([true, true, false, false]);
      expect([maySendToReview('admin', a(s)), maySendToReview('reviewer', a(s)), maySendToReview('advisor', a(s))]).toEqual([s === 'draft', s === 'draft', false]);
      expect(mayPublish('admin', a(s, true))).toBe(false);
    }
    expect(maySendToReview('admin', a('draft', true))).toBe(false);
    for (const s of ['published', 'archived'] as const) expect(mayPublish('admin', a(s))).toBe(false);
  });

  it('textes de ce qui manque', () => {
    expect(missingSentence(['title', 'content'])).toBe('Il manque le titre et le contenu.');
    expect([toCompleteLabel(1), toCompleteLabel(2)]).toEqual(['1 info à compléter', '2 infos à compléter']);
    expect([isEmptyHtml('<p></p>'), isEmptyHtml('<p>&nbsp;<br></p>'), isEmptyHtml('<p>x</p>'), isEmptyHtml('<p><img src="a"></p>')]).toEqual([true, true, false, false]);
    expect([isMissingTitle(''), isMissingTitle(' Sans titre '), isMissingTitle('Sans titre de séjour')]).toEqual([true, true, false]);
  });
});

describe('Suite de « Publier et passer au suivant » (KD-74)', () => {
  beforeEach(() => { sessionStorage.clear(); vi.mocked(fetchAllPages).mockReset(); });

  it('position parmi les articles à publier, les brouillons à part ; publiés et archivés ignorés', () => {
    saveSequence([
      { id: 'a', status: 'in_review' }, { id: 'p', status: 'published' }, { id: 'd', status: 'draft' }, { id: 'b', status: 'validated' }, { id: 'c', status: 'in_review' },
    ]);
    expect(positionOf('b')).toEqual({ label: 'Article 2 sur 3', previous: 'a', next: 'c' });
    expect(positionOf('d')).toEqual({ label: 'Brouillon 1 sur 1', previous: null, next: null });
    expect(positionOf('p')).toBeNull();
  });

  it('publié, l\'article sort du compte ; annulé, il revient à sa place', () => {
    saveSequence([{ id: 'a', status: 'in_review' }, { id: 'b', status: 'in_review' }, { id: 'c', status: 'in_review' }]);
    setSequenceStatus('b', 'published');
    expect(positionOf('c')?.label).toBe('Article 2 sur 2');
    expect(candidatesAfter('b')).toEqual(['c', 'a']);
    setSequenceStatus('b', 'in_review');
    expect(positionOf('b')?.label).toBe('Article 2 sur 3');
  });

  it('au dernier restant : plus rien après', () => {
    saveSequence([{ id: 'a', status: 'in_review' }, { id: 'd', status: 'draft' }]);
    setSequenceStatus('a', 'published');
    expect(candidatesAfter('a')).toEqual([]);
  });

  it('lien direct : la suite est lue au back, le plus récent d\'abord', async () => {
    vi.mocked(fetchAllPages).mockImplementation(async (_p, q) => (q.get('status') === 'in_review'
      ? [{ id: 'r1', status: 'in_review', updated_at: '2026-12-10T00:00:00Z' }, { id: 'r2', status: 'in_review', updated_at: '2026-12-08T00:00:00Z' }]
      : [{ id: 'v', status: 'validated', updated_at: '2026-12-09T00:00:00Z' }]) as never);
    await ensureSequence({ id: 'v', status: 'validated' });
    expect(positionOf('v')).toEqual({ label: 'Article 2 sur 3', previous: 'r1', next: 'r2' });
    await ensureSequence({ id: 'r2', status: 'in_review' });
    expect(fetchAllPages).toHaveBeenCalledTimes(2);
  });
});
