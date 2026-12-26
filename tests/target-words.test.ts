import { describe, expect, test } from 'bun:test';
import { targetChip, targetLine } from '@robis/web/lib/target-words.ts';

const by = new Date('2026-12-02T09:00:00Z');
const at = (iso: string) => new Date(iso);

describe('resolve target words', () => {
  test('near: the time left, short, and the rule in full on hover', () => {
    const chip = targetChip({ state: 'near', by, hours: 24 }, 'HIGH', at('2026-12-02T06:00:00Z'));
    expect(chip.text).toBe('Target in 3h');
    expect(chip.title).toMatch(
      /^Resolve by .+: high priority issues here are resolved within a day$/,
    );
    expect(
      targetChip({ state: 'near', by, hours: 4 }, 'URGENT', at('2026-12-02T08:35:00Z')).text,
    ).toBe('Target in 25m');
  });

  test('past: said plainly', () => {
    const chip = targetChip({ state: 'past', by, hours: 4 }, 'URGENT', at('2026-12-03T00:00:00Z'));
    expect(chip.text).toBe('Past target');
    expect(chip.title).toMatch(
      /^Past its target of .+: urgent issues here are resolved within 4 hours$/,
    );
  });

  test('the issue page says when, and how far past', () => {
    expect(targetLine(by, at('2026-12-01T00:00:00Z'))).toMatch(/^Resolve by /);
    expect(targetLine(by, at('2026-12-02T09:20:00Z'))).toMatch(/, just now$/);
    expect(targetLine(by, at('2026-12-02T12:00:00Z'))).toMatch(/, by 3 hours$/);
    expect(targetLine(by, at('2026-12-02T10:00:00Z'))).toMatch(/, by 1 hour$/);
    expect(targetLine(by, at('2026-12-06T09:00:00Z'))).toMatch(/, by 4 days$/);
  });
});
