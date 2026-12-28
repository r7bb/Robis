import type { contracts, ResponseOf } from '@robis/shared';
import { ApiError } from '../../lib/api.ts';

/**
 * Courses above team workspaces on screen, with no React: query keys and
 * the shapes the pages read.
 */

export type CourseDetail = ResponseOf<(typeof contracts)['courses.get']>;
export type CourseLink = ResponseOf<(typeof contracts)['course.link.get']>;
export type Proposal = NonNullable<
  ResponseOf<(typeof contracts)['courses.roster.get']>['proposal']
>;

export const coursesKeys = {
  list: ['courses'] as const,
  detail: (courseId: string) => ['courses', courseId] as const,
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
