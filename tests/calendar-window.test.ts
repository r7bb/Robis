import { describe, expect, test } from 'bun:test';
import { instantOf } from '@robis/shared';
import {
  clipToWindow,
  hoursCoveredByNow,
  hourWindow,
  intoWindow,
  nowInWindow,
  outOfWindow,
  windowEdges,
} from '@robis/web/features/calendar/hour-window.ts';
import { hourAt, weekOf } from '@robis/web/features/calendar/week-model.ts';

const ZONE = 'Europe/London';
const at = (y: number, m: number, d: number, hour: number, minute = 0) =>
  instantOf({ year: y, month: m, day: d, hour, minute }, ZONE);
// The week of Monday 7 December 2026, and a now in another week.
const week = weekOf(at(2026, 12, 9, 12), ZONE);
const elsewhere = at(2027, 1, 20, 12);

describe('the hours the week shows', () => {
  test('is 08:00 to 19:00 when nothing asks for more', () => {
    expect(hourWindow({ meetings: [], days: week.days, now: elsewhere, zone: ZONE })).toEqual({
      start: 8,
      end: 19,
    });
  });

  test('opens out to a meeting at 7 in the morning', () => {
    const meetings = [{ start: at(2026, 12, 8, 7), minutes: 30 }];
    expect(hourWindow({ meetings, days: week.days, now: elsewhere, zone: ZONE }).start).toBe(7);
  });

  test('opens out to the hour a late meeting ends in, rounded up', () => {
    const meetings = [{ start: at(2026, 12, 10, 21), minutes: 90 }];
    expect(hourWindow({ meetings, days: week.days, now: elsewhere, zone: ZONE }).end).toBe(23);
  });

  test('takes in the hour now, when now is in the week', () => {
    const now = at(2026, 12, 9, 22, 40);
    expect(hourWindow({ meetings: [], days: week.days, now, zone: ZONE })).toEqual({
      start: 8,
      end: 23,
    });
  });

  test('ignores now in another week', () => {
    const now = at(2026, 12, 20, 23, 30);
    expect(hourWindow({ meetings: [], days: week.days, now, zone: ZONE }).end).toBe(19);
  });

  test('stays inside the day for a meeting running past midnight', () => {
    const meetings = [{ start: at(2026, 12, 10, 23), minutes: 120 }];
    expect(hourWindow({ meetings, days: week.days, now: elsewhere, zone: ZONE })).toEqual({
      start: 0,
      end: 24,
    });
  });
});

describe('placing the day in the window', () => {
  test('maps the window to the whole column and back', () => {
    const day = week.days[0]!;
    const edges = windowEdges(day, { start: 8, end: 19 }, ZONE);
    expect(intoWindow(hourAt(day, 8, ZONE), edges)).toBeCloseTo(0);
    expect(intoWindow(hourAt(day, 19, ZONE), edges)).toBeCloseTo(1);
    expect(outOfWindow(0.5, edges)).toBeCloseTo(hourAt(day, 13, ZONE) + 1 / 48);
  });

  test('cuts a span at the window and drops one outside it', () => {
    const edges = { from: 0.25, to: 0.75 };
    const cut = clipToWindow({ top: 0.2, height: 0.1 }, edges)!;
    expect(cut.top).toBe(0);
    expect(cut.height).toBeCloseTo(0.1);
    expect(clipToWindow({ top: 0.8, height: 0.1 }, edges)).toBeNull();
    expect(clipToWindow(null, edges)).toBeNull();
  });

  test('a 25 hour day keeps the window to its real hours', () => {
    // Sunday 25 October 2026: the clocks go back at 02:00 in London.
    const day = { year: 2026, month: 10, day: 25, hour: 0, minute: 0 };
    const edges = windowEdges(day, { start: 8, end: 19 }, ZONE);
    expect(edges.from).toBeCloseTo(9 / 25);
    expect(edges.to).toBeCloseTo(20 / 25);
    expect(windowEdges(day, { start: 0, end: 24 }, ZONE)).toEqual({ from: 0, to: 1 });
  });
});

describe('the time now, beside the hours', () => {
  const window = { start: 8, end: 19 };
  const edges = windowEdges(week.days[2]!, window, ZONE);

  test('sits where now is in the window', () => {
    const noon = hourAt(week.days[2]!, 12, ZONE);
    expect(nowInWindow(noon, edges)).toBeCloseTo(4 / 11, 5);
  });

  test('is not shown before the window, after it, or on another day', () => {
    expect(nowInWindow(hourAt(week.days[2]!, 6, ZONE), edges)).toBeNull();
    expect(nowInWindow(hourAt(week.days[2]!, 21, ZONE), edges)).toBeNull();
    expect(nowInWindow(null, edges)).toBeNull();
  });

  // The time now and an hour's label are each 16 pixels tall.
  const at = (hour: number, minute: number) => (hour + minute / 60 - 8) / 11;

  test('takes the place of the hour it would cover, on a roomy screen', () => {
    expect(hoursCoveredByNow(window, at(12, 10), 40)).toEqual([12]);
    expect(hoursCoveredByNow(window, at(11, 50), 40)).toEqual([12]);
  });

  test('leaves the hours alone at half past, when there is room', () => {
    expect(hoursCoveredByNow(window, at(12, 30), 40)).toEqual([]);
  });

  test('moves both neighbours aside when the hours are short', () => {
    // At 20 pixels an hour, 12:25 is 8 pixels from 12:00 and 12 from 13:00.
    expect(hoursCoveredByNow(window, at(12, 25), 20)).toEqual([12, 13]);
  });

  test('covers no label at the window’s own edges, which carry none', () => {
    expect(hoursCoveredByNow(window, 0, 20)).toEqual([]);
    expect(hoursCoveredByNow(window, 1, 20)).toEqual([]);
  });
});
