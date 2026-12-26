import { describe, expect, test } from 'bun:test';
import { JITTER_PX, NEAR_TOP_PX, nextCompact } from '@robis/web/lib/tab-compact.ts';

/** The phone's tab bar shrinking as you read down, and coming back as you head up. */

describe('the tab bar on scroll', () => {
  test('shrinks reading down, and is full size again heading back up', () => {
    expect(nextCompact(false, 200, 260)).toBe(true);
    expect(nextCompact(true, 260, 200)).toBe(false);
  });

  test('is always full size near the top', () => {
    expect(nextCompact(true, NEAR_TOP_PX + 40, NEAR_TOP_PX)).toBe(false);
    expect(nextCompact(false, 0, NEAR_TOP_PX)).toBe(false);
  });

  test('leaves a small movement either way alone', () => {
    expect(nextCompact(true, 300, 300 - (JITTER_PX - 1))).toBe(true);
    expect(nextCompact(false, 300, 300 + (JITTER_PX - 1))).toBe(false);
  });
});
