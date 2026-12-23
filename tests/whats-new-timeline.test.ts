import { describe, expect, test } from 'bun:test';
import { AREAS } from '@robis/web/features/landing/changelog.ts';
import {
  AREA_TINT,
  groupByMonth,
  monthAnchor,
  monthLabel,
  opensDay,
} from '@robis/web/features/whats-new/timeline.ts';
import { TINTS } from '@robis/web/lib/tints.ts';

/** The list on What's new: months, newest first, a date printed once per day. */

const rows = [
  { title: 'c', date: '2026-12-02' },
  { title: 'b', date: '2026-12-02' },
  { title: 'a', date: '2026-11-30' },
];
const dateOf = (row: { date: string }) => row.date;

describe('months', () => {
  test('runs of one month, in the order given', () => {
    const groups = groupByMonth(rows, dateOf);
    expect(groups.map((group) => [group.key, group.label, group.items.length])).toEqual([
      ['2026-12', 'December 2026', 2],
      ['2026-11', 'November 2026', 1],
    ]);
  });

  test('the input is left as it was', () => {
    const before = JSON.stringify(rows);
    groupByMonth(rows, dateOf);
    expect(JSON.stringify(rows)).toBe(before);
  });

  test('an empty list has no months', () => {
    expect(groupByMonth([], dateOf)).toEqual([]);
  });

  test('labels and anchors', () => {
    expect(monthLabel('2026-01')).toBe('January 2026');
    expect(monthAnchor('2026-12')).toBe('month-2026-12');
  });
});

describe('a day’s first entry', () => {
  test('only the first of a run of one date opens the day', () => {
    expect(rows.map((_, index) => opensDay(rows, index, dateOf))).toEqual([true, false, true]);
  });
});

describe('area colours', () => {
  test('every area has a tint of the family, and no two share one', () => {
    const tints = AREAS.map((area) => AREA_TINT[area]);
    for (const tint of tints) expect(TINTS).toContain(tint);
    expect(new Set(tints).size).toBe(tints.length);
  });
});
