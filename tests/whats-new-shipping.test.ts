import { describe, expect, test } from 'bun:test';
import { CHANGELOG } from '@robis/web/features/landing/changelog.ts';
import {
  areaCounts,
  daysBetween,
  levelOf,
  localDay,
  longDate,
  SHIPPING_WEEKS,
  shippedAgo,
  shippingStats,
  shippingWeeks,
  shortDate,
} from '@robis/web/features/whats-new/shipping.ts';

/**
 * The shipping grid and figures on What's new: every number comes from the
 * changelog's dates, so these hold the arithmetic rather than any value.
 */

const entries = [
  { title: 'Newest', date: '2026-12-23' },
  { title: 'Also that day', date: '2026-12-23' },
  { title: 'Day before', date: '2026-12-22' },
  { title: 'Two before', date: '2026-12-21' },
  { title: 'A gap', date: '2026-12-17' },
  { title: 'Oldest', date: '2026-12-01' },
];

describe('the shipping grid', () => {
  test('whole weeks, Monday first, from the first entry’s week to the newest’s', () => {
    const weeks = shippingWeeks(entries);
    // 1 December 2026 is a Tuesday; 23 December a Wednesday.
    expect(weeks[0]?.start).toBe('2026-11-30');
    expect(weeks.at(-1)?.start).toBe('2026-12-21');
    expect(weeks).toHaveLength(4);
    for (const week of weeks) expect(week.days).toHaveLength(7);
  });

  test('a day counts its entries and opens with the first the list shows', () => {
    const day = shippingWeeks(entries)
      .flatMap((week) => week.days)
      .find((candidate) => candidate.date === '2026-12-23');
    expect(day).toMatchObject({ count: 2, first: 'Newest', outside: false });
  });

  test('days before the first entry and after the newest are outside, not quiet', () => {
    const days = shippingWeeks(entries).flatMap((week) => week.days);
    expect(days.find((day) => day.date === '2026-11-30')?.outside).toBe(true);
    expect(days.find((day) => day.date === '2026-12-24')?.outside).toBe(true);
    expect(days.find((day) => day.date === '2026-12-02')).toMatchObject({
      outside: false,
      count: 0,
      first: null,
      level: 0,
    });
  });

  test('reaches back no further than it is asked to', () => {
    const weeks = shippingWeeks(entries, 2);
    expect(weeks.map((week) => week.start)).toEqual(['2026-12-14', '2026-12-21']);
  });

  test('the first week and each week holding a 1st name their month', () => {
    const weeks = shippingWeeks([
      { title: 'Later', date: '2026-11-03' },
      { title: 'Earlier', date: '2026-10-20' },
    ]);
    // 1 November 2026 is the Sunday of the week starting 26 October.
    expect(weeks.map((week) => week.month)).toEqual(['Oct', 'Nov', null]);
  });

  test('nothing to draw for an empty changelog', () => {
    expect(shippingWeeks([])).toEqual([]);
    expect(shippingStats([])).toBeNull();
  });

  test('the real changelog fits the grid', () => {
    const weeks = shippingWeeks(CHANGELOG);
    expect(weeks.length).toBeGreaterThan(0);
    expect(weeks.length).toBeLessThanOrEqual(SHIPPING_WEEKS);
    const newest = weeks
      .flatMap((week) => week.days)
      .find((day) => day.date === CHANGELOG[0]?.date);
    expect(newest?.first).toBe(CHANGELOG[0]?.title);
  });
});

describe('how bright a day is', () => {
  test('fixed steps, so a quiet month never looks busy', () => {
    expect([0, 1, 2, 3, 9, 10, 24, 25, 60].map(levelOf)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });
});

describe('the figures', () => {
  test('entries, days, the longest run and the busiest day', () => {
    expect(shippingStats(entries)).toEqual({
      entries: 6,
      days: 5,
      first: '2026-12-01',
      last: '2026-12-23',
      streak: { days: 3, to: '2026-12-23' },
      busiest: { date: '2026-12-23', count: 2 },
    });
  });

  test('on a tie the earlier busiest day keeps it', () => {
    const tied = [
      { title: 'b', date: '2026-12-05' },
      { title: 'a', date: '2026-12-01' },
    ];
    expect(shippingStats(tied)?.busiest).toEqual({ date: '2026-12-01', count: 1 });
  });

  test('each area’s count, in the order given, leaving out the empty', () => {
    const rows = [{ area: 'Product' }, { area: 'Site' }, { area: 'Product' }] as const;
    expect(areaCounts(rows, ['Product', 'ML', 'Site'])).toEqual([
      { area: 'Product', count: 2 },
      { area: 'Site', count: 1 },
    ]);
  });
});

describe('dates in words', () => {
  test('written out the same on the server and in the browser', () => {
    expect(longDate('2026-12-03')).toBe('3 December 2026');
    expect(shortDate('2026-10-08')).toBe('8 Oct');
    expect(daysBetween('2026-11-30', '2026-12-02')).toBe(2);
  });

  test('how long ago, as a person would say it', () => {
    expect(shippedAgo('2026-12-23', '2026-12-23')).toBe('today');
    expect(shippedAgo('2026-12-23', '2026-12-22')).toBe('today');
    expect(shippedAgo('2026-12-22', '2026-12-23')).toBe('yesterday');
    expect(shippedAgo('2026-12-20', '2026-12-23')).toBe('3 days ago');
    expect(shippedAgo('2026-12-01', '2026-12-23')).toBe('3 weeks ago');
    expect(shippedAgo('2026-10-08', '2026-12-23')).toBe('on 8 October 2026');
  });

  test('today is the device’s own calendar day', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
});
