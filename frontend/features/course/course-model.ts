import { type contracts, courseQuestionOpen, type ResponseOf } from '@robis/shared';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';

/**
 * Course mode on screen (D5), with no React: query keys, the words that say
 * what is recorded and who can see it, and when a member is asked.
 */

export type CourseState = ResponseOf<(typeof contracts)['course.get']>;

export const courseKeys = {
  state: (workspaceId: string) => ['course', workspaceId] as const,
  observer: (workspaceId: string, part: string) => ['observer', workspaceId, part] as const,
};

/** What is recorded, as every member reads it before answering. */
export const COURSE_RECORDED: readonly MessageKey[] = [
  'course.explain.r1',
  'course.explain.r2',
  'course.explain.r3',
];

/** Who can see it. */
export const COURSE_SEEN_BY: readonly MessageKey[] = [
  'course.explain.w1',
  'course.explain.w2',
  'course.explain.w3',
  'course.explain.w4',
];

/**
 * Whether to ask this reader now: course mode is on, they are in the team,
 * and they have not answered the words as they read now.
 */
export function shouldAsk(state: CourseState | undefined): boolean {
  if (!state?.on || !state.me.asked) return false;
  return courseQuestionOpen(
    state.me.answer ? { answer: state.me.answer, version: state.version } : null,
  );
}

/** The reader's own standing, as one line: agreed, said no, or not yet. */
export function mineLine(state: CourseState): MessageKey {
  if (state.me.answer === 'yes') return 'course.mine.agreed';
  if (state.me.answer === 'no') return 'course.mine.declined';
  return 'course.mine.none';
}

/** The team split into who agreed and who has not yet, in name order as sent. */
export function splitTeam(people: CourseState['people']) {
  return {
    agreed: people.filter((person) => person.standing === 'agreed'),
    notYet: people.filter((person) => person.standing === 'not_yet'),
  };
}

/** A category's count as the observer reads it: the figure from ten, else some or none. */
export function observedWords(entry: {
  count: number | null;
  any: boolean;
}): { kind: 'count'; count: number } | { kind: 'under' } | { kind: 'none' } {
  if (entry.count !== null) return { kind: 'count', count: entry.count };
  return entry.any ? { kind: 'under' } : { kind: 'none' };
}
