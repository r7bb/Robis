import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A tile in the team's week reads as a phrase, number first: "1 document
 * changed", not "document changed 1". The term still comes before its
 * value in the list's markup, as a description list needs.
 */
const week = readFileSync(join(import.meta.dir, '../frontend/features/feed/team-week.tsx'), 'utf8');

describe('a tile in the team’s week', () => {
  test('shows the number above its words', () => {
    expect(week).toContain('className="flex flex-col-reverse rounded-lg bg-surface px-3 py-2"');
  });

  test('keeps the words before the number in the markup', () => {
    expect(week.indexOf('<dt')).toBeGreaterThan(-1);
    expect(week.indexOf('<dt')).toBeLessThan(week.indexOf('<dd'));
  });
});
