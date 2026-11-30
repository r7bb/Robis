import { describe, expect, test } from 'bun:test';
import { decidedWords, waitWords } from '@robis/web/features/insights/triage-insight-model.ts';

/** Triage on Insights, in words. */

describe('a wait, said roughly', () => {
  test('hours under a day, then days', () => {
    expect(waitWords(0.4)).toBe('under an hour');
    expect(waitWords(1.2)).toBe('1 hour');
    expect(waitWords(5)).toBe('5 hours');
    expect(waitWords(30)).toBe('1 day');
    expect(waitWords(80)).toBe('3 days');
  });
});

describe('what was decided', () => {
  test('each kind there was, and nothing for none', () => {
    expect(decidedWords({ accepted: 4, declined: 1, copies: 2 })).toBe(
      '4 accepted, 1 declined, 2 copies',
    );
    expect(decidedWords({ accepted: 0, declined: 0, copies: 1 })).toBe('1 copy');
    expect(decidedWords({ accepted: 0, declined: 0, copies: 0 })).toBe('Nothing decided yet');
  });
});
