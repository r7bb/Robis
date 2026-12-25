import { describe, expect, test } from 'bun:test';
import { DEMO_MINE, DEMO_WORKSPACE, demoDueDays } from '@robis/shared';

/**
 * The demo board's open work has due days, counted in weekdays from the day
 * the demo is made where its maker is, so a visitor's Timeline, Calendar and
 * Today have something to show. Work already done has none.
 */

const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

describe('the demo due days', () => {
  // Thursday 24 December 2026, mid-morning in London.
  const thursday = new Date('2026-12-24T10:00:00Z');

  test('only open work is due, and every due day is a weekday', () => {
    const due = demoDueDays(thursday, 'Europe/London');
    const done = DEMO_WORKSPACE.issues.filter((i) => i.status === 'DONE').map((i) => i.title);
    expect(due.size).toBeGreaterThanOrEqual(4);
    for (const title of done) expect(due.has(title)).toBe(false);
    for (const day of due.values()) expect([0, 6]).not.toContain(weekday(day));
  });

  test('the urgent issue is due today, and the rest follow over the weekend', () => {
    const due = demoDueDays(thursday, 'Europe/London');
    expect(due.get('Fix the contact form on small phones')).toBe('2026-12-24');
    expect(due.get('Draft the new navigation')).toBe('2026-12-25');
    // Two weekdays on from Thursday is Monday, not Saturday.
    expect(due.get('Write copy for the pricing page')).toBe('2026-12-28');
  });

  test('made on a weekend, today’s work falls on the Monday', () => {
    const saturday = new Date('2026-12-26T10:00:00Z');
    const due = demoDueDays(saturday, 'Europe/London');
    expect(due.get('Fix the contact form on small phones')).toBe('2026-12-28');
  });

  test('the day is the maker’s own, not the server’s', () => {
    // 23:30 on the 24th in UTC is already the 25th in Tokyo.
    const late = new Date('2026-12-24T23:30:00Z');
    expect(demoDueDays(late, 'Asia/Tokyo').get('Fix the contact form on small phones')).toBe(
      '2026-12-25',
    );
    expect(demoDueDays(late, 'Europe/London').get('Fix the contact form on small phones')).toBe(
      '2026-12-24',
    );
  });

  test('all of it falls inside the current two-week cycle', () => {
    const due = demoDueDays(thursday, 'Europe/London');
    const last = new Date('2026-12-24T00:00:00Z');
    last.setUTCDate(last.getUTCDate() + DEMO_WORKSPACE.cycle.days - 1);
    for (const day of due.values()) expect(day <= last.toISOString().slice(0, 10)).toBe(true);
  });

  test('the work given to its maker is open and due, the urgent issue among it', () => {
    const due = demoDueDays(thursday, 'Europe/London');
    const open = new Set(
      DEMO_WORKSPACE.issues.filter((i) => i.status !== 'DONE').map((i) => i.title),
    );
    expect(DEMO_MINE.length).toBeGreaterThanOrEqual(2);
    expect(DEMO_MINE).toContain('Fix the contact form on small phones');
    for (const title of DEMO_MINE) {
      expect(open.has(title)).toBe(true);
      expect(due.has(title)).toBe(true);
    }
    // Some open work stays unassigned, for someone to pick up.
    expect([...open].some((title) => !DEMO_MINE.includes(title))).toBe(true);
  });
});
