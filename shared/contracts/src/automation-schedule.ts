import { addDays, instantOf, wallOf } from './calendar.ts';

/**
 * When a scheduled automation rule runs: every day, every weekday or every
 * week at a time on a named zone's clock, or every few hours on the hour.
 * The time stays put on that clock when the clocks change, so a 09:00 rule
 * in London runs at 09:00 there in summer and in winter. Pure, and shared:
 * the API runs a rule at these moments, and trying a rule shows the next.
 */

export const SCHEDULE_EVERY = ['day', 'weekday', 'week', 'hours'] as const;
export type ScheduleEvery = (typeof SCHEDULE_EVERY)[number];
/** Every so many hours: each divides a day, so the runs fall at the same hours each day. */
export const SCHEDULE_HOURS = [1, 2, 3, 4, 6, 8, 12] as const;
export const SCHEDULE_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export type AutomationSchedule = {
  every: ScheduleEvery;
  /** `HH:MM` on `timeZone`'s clock, for a day, weekday or week. */
  time: string;
  /** For a week: 0 Sunday to 6 Saturday. */
  weekday: number;
  /** For hours: one of SCHEDULE_HOURS. */
  hours: number;
  timeZone: string;
};

/** Days looked ahead: a weekly rule is always found within eight. */
const DAYS_AHEAD = 8;

function weekdayOf(wall: { year: number; month: number; day: number }) {
  return new Date(Date.UTC(wall.year, wall.month - 1, wall.day)).getUTCDay();
}

function onDay(schedule: AutomationSchedule, wall: { year: number; month: number; day: number }) {
  const weekday = weekdayOf(wall);
  if (schedule.every === 'weekday') return weekday >= 1 && weekday <= 5;
  if (schedule.every === 'week') return weekday === schedule.weekday;
  return true;
}

function clockOf(time: string): { hour: number; minute: number } {
  const [hour, minute] = (SCHEDULE_TIME.test(time) ? time : '09:00').split(':').map(Number);
  return { hour: hour!, minute: minute! };
}

/** The first hour on the hour after `after`, on the zone's clock, that the step divides. */
function nextHourly(schedule: AutomationSchedule, after: Date): Date {
  const step = Math.max(1, schedule.hours);
  const today = wallOf(after, schedule.timeZone);
  for (let offset = 0; offset <= 2; offset++) {
    const day = addDays({ ...today, minute: 0 }, offset);
    for (let hour = 0; hour < 24; hour += step) {
      const at = instantOf({ ...day, hour, minute: 0 }, schedule.timeZone);
      if (at.getTime() > after.getTime()) return at;
    }
  }
  throw new Error('nextSlotAfter: no hour in range');
}

/**
 * The first moment strictly after `after` the rule is due. A time that
 * happens twice the night the clocks go back is run once, at the first; one
 * that never happens the night they go forward is run just after the gap.
 */
export function nextSlotAfter(schedule: AutomationSchedule, after: Date): Date {
  if (schedule.every === 'hours') return nextHourly(schedule, after);
  const { hour, minute } = clockOf(schedule.time);
  const today = wallOf(after, schedule.timeZone);
  for (let offset = 0; offset <= DAYS_AHEAD; offset++) {
    const day = addDays({ ...today, hour, minute }, offset);
    if (!onDay(schedule, day)) continue;
    const at = instantOf(day, schedule.timeZone);
    if (at.getTime() > after.getTime()) return at;
  }
  throw new Error('nextSlotAfter: no day in range matches the schedule');
}

/** The next `count` moments after `after`, for trying a rule. */
export function nextSlots(schedule: AutomationSchedule, after: Date, count: number): Date[] {
  const slots: Date[] = [];
  let from = after;
  for (let i = 0; i < count; i++) {
    from = nextSlotAfter(schedule, from);
    slots.push(from);
  }
  return slots;
}

/**
 * What a scheduled run is known by, so a restart or a second API never
 * runs the same moment twice: one row per rule and key.
 */
export function slotRunKey(slot: Date): string {
  return `schedule:${slot.toISOString()}`;
}
