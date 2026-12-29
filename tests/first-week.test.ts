import { describe, expect, test } from 'bun:test';
import {
  FIRST_WEEK_SHOWN_DAYS,
  FIRST_WEEK_STEPS,
  type FirstWeekStep,
  firstWeekProgress,
  firstWeekShown,
  firstWeekSteps,
  firstWeekStepsFor,
  NO_FIRST_WEEK_MARKS,
  readFirstWeekMarks,
  type ServerEvent,
} from '@robis/shared';
import {
  mayTickStep,
  STEP_COPY,
  stepAction,
} from '@robis/web/features/first-week/first-week-model.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';

/**
 * Your first week's pure parts: which steps each role gets and in what
 * order, who sees the list and for how long, how stored marks are read,
 * when it counts as finished, and where each step's row goes.
 */

const DAY_MS = 86_400_000;
const NOW = new Date('2026-12-27T12:00:00Z');
const ME = 'user-me';
const MAKER = 'user-maker';
const NONE_DONE = Object.fromEntries(FIRST_WEEK_STEPS.map((step) => [step, false])) as Record<
  FirstWeekStep,
  boolean
>;

const seat = (overrides: Partial<Parameters<typeof firstWeekShown>[0]> = {}) => ({
  userId: ME,
  createdBy: MAKER,
  joinedAt: new Date(NOW.getTime() - DAY_MS),
  marks: NO_FIRST_WEEK_MARKS,
  ...overrides,
});

describe('which steps apply', () => {
  test('a member, an admin and an owner get all six, in order', () => {
    for (const role of ['MEMBER', 'ADMIN', 'OWNER'] as const) {
      expect(firstWeekStepsFor(role)).toEqual([...FIRST_WEEK_STEPS]);
    }
    expect(FIRST_WEEK_STEPS).toEqual(['profile', 'board', 'issue', 'chat', 'device', 'capture']);
  });

  test('a guest gets the steps a guest can do: no taking or filing an issue', () => {
    expect(firstWeekStepsFor('GUEST')).toEqual(['profile', 'board', 'chat', 'device']);
  });

  test('each step carries whether it is done, in the role’s order', () => {
    const done = { ...NONE_DONE, chat: true, capture: true };
    expect(firstWeekSteps('GUEST', done)).toEqual([
      { id: 'profile', done: false },
      { id: 'board', done: false },
      { id: 'chat', done: true },
      { id: 'device', done: false },
    ]);
  });
});

describe('who sees the list', () => {
  test('someone who joined, in their first days', () => {
    expect(firstWeekShown(seat(), NOW)).toBe(true);
  });

  test('never the person who made the workspace', () => {
    expect(firstWeekShown(seat({ userId: MAKER }), NOW)).toBe(false);
  });

  test('not once put away', () => {
    expect(firstWeekShown(seat({ marks: { ...NO_FIRST_WEEK_MARKS, closed: true } }), NOW)).toBe(
      false,
    );
  });

  test('not past its days, done or not', () => {
    const edge = new Date(NOW.getTime() - FIRST_WEEK_SHOWN_DAYS * DAY_MS);
    expect(firstWeekShown(seat({ joinedAt: new Date(edge.getTime() + 1000) }), NOW)).toBe(true);
    expect(firstWeekShown(seat({ joinedAt: edge }), NOW)).toBe(false);
  });

  test('not for a seat dated in the future (a clock out of step)', () => {
    expect(firstWeekShown(seat({ joinedAt: new Date(NOW.getTime() + DAY_MS) }), NOW)).toBe(false);
  });
});

describe('stored marks', () => {
  test('nothing stored is no marks', () => {
    expect(readFirstWeekMarks(null)).toEqual(NO_FIRST_WEEK_MARKS);
    expect(readFirstWeekMarks('closed')).toEqual(NO_FIRST_WEEK_MARKS);
    expect(readFirstWeekMarks(['board'])).toEqual(NO_FIRST_WEEK_MARKS);
  });

  test('only true under a known name counts', () => {
    expect(readFirstWeekMarks({ board: true, device: 'yes', closed: 1, other: true })).toEqual({
      board: true,
      device: false,
      closed: false,
    });
  });
});

describe('progress', () => {
  test('counts the steps done and says when every one is', () => {
    const steps = firstWeekSteps('GUEST', { ...NONE_DONE, profile: true });
    expect(firstWeekProgress(steps)).toEqual({ done: 1, total: 4, finished: false });
    const all = firstWeekSteps('GUEST', {
      ...NONE_DONE,
      profile: true,
      board: true,
      chat: true,
      device: true,
    });
    expect(firstWeekProgress(all)).toEqual({ done: 4, total: 4, finished: true });
  });

  test('an empty list is never finished', () => {
    expect(firstWeekProgress([]).finished).toBe(false);
  });
});

describe('the rows', () => {
  test('each step goes where it is done', () => {
    expect(stepAction('profile', 'ws', ME)).toEqual({
      kind: 'link',
      href: `/workspaces/ws/people/${ME}`,
    });
    expect(stepAction('board', 'ws', ME)).toEqual({ kind: 'link', href: '/workspaces/ws' });
    expect(stepAction('issue', 'ws', ME)).toEqual({ kind: 'link', href: '/workspaces/ws' });
    expect(stepAction('chat', 'ws', ME)).toEqual({ kind: 'link', href: '/workspaces/ws/chat' });
    expect(stepAction('device', 'ws', ME)).toEqual({
      kind: 'link',
      href: '/account/notifications#notifications',
    });
    expect(stepAction('capture', 'ws', ME)).toEqual({ kind: 'capture' });
  });

  test('every step has its words in English', () => {
    for (const step of FIRST_WEEK_STEPS) {
      expect(en[STEP_COPY[step].label].length).toBeGreaterThan(0);
      expect(en[STEP_COPY[step].hint].length).toBeGreaterThan(0);
    }
  });

  test('the list is read again only for the person’s own issues, messages and profile', () => {
    const own = (event: ServerEvent) => mayTickStep(event, ME);
    expect(
      own({ type: 'issue.created', workspaceId: 'ws', projectId: 'p', issueId: 'i', actorId: ME }),
    ).toBe(true);
    expect(
      own({ type: 'issue.updated', workspaceId: 'ws', projectId: 'p', issueId: 'i', actorId: ME }),
    ).toBe(true);
    expect(
      own({
        type: 'message.created',
        workspaceId: 'ws',
        channelId: 'c',
        messageId: 'm',
        actorId: ME,
      }),
    ).toBe(true);
    expect(own({ type: 'member.changed', workspaceId: 'ws', actorId: ME })).toBe(true);
    expect(
      own({
        type: 'issue.updated',
        workspaceId: 'ws',
        projectId: 'p',
        issueId: 'i',
        actorId: null,
      }),
    ).toBe(false);
    expect(
      own({
        type: 'message.created',
        workspaceId: 'ws',
        channelId: 'c',
        messageId: 'm',
        actorId: 'someone-else',
      }),
    ).toBe(false);
    expect(own({ type: 'label.changed', workspaceId: 'ws', actorId: ME })).toBe(false);
  });
});
