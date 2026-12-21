import { describe, expect, test } from 'bun:test';
import { draftSpan, snapAt, spanWords } from '@robis/web/features/calendar/create-drag.ts';

/** Pressing on empty time in the week and dragging makes a meeting of that span. */

const day = { year: 2026, month: 12, day: 21, hour: 0, minute: 0 };
const iso = (d: Date) => d.toISOString();

describe('making a meeting by dragging', () => {
  test('a press snaps down to the quarter hour it lands in', () => {
    // 9:10 is 9.1667 hours into a 24 hour day.
    expect(iso(snapAt(day, 9.1667 / 24, 'UTC'))).toBe('2026-12-21T09:00:00.000Z');
    expect(iso(snapAt(day, 9.26 / 24, 'UTC'))).toBe('2026-12-21T09:15:00.000Z');
  });

  test('a press without a drag makes half an hour', () => {
    expect(draftSpan(day, 'UTC', 14 / 24, 14 / 24)).toEqual({
      start: new Date('2026-12-21T14:00:00Z'),
      minutes: 30,
    });
  });

  test('dragging down or up covers the same span, including the last quarter', () => {
    const down = draftSpan(day, 'UTC', 10 / 24, 11.1 / 24);
    const up = draftSpan(day, 'UTC', 11.1 / 24, 10 / 24);
    expect(down).toEqual({ start: new Date('2026-12-21T10:00:00Z'), minutes: 75 });
    expect(up).toEqual(down);
  });

  test('never runs past midnight', () => {
    const late = draftSpan(day, 'UTC', 23.6 / 24, 1.2);
    expect(late.start).toEqual(new Date('2026-12-21T23:30:00Z'));
    expect(late.minutes).toBe(30);
    expect(draftSpan(day, 'UTC', 23.8 / 24, 23.8 / 24).minutes).toBe(15);
  });

  test('a day with an extra hour is measured as it is', () => {
    // London leaves summer time on 25 October 2026: that day has 25 hours.
    const long = { year: 2026, month: 10, day: 25, hour: 0, minute: 0 };
    // Half way down a 25 hour day is 12:30 elapsed, which is 11:30 on the clock (UTC).
    expect(iso(snapAt(long, 0.5, 'Europe/London'))).toBe('2026-10-25T11:30:00.000Z');
  });

  test('says how long a draft is', () => {
    expect(spanWords(45)).toBe('45 min');
    expect(spanWords(60)).toBe('1 h');
    expect(spanWords(90)).toBe('1 h 30 min');
  });
});
