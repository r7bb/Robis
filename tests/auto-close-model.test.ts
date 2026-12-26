import { describe, expect, test } from 'bun:test';
import {
  AUTO_CLOSE_ANY_AGE,
  AUTO_CLOSE_DAYS,
  AUTO_CLOSE_REASON,
  type AutoCloseCandidate,
  type AutoCloseSetting,
  autoCloseSinceFor,
  autoCloseTakesOlder,
  closesAsUntouched,
  cycleNotOver,
  type ServerEvent,
  untouchedBefore,
  updateProjectSchema,
} from '@robis/shared';
import { historyLine } from '@robis/web/features/issues/history-lines.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { concernsBoard } from '@robis/web/lib/realtime-events.ts';

/**
 * Auto-close, decided without a database: an issue waiting in To do with
 * nothing changed or said on it for the board's number of days closes;
 * work started, planned, waiting on sub-issues or in triage never does;
 * and turning it on gives everything already waiting a full stretch.
 */

const DAY_MS = 86_400_000;
const NOW = new Date('2026-12-26T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS);

/** Ninety days, on for a year. */
const ON: AutoCloseSetting = { afterDays: 90, since: daysAgo(365) };

/** An issue in To do, last changed 100 days ago, with nothing else on it. */
const OLD: AutoCloseCandidate = {
  status: 'TODO',
  inTriage: false,
  updatedAt: daysAgo(100),
  lastCommentAt: null,
  cycle: null,
  openSubIssues: 0,
};

describe('when the stretch began', () => {
  test('the chosen days before now', () => {
    expect(untouchedBefore(ON, NOW)).toEqual(daysAgo(90));
  });

  test('never while off', () => {
    expect(untouchedBefore({ afterDays: null, since: null }, NOW)).toBeNull();
    expect(untouchedBefore({ afterDays: 90, since: null }, NOW)).toBeNull();
  });

  test('not until a full stretch has passed since it was turned on', () => {
    expect(untouchedBefore({ afterDays: 90, since: daysAgo(89) }, NOW)).toBeNull();
    expect(untouchedBefore({ afterDays: 90, since: daysAgo(90) }, NOW)).toEqual(daysAgo(90));
  });
});

describe('which issues close', () => {
  test('one left in To do for longer than the stretch', () => {
    expect(closesAsUntouched(OLD, ON, NOW)).toBe(true);
  });

  test('exactly the stretch untouched closes; a moment less does not', () => {
    expect(closesAsUntouched({ ...OLD, updatedAt: daysAgo(90) }, ON, NOW)).toBe(true);
    expect(
      closesAsUntouched({ ...OLD, updatedAt: new Date(daysAgo(90).getTime() + 1) }, ON, NOW),
    ).toBe(false);
  });

  test('a change or a comment within the stretch keeps it open', () => {
    expect(closesAsUntouched({ ...OLD, updatedAt: daysAgo(10) }, ON, NOW)).toBe(false);
    expect(closesAsUntouched({ ...OLD, lastCommentAt: daysAgo(10) }, ON, NOW)).toBe(false);
    expect(closesAsUntouched({ ...OLD, lastCommentAt: daysAgo(95) }, ON, NOW)).toBe(true);
  });

  test('work started, in review or already finished is never closed', () => {
    for (const status of ['IN_PROGRESS', 'IN_REVIEW', 'DONE', 'CANCELED']) {
      expect(closesAsUntouched({ ...OLD, status }, ON, NOW)).toBe(false);
    }
  });

  test('an issue waiting in triage is left to a decision', () => {
    expect(closesAsUntouched({ ...OLD, inTriage: true }, ON, NOW)).toBe(false);
  });

  test('an issue with a sub-issue still open waits for it', () => {
    expect(closesAsUntouched({ ...OLD, openSubIssues: 1 }, ON, NOW)).toBe(false);
  });

  test('an issue in a cycle running or to come is planned work; one in an ended cycle is not', () => {
    const running = { startsOn: '2026-12-21', endsOn: '2027-01-03', timeZone: 'UTC' };
    const coming = { startsOn: '2027-01-04', endsOn: '2027-01-17', timeZone: 'UTC' };
    const ended = { startsOn: '2026-11-23', endsOn: '2026-12-06', timeZone: 'UTC' };
    expect(closesAsUntouched({ ...OLD, cycle: running }, ON, NOW)).toBe(false);
    expect(closesAsUntouched({ ...OLD, cycle: coming }, ON, NOW)).toBe(false);
    expect(closesAsUntouched({ ...OLD, cycle: ended }, ON, NOW)).toBe(true);
  });

  test('nothing closes while the board has it off, or before a stretch since turning it on', () => {
    expect(closesAsUntouched(OLD, { afterDays: null, since: null }, NOW)).toBe(false);
    expect(closesAsUntouched(OLD, { afterDays: 90, since: daysAgo(30) }, NOW)).toBe(false);
  });

  test('a shorter stretch reaches newer issues', () => {
    const touched = { ...OLD, updatedAt: daysAgo(45) };
    expect(closesAsUntouched(touched, ON, NOW)).toBe(false);
    expect(closesAsUntouched(touched, { afterDays: 30, since: daysAgo(365) }, NOW)).toBe(true);
  });
});

describe('a cycle’s last day, on its own calendar', () => {
  // 23:30 on the 25th in UTC is already the 26th in Tokyo.
  const late = new Date('2026-12-25T23:30:00Z');
  const endsOn25th = { startsOn: '2026-12-14', endsOn: '2026-12-25' };

  test('still on until its last day is over where it is kept', () => {
    expect(cycleNotOver({ ...endsOn25th, timeZone: 'UTC' }, late)).toBe(true);
    expect(cycleNotOver({ ...endsOn25th, timeZone: 'Asia/Tokyo' }, late)).toBe(false);
  });

  test('a zone the runtime does not know reads as UTC', () => {
    expect(cycleNotOver({ ...endsOn25th, timeZone: 'Nowhere/Else' }, late)).toBe(true);
  });
});

describe('the day it counts from', () => {
  test('set when turned on, kept when the days change, cleared when turned off', () => {
    expect(autoCloseSinceFor(null, 90, NOW)).toEqual({ autoCloseSince: NOW });
    expect(autoCloseSinceFor(90, 30, NOW)).toEqual({});
    expect(autoCloseSinceFor(90, null, NOW)).toEqual({ autoCloseSince: null });
    expect(autoCloseSinceFor(null, null, NOW)).toEqual({ autoCloseSince: null });
  });

  test('a change to anything else leaves it alone', () => {
    expect(autoCloseSinceFor(90, undefined, NOW)).toEqual({});
    expect(autoCloseSinceFor(null, undefined, NOW)).toEqual({});
  });
});

describe('the board’s setting', () => {
  test('only the offered choices, or off', () => {
    for (const days of AUTO_CLOSE_DAYS) {
      expect(updateProjectSchema.safeParse({ autoCloseAfterDays: days }).success).toBe(true);
    }
    expect(updateProjectSchema.safeParse({ autoCloseAfterDays: null }).success).toBe(true);
    for (const days of [0, 1, 45, 365, 90.5]) {
      expect(updateProjectSchema.safeParse({ autoCloseAfterDays: days }).success).toBe(false);
    }
  });
});

describe('what people read', () => {
  const closed = {
    key: 'WEB-4',
    title: 'Old idea',
    fields: ['status'],
    from: 'TODO',
    to: 'CANCELED',
    reason: AUTO_CLOSE_REASON,
    afterDays: 90,
  };

  test('the issue’s history says why it closed', () => {
    const event = { eventType: 'issue.status_changed', ...closed };
    expect(historyLine(event)).toBe('closed it after 90 days without changes');
    expect(historyLine(event, 'es')).toBe('la cerró tras 90 días sin cambios');
  });

  test('the activity feed says so too', () => {
    expect(describeEvent('issue.status_changed', closed)).toBe(
      'closed WEB-4 after 90 days without changes',
    );
    expect(describeEvent('issue.status_changed', closed, 'es')).toBe(
      'cerró WEB-4 tras 90 días sin cambios',
    );
  });

  test('any other move reads as before', () => {
    const moved = { ...closed, reason: undefined, afterDays: undefined };
    expect(historyLine({ eventType: 'issue.status_changed', ...moved })).toBe(
      'moved it from To do to Cancelled',
    );
  });

  test('an open board hears of an issue Robis closed, with nobody named', () => {
    const event: ServerEvent = {
      type: 'issue.updated',
      workspaceId: 'w',
      projectId: 'p',
      issueId: 'i',
      actorId: null,
    };
    expect(concernsBoard(event, 'p')).toBe(true);
    expect(concernsBoard(event, 'q')).toBe(false);
  });
});

describe('taking older issues too', () => {
  const NOW_OLDER = new Date('2027-03-01T12:00:00Z');

  test('asked to, it counts from the start of time; asked not to, from now', () => {
    expect(autoCloseSinceFor(90, undefined, NOW_OLDER, true)).toEqual({
      autoCloseSince: AUTO_CLOSE_ANY_AGE,
    });
    expect(autoCloseSinceFor(90, undefined, NOW_OLDER, false)).toEqual({
      autoCloseSince: NOW_OLDER,
    });
    expect(autoCloseSinceFor(null, 30, NOW_OLDER, true)).toEqual({
      autoCloseSince: AUTO_CLOSE_ANY_AGE,
    });
  });

  test('off stays off, whatever is asked of older ones', () => {
    expect(autoCloseSinceFor(90, null, NOW_OLDER, true)).toEqual({ autoCloseSince: null });
    expect(autoCloseSinceFor(null, undefined, NOW_OLDER, true)).toEqual({});
  });

  test('from the start of time, an issue already that old is past the cut at once', () => {
    const setting = { afterDays: 90, since: AUTO_CLOSE_ANY_AGE };
    expect(untouchedBefore(setting, NOW_OLDER)?.toISOString()).toBe('2026-12-01T12:00:00.000Z');
    expect(autoCloseTakesOlder(AUTO_CLOSE_ANY_AGE)).toBe(true);
    expect(autoCloseTakesOlder(NOW_OLDER)).toBe(false);
    expect(autoCloseTakesOlder(null)).toBe(false);
  });
});
