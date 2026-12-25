import { describe, expect, test } from 'bun:test';
import {
  columnAt,
  columnHeadClass,
  scrollFor,
  showsColumnJump,
} from '@robis/web/features/board/column-strip.ts';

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

describe('a column’s heading on a phone', () => {
  test('left to the tabs above when they show, kept for screen readers', () => {
    expect(columnHeadClass({ columns: 4, limited: false })).toContain(
      '[@media(max-width:767px)]:sr-only',
    );
  });

  test('shown with a single column, where no tabs show', () => {
    expect(columnHeadClass({ columns: 1, limited: false })).not.toContain('sr-only');
  });

  test('shown with a limit, which the tabs do not carry', () => {
    expect(columnHeadClass({ columns: 4, limited: true })).not.toContain('sr-only');
  });

  test('the tabs show from two columns', () => {
    expect(showsColumnJump(1)).toBe(false);
    expect(showsColumnJump(2)).toBe(true);
  });
});
