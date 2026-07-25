import { describe, it, expect } from 'vitest';
import { matchScore, rankBy } from './commandMatch';

describe('matchScore', () => {
  it('returns a score for an exact match', () => {
    expect(matchScore('import', 'import')).toBeGreaterThan(0);
  });

  it('returns 0 when the query is not a subsequence', () => {
    expect(matchScore('import', 'xyz')).toBe(0);
  });

  it('matches a subsequence spread across the text', () => {
    expect(matchScore('Virtual Folders', 'vf')).toBeGreaterThan(0);
  });

  it('is case insensitive', () => {
    expect(matchScore('Import', 'IMPORT')).toBeGreaterThan(0);
  });

  it('scores a prefix match above a mid-word match', () => {
    expect(matchScore('import', 'imp')).toBeGreaterThan(matchScore('reimport', 'imp'));
  });

  it('scores a word-boundary match above a mid-word match', () => {
    expect(matchScore('Alias Replace', 'ar')).toBeGreaterThan(matchScore('backward', 'ar'));
  });

  it('scores contiguous runs above scattered ones', () => {
    expect(matchScore('abcdef', 'abc')).toBeGreaterThan(matchScore('axbxcx', 'abc'));
  });

  it('treats an empty query as a neutral match', () => {
    expect(matchScore('anything', '')).toBeGreaterThan(0);
  });
});

describe('rankBy', () => {
  const items = [
    { id: 'import', label: 'Import datapoints' },
    { id: 'export', label: 'Export list' },
    { id: 'optimize', label: 'Optimize metadata' },
  ];

  it('returns every item for an empty query, order preserved', () => {
    expect(rankBy(items, '', (i) => i.label).map((i) => i.id))
      .toEqual(['import', 'export', 'optimize']);
  });

  it('drops non-matching items', () => {
    expect(rankBy(items, 'zzz', (i) => i.label)).toEqual([]);
  });

  it('sorts the best match first', () => {
    expect(rankBy(items, 'opt', (i) => i.label)[0].id).toBe('optimize');
  });
});
