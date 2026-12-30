import { describe, expect, test } from 'bun:test';
import { planDay } from '@robis/web/features/home/day-plan.ts';
import { shiftsForPlan } from '@robis/web/features/signup-sheets/day-shift-plan.ts';

/** A local time today, so the tests read in clock times. */
const at = (h: number, m = 0) => new Date(2026, 11, 30, h, m);
const clock = (d: Date) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
const issue = (id: string) => ({ id, title: `Issue ${id}`, key: id, workspaceId: 'w' });

const shift = (over: Partial<Parameters<typeof shiftsForPlan>[0][number]> = {}) => ({
  signupId: 's1',
  workspaceId: 'w1',
  workspaceName: 'Key Club',
  sheetId: 'sheet1',
  sheetTitle: 'Food bank morning',
  label: 'Sorting tins',
  startsAt: '13:00',
  endsAt: '15:30',
  daysAway: 0,
  ...over,
});

describe('your shifts in the day plan', () => {
  test('today’s shift with times becomes a busy block on the browser’s clock, opening its sheet', () => {
    const [entry, ...rest] = shiftsForPlan([shift()], at(9));
    expect(rest).toEqual([]);
    expect(entry!.title).toBe('Sorting tins, Food bank morning');
    expect(clock(entry!.startsAt)).toBe('13:00');
    expect(entry!.minutes).toBe(150);
    expect(entry!.shift).toEqual({
      href: '/workspaces/w1/seats/signups#sheet-sheet1',
      workspaceName: 'Key Club',
    });
  });

  test('tomorrow’s shift and one without times are left out', () => {
    expect(shiftsForPlan([shift({ daysAway: 1 })], at(9))).toEqual([]);
    expect(shiftsForPlan([shift({ startsAt: null, endsAt: null })], at(9))).toEqual([]);
  });

  test('focus blocks go around a shift, never into it', () => {
    const slots = planDay(at(12), shiftsForPlan([shift()], at(12)), [issue('A'), issue('B')], {
      endHour: 17,
    });
    expect(slots.map((s) => `${s.kind} ${clock(s.start)}-${clock(s.end)}`)).toEqual([
      'focus 12:00-12:50',
      'meeting 13:00-15:30',
      'focus 15:30-16:20',
    ]);
  });
});
