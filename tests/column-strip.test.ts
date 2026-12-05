import { describe, expect, test } from 'bun:test';
import { columnAt, scrollFor } from '@robis/web/features/board/column-strip.ts';

/*
 * A board's columns on a phone sit in a strip that scrolls a column at a
 * time: which column is in view, and where to scroll to show one.
 */

const STEP = 343;

describe('columnAt', () => {
  test('at the start, the first column', () => {
    expect(columnAt(0, STEP, 4)).toBe(0);
  });

  test('scrolled a column along, the second', () => {
    expect(columnAt(STEP, STEP, 4)).toBe(1);
  });

  test('more than half way to the next, the next', () => {
    expect(columnAt(STEP * 1.6, STEP, 4)).toBe(2);
    expect(columnAt(STEP * 1.4, STEP, 4)).toBe(1);
  });

  test('never past the last, however far it overscrolls', () => {
    expect(columnAt(STEP * 9, STEP, 4)).toBe(3);
    expect(columnAt(-40, STEP, 4)).toBe(0);
  });

  test('a strip not yet measured shows the first', () => {
    expect(columnAt(100, 0, 4)).toBe(0);
  });
});

describe('scrollFor', () => {
  test('a column is a step further along than the one before', () => {
    expect(scrollFor(0, STEP)).toBe(0);
    expect(scrollFor(2, STEP)).toBe(STEP * 2);
  });
});
