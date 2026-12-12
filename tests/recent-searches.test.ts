import { describe, expect, test } from 'bun:test';
import { RECENT_MAX, withSearch } from '@robis/web/lib/recent-searches.ts';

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
