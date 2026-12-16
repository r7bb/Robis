import { describe, expect, test } from 'bun:test';
import { keptSearches, RECENT_MAX, withSearch } from '@robis/web/lib/recent-searches.ts';

describe('recent searches', () => {
  test('the newest first, each kept once whatever its case', () => {
    expect(withSearch(['login', 'Release notes'], 'release NOTES')).toEqual([
      'release NOTES',
      'login',
    ]);
  });

  test('spaces tidied, nothing typed changes nothing', () => {
    expect(withSearch([], '  safari   bug ')).toEqual(['safari bug']);
    expect(withSearch(['login'], '   ')).toEqual(['login']);
  });

  test('at most a few, the oldest let go', () => {
    const many = Array.from({ length: RECENT_MAX }, (_, at) => `query ${at}`);
    const next = withSearch(many, 'newest');
    expect(next).toHaveLength(RECENT_MAX);
    expect(next[0]).toBe('newest');
    expect(next).not.toContain(`query ${RECENT_MAX - 1}`);
  });
});

describe('keptSearches', () => {
  test('reads a kept list of searches', () => {
    expect(keptSearches(['roadmap', 'login bug'])).toEqual(['roadmap', 'login bug']);
  });

  test('passes over anything in it that is not a search', () => {
    expect(keptSearches(['roadmap', 7, null, { q: 'x' }, 'login bug'])).toEqual([
      'roadmap',
      'login bug',
    ]);
  });

  test('reads nothing from what is not a list', () => {
    expect(keptSearches(undefined)).toEqual([]);
    expect(keptSearches('roadmap')).toEqual([]);
  });

  test('keeps at most the most searches kept', () => {
    const many = Array.from({ length: RECENT_MAX + 3 }, (_, at) => `search ${at}`);
    expect(keptSearches(many)).toHaveLength(RECENT_MAX);
  });
});
