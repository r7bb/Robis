import { describe, expect, test } from 'bun:test';
import { planDay } from '@robis/web/features/home/day-plan.ts';

/** A local time today, so the tests read in clock times. */
const at = (h: number, m = 0) => new Date(2026, 11, 14, h, m);
const issue = (id: string) => ({ id, title: `Issue ${id}`, key: id, workspaceId: 'w' });
const clock = (d: Date) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
const shape = (slots: ReturnType<typeof planDay>) =>
  slots.map(
    (s) =>
      `${s.kind} ${clock(s.start)}-${clock(s.end)}${s.kind === 'focus' ? ` ${s.issue.id}` : ''}`,
  );

describe('a plan for the rest of the day', () => {
  test('starts at the next quarter hour and fills the time with focus on what is due first', () => {
    expect(shape(planDay(at(9, 5), [], [issue('A'), issue('B')], { endHour: 11 }))).toEqual([
      'focus 9:15-10:05 A',
      'focus 10:15-11:00 B',
    ]);
  });

  test('works around meetings, and puts them in the plan', () => {
    const meetings = [{ id: 'm', title: 'Standup', startsAt: at(10), minutes: 30 }];
    expect(shape(planDay(at(9), meetings, [issue('A'), issue('B')], { endHour: 12 }))).toEqual([
      'focus 9:00-9:50 A',
      'meeting 10:00-10:30',
      'focus 10:30-11:20 B',
    ]);
  });

  test('a gap too short to focus in is left alone', () => {
    const meetings = [{ id: 'm', title: 'Sync', startsAt: at(9, 20), minutes: 30 }];
    expect(shape(planDay(at(9), meetings, [issue('A')], { endHour: 11 }))).toEqual([
      'meeting 9:20-9:50',
      'focus 10:00-10:50 A',
    ]);
  });

  test('a meeting already under way is shown from now', () => {
    const meetings = [{ id: 'm', title: 'Review', startsAt: at(8, 45), minutes: 60 }];
    expect(shape(planDay(at(9, 10), meetings, [], { endHour: 10 }))).toEqual(['meeting 9:10-9:45']);
  });

  test('each issue once, and nothing after the working day ends', () => {
    expect(planDay(at(18, 30), [], [issue('A')], { endHour: 18 })).toEqual([]);
    expect(shape(planDay(at(9), [], [issue('A')], { endHour: 17 }))).toEqual(['focus 9:00-9:50 A']);
  });

  test('in the small hours it waits for the working day, rather than planning the night', () => {
    expect(shape(planDay(at(1, 43), [], [issue('A'), issue('B')], { endHour: 11 }))).toEqual([
      'focus 9:00-9:50 A',
      'focus 10:00-10:50 B',
    ]);
  });

  test('the working day can start at another hour', () => {
    expect(shape(planDay(at(6), [], [issue('A')], { startHour: 8, endHour: 10 }))).toEqual([
      'focus 8:00-8:50 A',
    ]);
  });

  test('an early meeting before the day starts is still in the plan', () => {
    const meetings = [{ id: 'm', title: 'Early call', startsAt: at(8, 30), minutes: 30 }];
    expect(shape(planDay(at(7), meetings, [issue('A')], { endHour: 10 }))).toEqual([
      'meeting 8:30-9:00',
      'focus 9:00-9:50 A',
    ]);
  });
});
