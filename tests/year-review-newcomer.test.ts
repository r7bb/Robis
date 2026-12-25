import { describe, expect, test } from 'bun:test';
import { longEnoughForReview } from '@robis/web/features/year-review/year-review-model.ts';

/**
 * The feed offers a year in review only to someone who was there for a good
 * part of it: an account made in the last weeks of the year, a visitor's
 * sandbox among them, has too little to look back on.
 */

const source = await Bun.file(
  new URL('../frontend/features/year-review/year-review-card.tsx', import.meta.url),
).text();

describe('a year in review for a newcomer', () => {
  test('made long before the year ends: offered', () => {
    expect(longEnoughForReview('2026-03-02T09:00:00Z', 2026)).toBe(true);
    expect(longEnoughForReview('2025-06-01T09:00:00Z', 2026)).toBe(true);
  });

  test('made in the year’s last weeks, or today: not offered', () => {
    expect(longEnoughForReview('2026-12-25T09:00:00Z', 2026)).toBe(false);
    expect(longEnoughForReview('2026-12-10T09:00:00Z', 2026)).toBe(false);
  });

  test('thirty days before the year ends is the line', () => {
    expect(longEnoughForReview('2026-12-01T00:00:00Z', 2026)).toBe(true);
    expect(longEnoughForReview('2026-12-02T00:00:00Z', 2026)).toBe(false);
  });

  test('looking back in January at a year begun after it: not offered', () => {
    expect(longEnoughForReview('2027-01-03T09:00:00Z', 2026)).toBe(false);
  });

  test('not known yet, as from an older kept answer: offered, as before', () => {
    expect(longEnoughForReview(null, 2026)).toBe(true);
  });

  test('the card asks it, with when the account was made', () => {
    expect(source).toContain('longEnoughForReview(');
    expect(source).toContain('createdAt');
  });
});
