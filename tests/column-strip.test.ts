import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  columnAt,
  columnHeadClass,
  columnScrollTarget,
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

describe('the arrows at a wide board’s edge (UI review 2, finding C)', () => {
  // Four columns, the second one empty and narrow beside the chat.
  const STARTS = [0, 230, 394, 624];

  test('forward goes to the start of the next column past the left edge', () => {
    expect(columnScrollTarget(STARTS, 0, true)).toBe(230);
    expect(columnScrollTarget(STARTS, 230, true)).toBe(394);
    expect(columnScrollTarget(STARTS, 300, true)).toBe(394);
  });

  test('back goes to the start of the column before the one at the left edge', () => {
    expect(columnScrollTarget(STARTS, 394, false)).toBe(230);
    expect(columnScrollTarget(STARTS, 300, false)).toBe(230);
    expect(columnScrollTarget(STARTS, 230, false)).toBe(0);
  });

  test('a pixel or two of rounding is not another column', () => {
    expect(columnScrollTarget(STARTS, 229, true)).toBe(394);
    expect(columnScrollTarget(STARTS, 231, false)).toBe(0);
  });

  test('at either end it stays where it is', () => {
    expect(columnScrollTarget(STARTS, 700, true)).toBe(700);
    expect(columnScrollTarget(STARTS, 0, false)).toBe(0);
    expect(columnScrollTarget([], 120, true)).toBe(120);
  });

  const arrows = readFileSync(
    join(import.meta.dir, '../frontend/features/board/column-arrows.tsx'),
    'utf8',
  );
  const board = readFileSync(
    join(import.meta.dir, '../frontend/features/board/project-board.tsx'),
    'utf8',
  );

  test('each shows only while its edge has more, from the board’s own scroll, never the window’s', () => {
    expect(arrows).toContain('{edges.left ? (');
    expect(arrows).toContain('{edges.right ? (');
    expect(board).toContain('<ColumnArrows strip={strip} edges={stripEdges} />');
    expect(board).toContain('onScroll={stripEdges.measure}');
    expect(arrows).not.toMatch(/window\.(addEventListener|onscroll|scroll)/);
  });

  test('are named for voice control and screen readers, though out of the tab order', () => {
    expect(arrows).toContain('aria-label={label}');
    expect(arrows).not.toContain('aria-hidden');
    expect(arrows).toContain('tabIndex={-1}');
  });

  test('glides a column along, unless less motion is asked for', () => {
    expect(arrows).toContain("matchMedia('(prefers-reduced-motion: reduce)')");
    expect(arrows).toContain("behavior: still ? 'auto' : 'smooth'");
  });

  test('wider than a phone only, where the column tabs do this instead', () => {
    expect(arrows).toMatch(/hidden [^']*md:flex/);
  });
});
