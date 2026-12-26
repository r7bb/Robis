import { describe, expect, test } from 'bun:test';
import { notificationLine } from '@robis/mailer';
import {
  APPROVAL_REASON,
  approversOf,
  asksApproval,
  boardFilterSchema,
  isAwaitingApproval,
  mayApprove,
  setsApproval,
} from '@robis/shared';
import { historyLine } from '@robis/web/features/issues/history-lines.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { filterFromParams, filterToQuery, matchesFilter } from '@robis/web/lib/board-filter.ts';
import { describeNotification } from '@robis/web/lib/notification-text.ts';
import { whyPriority } from '@robis/web/lib/priority-inbox.ts';

/**
 * Approval before done, without a database: when a move asks for approval,
 * who approves, who may approve their own work, the board's Awaiting
 * approval filter, and how the notice, the history and the trail read.
 */

const event = (eventType: string, extra: Record<string, unknown> = {}) => ({
  eventType,
  from: null,
  to: null,
  state: null,
  fields: [],
  reason: null,
  afterDays: null,
  ...extra,
});

describe('when a move asks for approval', () => {
  test('only a move into Done, on a board that asks for it, from anywhere else', () => {
    expect(asksApproval(true, 'IN_PROGRESS', 'DONE')).toBe(true);
    expect(asksApproval(true, 'IN_REVIEW', 'DONE')).toBe(true);
    expect(asksApproval(true, 'TODO', 'DONE')).toBe(true);
    // Already done, or going anywhere else: nothing to approve.
    expect(asksApproval(true, 'DONE', 'DONE')).toBe(false);
    expect(asksApproval(true, 'IN_PROGRESS', 'IN_REVIEW')).toBe(false);
    expect(asksApproval(true, 'IN_PROGRESS', 'CANCELED')).toBe(false);
    expect(asksApproval(true, 'IN_PROGRESS', undefined)).toBe(false);
    // A board that does not ask for it is as it always was.
    expect(asksApproval(false, 'IN_PROGRESS', 'DONE')).toBe(false);
  });

  test('waiting means asked for and still in review', () => {
    expect(
      isAwaitingApproval({ status: 'IN_REVIEW', approvalAskedAt: '2026-12-26T10:00:00Z' }),
    ).toBe(true);
    expect(isAwaitingApproval({ status: 'IN_REVIEW', approvalAskedAt: null })).toBe(false);
    expect(isAwaitingApproval({ status: 'IN_REVIEW' })).toBe(false);
    expect(isAwaitingApproval({ status: 'DONE', approvalAskedAt: '2026-12-26T10:00:00Z' })).toBe(
      false,
    );
  });
});

describe('who approves', () => {
  test('the people the board names, or with none named, its admins', () => {
    expect(approversOf(['mia'], ['olu', 'sam'])).toEqual(['mia']);
    expect(approversOf([], ['olu', 'sam'])).toEqual(['olu', 'sam']);
    expect(approversOf([], [])).toEqual([]);
  });

  test('an approver may approve others’ work, never someone who is not one', () => {
    expect(mayApprove('mia', ['mia', 'olu'], ['sam', 'sam'])).toBe(true);
    expect(mayApprove('sam', ['mia', 'olu'], ['sam', null])).toBe(false);
    expect(mayApprove('zed', ['mia'], ['sam'])).toBe(false);
  });

  test('whoever did the work, by moving it or having it, may not approve it unless the only approver', () => {
    // Moved it to Done.
    expect(mayApprove('mia', ['mia', 'olu'], ['mia', 'sam'])).toBe(false);
    // Has it.
    expect(mayApprove('mia', ['mia', 'olu'], ['sam', 'mia'])).toBe(false);
    // The only approver there is: not stuck.
    expect(mayApprove('mia', ['mia'], ['mia', 'mia'])).toBe(true);
    // Nobody named the mover (a rule did it): anyone who approves may.
    expect(mayApprove('olu', ['mia', 'olu'], [null, undefined])).toBe(true);
  });
});

describe('the board’s Awaiting approval filter', () => {
  const card = {
    status: 'IN_REVIEW' as const,
    priority: 'NONE' as const,
    assigneeId: null,
  };

  test('keeps only work waiting for an approver, and lives in the link', () => {
    const filter = filterFromParams(new URLSearchParams('awaiting=yes'));
    expect(filter).toEqual({ awaiting: 'yes' });
    expect(filterToQuery(filter)).toBe('awaiting=yes');
    expect(matchesFilter({ ...card, approvalAskedAt: '2026-12-26T10:00:00Z' }, filter)).toBe(true);
    // In review for an ordinary review, or done since: not waiting.
    expect(matchesFilter({ ...card, approvalAskedAt: null }, filter)).toBe(false);
    expect(
      matchesFilter({ ...card, status: 'DONE', approvalAskedAt: '2026-12-26T10:00:00Z' }, filter),
    ).toBe(false);
    // Any other value is dropped, as an old link should still open the board.
    expect(filterFromParams(new URLSearchParams('awaiting=no'))).toEqual({});
    expect(boardFilterSchema.shape.awaiting.safeParse('yes').success).toBe(true);
  });
});

describe('how it reads', () => {
  const notice = {
    kind: 'approval_asked',
    workspaceId: 'w1',
    actorName: 'Sam',
    payload: { issueId: 'i1', issueKey: 'WEB-4', issueTitle: 'Invoice export' },
  };

  test('the notice names who moved what, and puts it among what needs you', () => {
    expect(describeNotification(notice)).toMatchObject({
      actor: 'Sam',
      did: 'asks you to approve',
      subject: 'WEB-4',
      body: 'Invoice export',
    });
    const why = whyPriority(
      {
        id: 'n1',
        kind: 'approval_asked',
        readAt: null,
        createdAt: '2026-12-26T10:00:00Z',
        payload: {},
      },
      '2026-12-26',
    );
    expect(why).toMatchObject({ reason: 'your_call', label: 'Waits for your approval' });
  });

  test('only an admin, and a person, sets up approval', () => {
    expect(setsApproval('OWNER', 'human')).toBe(true);
    expect(setsApproval('ADMIN', 'human')).toBe(true);
    expect(setsApproval('MEMBER', 'human')).toBe(false);
    expect(setsApproval('GUEST', 'human')).toBe(false);
    expect(setsApproval('ADMIN', 'agent')).toBe(false);
  });

  test('the email line says it waits for the reader', () => {
    expect(
      notificationLine({
        kind: 'approval_asked',
        actor: 'Sam',
        issueKey: 'WEB-4',
        issueTitle: 'Invoice export',
        link: 'x',
      }),
    ).toBe('Sam moved WEB-4 to Done, and it waits for your approval: Invoice export');
  });

  test('the issue’s history and the trail say what happened', () => {
    expect(
      historyLine(
        event('issue.status_changed', {
          from: 'IN_PROGRESS',
          to: 'IN_REVIEW',
          reason: APPROVAL_REASON,
        }),
      ),
    ).toBe('moved it to Done, so it waits in In review for approval');
    expect(historyLine(event('issue.approved'))).toBe('approved it, so it counts as done');
    expect(historyLine(event('issue.sent_back'))).toBe('sent it back to In progress');
    expect(historyLine(event('issue.approved'), 'es')).toBe('la aprobó, así que cuenta como hecha');
    expect(describeEvent('issue.approved', { key: 'WEB-4' })).toBe('approved WEB-4 as done');
    expect(describeEvent('issue.sent_back', { key: 'WEB-4' })).toBe(
      'sent WEB-4 back to In progress',
    );
  });
});
