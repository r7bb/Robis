import { type contracts, isFlagged, type ResponseOf } from '@robis/shared';
import { ApiError } from '../../lib/api.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';

/**
 * Courses above team workspaces on screen, with no React: query keys and
 * the shapes the pages read.
 */

export type CourseDetail = ResponseOf<(typeof contracts)['courses.get']>;
export type CourseLink = ResponseOf<(typeof contracts)['course.link.get']>;
export type Proposal = NonNullable<
  ResponseOf<(typeof contracts)['courses.roster.get']>['proposal']
>;

type CourseHealth = ResponseOf<(typeof contracts)['courses.health']>;
export type TeamHealthSignals = CourseHealth['teams'][number]['health'];

export const coursesKeys = {
  list: ['courses'] as const,
  detail: (courseId: string) => ['courses', courseId] as const,
  health: (courseId: string) => ['courses', courseId, 'health'] as const,
  roster: (courseId: string) => ['courses', courseId, 'roster'] as const,
  link: (workspaceId: string) => ['course-link', workspaceId] as const,
};

/** The server's own words for a refusal, or the page's fallback. */
export function refusalText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

/** Instructors' names as one line, in the order sent (owner first). */
export function namesLine(people: readonly { name: string }[]): string {
  return people.map((person) => person.name).join(', ');
}

/** The last characters of an id, enough to tell asked teams apart without naming them. */
export function shortId(workspaceId: string): string {
  return workspaceId.slice(-6);
}

/** One of a team's health signals on screen: its words, its day and whether it is worth a look. */
export type HealthLine = { key: MessageKey; on: string | null; flagged: boolean };

/**
 * A team's four signals as lines to show, in a fixed order; or one line
 * saying too few have said yes to show any. A quiet board or quiet
 * decisions with no day have never had any, and say so.
 */
export function healthLines(health: TeamHealthSignals): HealthLine[] {
  const { checkin, charter, board, decisions } = health;
  if (
    checkin.state === 'too_few' ||
    charter.state === 'too_few' ||
    board.state === 'too_few' ||
    decisions.state === 'too_few'
  ) {
    return [{ key: 'teamHealth.tooFew', on: null, flagged: false }];
  }
  const line = (key: MessageKey, signal: { state: string; on: string | null }) => ({
    key,
    on: signal.on,
    flagged: isFlagged(signal.state),
  });
  return [
    line(`teamHealth.checkin.${checkin.state}`, checkin),
    line(`teamHealth.charter.${charter.state}`, charter),
    line(board.on ? `teamHealth.board.${board.state}` : 'teamHealth.board.never', board),
    line(
      decisions.on ? `teamHealth.decisions.${decisions.state}` : 'teamHealth.decisions.never',
      decisions,
    ),
  ];
}
