import { describe, expect, test } from 'bun:test';
import { scrollToShowTab } from '@robis/web/lib/page-tabs.ts';

/**
 * A row of page tabs wider than a phone scrolls sideways; the tab showing
 * is brought into view when the page opens, so you can see where you are.
 */

describe('scrollToShowTab', () => {
  test('a tab already in view leaves the row where it is', () => {
    expect(scrollToShowTab({ scrollLeft: 0, width: 390 }, { left: 100, width: 80 })).toBeNull();
  });

  test('a tab past the right edge is brought in, with a little room after it', () => {
    // A row 390 wide, the Attendance tab at 420 to 530.
    expect(scrollToShowTab({ scrollLeft: 0, width: 390 }, { left: 420, width: 110 })).toBe(164);
  });

  test('a tab before the left edge is brought in, with a little room before it', () => {
    expect(scrollToShowTab({ scrollLeft: 300, width: 390 }, { left: 100, width: 80 })).toBe(76);
  });

  test('never scrolls before the start', () => {
    expect(scrollToShowTab({ scrollLeft: 50, width: 390 }, { left: 10, width: 80 })).toBe(0);
  });
});
