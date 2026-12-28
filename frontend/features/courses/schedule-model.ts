import type { CheckinPlan, contracts, ResponseOf } from '@robis/shared';
import { dateFormat } from '../../lib/i18n/format.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * A course's schedule on screen, with no React: query keys, the shapes the
 * two sides read, and the words for days and for the check in rhythm.
 */

export type CourseSchedule = ResponseOf<(typeof contracts)['courses.schedule.get']>;
export type SchedulePreview = ResponseOf<(typeof contracts)['courses.schedule.preview']>;
export type TeamSchedule = ResponseOf<(typeof contracts)['course.schedule.get']>;

export const scheduleKeys = {
  course: (courseId: string) => ['courses', courseId, 'schedule'] as const,
  team: (workspaceId: string, projectId: string | null) =>
    ['course-schedule', workspaceId, projectId] as const,
};

/** A calendar day with its year, as a term can cross one: "Wed 3 Feb 2027". */
export function scheduleDay(day: string): string {
  return dateFormat({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(`${day}T12:00`),
  );
}

/** A day of the week by name, 0 Sunday to 6 Saturday, in the reader's language. */
function weekdayName(weekday: number): string {
  // 3 January 2027 is a Sunday.
  return dateFormat({ weekday: 'long' }).format(new Date(2027, 0, 3 + weekday, 12));
}

/**
 * The check in rhythm in words, saying plainly when it is the nearest
 * Robis can keep rather than every date given.
 */
export function rhythmLine(
  plan: CheckinPlan,
  locale: Locale,
  sayDay: (day: string) => string = scheduleDay,
  sayWeekday: (weekday: number) => string = weekdayName,
): string {
  const vars = { weekday: sayWeekday(plan.weekday), day: sayDay(plan.since) };
  const rhythm = translatePlural(locale, 'courseSchedule.rhythm', plan.everyWeeks, vars);
  if (plan.exact) return rhythm;
  return `${rhythm} ${translate(locale, 'courseSchedule.rhythmNearest')}`;
}

/**
 * Where a team stands with its course's schedule: none published, one to
 * add, a newer one than it added, or the one it added.
 */
export function teamStanding(view: TeamSchedule): 'none' | 'new' | 'update' | 'added' {
  if (!view.schedule) return 'none';
  if (!view.added) return 'new';
  return view.added.version < view.schedule.version ? 'update' : 'added';
}
