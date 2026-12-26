import { describe, expect, test } from 'bun:test';
import { type AutomationSchedule, nextSlotAfter, nextSlots, slotRunKey } from '@robis/shared';

/*
 * When a scheduled automation rule runs next: a time on a named zone's
 * clock, kept there when the clocks change, run once on the night a time
 * happens twice and just after the gap on the night it never happens.
 */

const at = (iso: string) => new Date(iso);
const iso = (date: Date) => date.toISOString();

function rule(fields: Partial<AutomationSchedule>): AutomationSchedule {
  return { every: 'day', time: '09:00', weekday: 1, hours: 1, timeZone: 'UTC', ...fields };
}

describe('nextSlotAfter', () => {
  test('every day at 09:00 in London stays at 09:00 there when summer time starts', () => {
    const london = rule({ timeZone: 'Europe/London' });
    // Saturday 28 March 2026 is still on GMT; Sunday 29 March is on BST.
    expect(iso(nextSlotAfter(london, at('2026-03-27T09:30:00Z')))).toBe('2026-03-28T09:00:00.000Z');
    expect(iso(nextSlotAfter(london, at('2026-03-28T09:00:00Z')))).toBe('2026-03-29T08:00:00.000Z');
  });

  test('a time is strictly after: the moment itself moves on to the next day', () => {
    const utc = rule({});
    expect(iso(nextSlotAfter(utc, at('2026-06-01T08:59:59Z')))).toBe('2026-06-01T09:00:00.000Z');
    expect(iso(nextSlotAfter(utc, at('2026-06-01T09:00:00Z')))).toBe('2026-06-02T09:00:00.000Z');
  });

  test('weekdays in New York skip the weekend, across the clocks going forward', () => {
    const ny = rule({ every: 'weekday', timeZone: 'America/New_York' });
    // Friday 6 March 2026 on EST; Monday 9 March on EDT (the change was Sunday 8 March).
    expect(iso(nextSlotAfter(ny, at('2026-03-06T15:00:00Z')))).toBe('2026-03-09T13:00:00.000Z');
  });

  test('every week on Monday in New York, across the clocks going back', () => {
    const ny = rule({ every: 'week', weekday: 1, timeZone: 'America/New_York' });
    expect(iso(nextSlotAfter(ny, at('2026-10-28T12:00:00Z')))).toBe('2026-11-02T14:00:00.000Z');
  });

  test('a time that never happens runs once, just after the gap', () => {
    const london = rule({ time: '01:30', timeZone: 'Europe/London' });
    const first = nextSlotAfter(london, at('2026-03-28T12:00:00Z'));
    // 01:30 does not happen on 29 March: 01:00 GMT jumps to 02:00 BST.
    expect(iso(first)).toBe('2026-03-29T01:30:00.000Z');
    expect(iso(nextSlotAfter(london, first))).toBe('2026-03-30T00:30:00.000Z');
  });

  test('a time that happens twice runs once, at the first', () => {
    const london = rule({ time: '01:30', timeZone: 'Europe/London' });
    const first = nextSlotAfter(london, at('2026-10-24T12:00:00Z'));
    expect(iso(first)).toBe('2026-10-25T00:30:00.000Z');
    expect(iso(nextSlotAfter(london, first))).toBe('2026-10-26T01:30:00.000Z');
  });

  test('every hour on the hour, through the hour that is skipped, never twice', () => {
    const london = rule({ every: 'hours', hours: 1, timeZone: 'Europe/London' });
    expect(nextSlots(london, at('2026-03-28T23:30:00Z'), 3).map(iso)).toEqual([
      '2026-03-29T00:00:00.000Z',
      '2026-03-29T01:00:00.000Z',
      '2026-03-29T02:00:00.000Z',
    ]);
  });

  test('every six hours falls on the zone’s own 00, 06, 12 and 18', () => {
    const london = rule({ every: 'hours', hours: 6, timeZone: 'Europe/London' });
    // 00:30 BST on 25 October; the next is 06:00, by then on GMT.
    expect(iso(nextSlotAfter(london, at('2026-10-24T23:30:00Z')))).toBe(
      '2026-10-25T06:00:00.000Z',
    );
    const kolkata = rule({ every: 'hours', hours: 12, timeZone: 'Asia/Kolkata' });
    expect(iso(nextSlotAfter(kolkata, at('2026-06-01T00:00:00Z')))).toBe(
      '2026-06-01T06:30:00.000Z',
    );
  });

  test('a run is known by its moment, so the same moment is one run', () => {
    expect(slotRunKey(at('2026-03-29T08:00:00Z'))).toBe('schedule:2026-03-29T08:00:00.000Z');
  });
});
