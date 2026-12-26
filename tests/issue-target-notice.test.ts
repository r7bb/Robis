import { describe, expect, test } from 'bun:test';
import { notificationLine } from '@robis/mailer';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
import { type Rankable, whyPriority } from '@robis/web/lib/priority-inbox.ts';

/** How a past-target notice reads in the inbox, in mail, and where it sits. */

const payload = { issueId: 'i1', issueKey: 'WEB-7', issueTitle: 'Checkout times out' };

const entry = (issue: Rankable['issue']): Rankable => ({
  id: 'n1',
  kind: 'issue_target',
  readAt: null,
  createdAt: '2026-12-14T12:00:00Z',
  snoozedUntil: null,
  payload: {},
  issue,
});

describe('a past-target notice', () => {
  test('says the issue is past its target, by key and title', () => {
    expect(
      describeNotification({ kind: 'issue_target', workspaceId: 'ws', actorName: null, payload }),
    ).toEqual({ actor: 'Past its target', did: '', subject: 'WEB-7', body: 'Checkout times out' });
    expect(notificationLine({ kind: 'issue_target', actor: null, link: 'x', ...payload })).toBe(
      'WEB-7 is past its target: Checkout times out',
    );
  });

  test('leads to the issue', () => {
    expect(
      notificationHref({ kind: 'issue_target', workspaceId: 'ws', actorName: null, payload }),
    ).toContain('i1');
  });

  test('sits in Priority as overdue while the issue is open, and leaves once it is done', () => {
    const open = whyPriority(entry({ open: true, blocking: 0, priority: 'URGENT' }), '2026-12-14');
    expect(open?.reason).toBe('overdue');
    expect(open?.tone).toBe('overdue');
    expect(open?.label).toMatch(/^Past target/);
    expect(whyPriority(entry({ open: false, blocking: 0, priority: 'URGENT' }), '2026-12-14')).toBe(
      null,
    );
  });
});
