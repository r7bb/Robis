import { ATTENDANCE_DAYS_MAX, ATTENDANCE_DEFAULT_DAYS, csvCell } from '@robis/shared';
import { addDays, daysBetween } from '../../lib/due-date.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * The attendance record's sums and words without React (organization
 * mode): the range the page opens on, whether a range may be asked for,
 * everyone in order of how often they came, each one's share ("4 of 6 ·
 * 67%") and the CSV a keeper downloads. Days are calendar days,
 * YYYY-MM-DD, so a test can fix the clock.
 */

/** One person's line, as the record lists it. */
export type AttendanceLine = { id: string; name: string; username: string; present: number };

export type DayRange = { from: string; to: string };

/** The range the page opens on: the last `ATTENDANCE_DEFAULT_DAYS` days, to today. */
export function defaultRange(today: string): DayRange {
  return { from: addDays(today, -ATTENDANCE_DEFAULT_DAYS), to: today };
}

/** What is wrong with a range, to say under the fields; null when it may be asked for. */
export function rangeProblem({ from, to }: DayRange): MessageKey | null {
  if (!from || !to) return 'attendance.range.missing';
  const span = daysBetween(from, to);
  if (Number.isNaN(span)) return 'attendance.range.missing';
  if (span < 0) return 'attendance.range.backwards';
  if (span > ATTENDANCE_DAYS_MAX) return 'attendance.range.tooLong';
  return null;
}

/** Everyone, most often present first, then by name: a new list. */
export function sortedLines<L extends AttendanceLine>(lines: readonly L[]): L[] {
  return [...lines].sort(
    (a, b) =>
      b.present - a.present ||
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
      a.id.localeCompare(b.id),
  );
}

/** Someone's share of the meetings as a whole percent; 0 when none had attendance taken. */
export function sharePercent(present: number, meetings: number): number {
  if (meetings <= 0) return 0;
  return Math.round((present / meetings) * 100);
}

/** A share in words: "4 of 6 · 67%". */
export function shareWords(present: number, meetings: number, locale: Locale = 'en'): string {
  return translate(locale, 'attendance.share', {
    present,
    meetings,
    percent: sharePercent(present, meetings),
  });
}

const HEADER: readonly MessageKey[] = [
  'attendance.csv.col.name',
  'attendance.csv.col.username',
  'attendance.csv.col.present',
  'attendance.csv.col.meetings',
  'attendance.csv.col.percent',
];

/**
 * The record as CSV, for a committee report or the students' union: a row
 * a person, in the order given, with the counts and the share as plain
 * numbers a spreadsheet can sum. Made in the browser from what is already
 * on screen, so it holds nothing the keeper cannot see. Headers are in the
 * reader's language; a cell a spreadsheet would read as a formula is kept
 * as text (`csvCell`).
 */
export function attendanceCsv(
  lines: readonly AttendanceLine[],
  meetings: number,
  locale: Locale,
): string {
  const rows = lines.map((line) => [
    line.name,
    line.username,
    String(line.present),
    String(meetings),
    String(sharePercent(line.present, meetings)),
  ]);
  const header = HEADER.map((key) => translate(locale, key));
  return `${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** The file's name: "attendance-2026-09-01-to-2026-12-30.csv". */
export function attendanceCsvName({ from, to }: DayRange): string {
  return `attendance-${from}-to-${to}.csv`;
}

/**
 * A member's own meetings: each meeting with attendance taken, in the order
 * given (earliest first), with whether they were marked present. New objects.
 */
export function ownMeetings<M extends { id: string }>(
  meetings: readonly M[],
  presentIds: readonly string[],
): (M & { present: boolean })[] {
  const present = new Set(presentIds);
  return meetings.map((meeting) => ({ ...meeting, present: present.has(meeting.id) }));
}
