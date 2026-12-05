import { describe, expect, test } from 'bun:test';
import { placeOfGap } from '@robis/web/features/board/drop-gap.ts';

/*
 * A drop between cards (a gap among all drawn, the dragged one included)
 * as a place among the others, which is what a move is written in.
 */

describe('placeOfGap', () => {
  test('from another column, the gap is the place', () => {
    expect(placeOfGap(-1, 0)).toBe(0);
    expect(placeOfGap(-1, 3)).toBe(3);
  });

  test('just above or just below itself, it stays put', () => {
    expect(placeOfGap(2, 2)).toBeNull();
    expect(placeOfGap(2, 3)).toBeNull();
  });

  test('dropped below the next card, it moves one place, not two', () => {
    // A, B, C with A dragged: the gap below B is gap 2, and A goes after B.
    expect(placeOfGap(0, 2)).toBe(1);
  });

  test('dropped higher up, the places above are unchanged', () => {
    expect(placeOfGap(3, 0)).toBe(0);
    expect(placeOfGap(3, 1)).toBe(1);
  });

  test('dropped at the very end of its own column', () => {
    // Four cards, the first dragged to below the last (gap 4): last of the others.
    expect(placeOfGap(0, 4)).toBe(3);
  });
});
