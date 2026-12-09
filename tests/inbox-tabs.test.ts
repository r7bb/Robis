import { describe, expect, test } from 'bun:test';
import { NOTIFICATION_KINDS } from '@robis/shared';
import { groupInbox, inboxTabOf, splitInbox, unreadEntries } from '@robis/web/lib/inbox-tabs.ts';

describe('the inbox in two', () => {
  test('what asks something of you is Priority', () => {
    for (const kind of [
      'mention',
      'assignment',
      'invitation',
      'meeting',
      'cycle_ending',
      'release_due',
    ]) {
      expect(inboxTabOf(kind)).toBe('priority');
    }
  });

  test('what is good to know is Other, and so is a kind not yet named', () => {
    expect(inboxTabOf('issue_comment')).toBe('other');
    expect(inboxTabOf('nudge')).toBe('other');
    expect(inboxTabOf('something_new')).toBe('other');
  });

  test('every kind a setting exists for lands in a tab', () => {
    for (const kind of NOTIFICATION_KINDS) {
      expect(['priority', 'other']).toContain(inboxTabOf(kind));
    }
  });

  test('splits in order and counts what is unread in each', () => {
    const items = [
      { id: 1, kind: 'issue_comment', readAt: null },
      { id: 2, kind: 'mention', readAt: null },
      { id: 3, kind: 'nudge', readAt: '2026-11-19T00:00:00Z' },
      { id: 4, kind: 'assignment', readAt: '2026-11-19T00:00:00Z' },
      { id: 5, kind: 'meeting', readAt: null },
    ];
    const split = splitInbox(items);
    expect(split.priority.items.map((i) => i.id)).toEqual([2, 4, 5]);
    expect(split.priority.unread).toBe(2);
    expect(split.other.items.map((i) => i.id)).toEqual([1, 3]);
    expect(split.other.unread).toBe(1);
  });

  test('what is snoozed waits under Later, soonest first, and counts as nothing yet', () => {
    const now = Date.parse('2026-11-24T10:00:00Z');
    const items = [
      { id: 1, kind: 'mention', readAt: null, snoozedUntil: '2026-11-27T09:00:00Z' },
      { id: 2, kind: 'issue_comment', readAt: null, snoozedUntil: '2026-11-25T09:00:00Z' },
      // Its time has come: back where it belongs, unread.
      { id: 3, kind: 'mention', readAt: null, snoozedUntil: '2026-11-24T09:00:00Z' },
      { id: 4, kind: 'nudge', readAt: null, snoozedUntil: null },
    ];
    const split = splitInbox(items, now);
    expect(split.later.items.map((i) => i.id)).toEqual([2, 1]);
    expect(split.later.unread).toBe(0);
    expect(split.priority.items.map((i) => i.id)).toEqual([3]);
    expect(split.priority.unread).toBe(1);
    expect(split.other.items.map((i) => i.id)).toEqual([4]);
  });
});

describe('comments on one issue, as one entry', () => {
  const entry = (id: string, kind: string, issueId?: string) => ({
    id,
    kind,
    payload: issueId ? { issueId } : {},
  });

  test('comments on the same issue fold under the newest, in the list’s order', () => {
    const groups = groupInbox([
      entry('c3', 'issue_comment', 'A'),
      entry('m1', 'mention', 'A'),
      entry('c2', 'issue_comment', 'B'),
      entry('c1', 'issue_comment', 'A'),
    ]);
    expect(groups.map((g) => [g.lead.id, g.rest.map((r) => r.id)])).toEqual([
      ['c3', ['c1']],
      ['m1', []],
      ['c2', []],
    ]);
  });

  test('anything else stays one entry each, even about the same issue', () => {
    const groups = groupInbox([
      entry('a1', 'assignment', 'A'),
      entry('a2', 'assignment', 'A'),
      entry('n1', 'nudge'),
    ]);
    expect(groups.map((g) => g.rest.length)).toEqual([0, 0, 0]);
  });

  test('a comment that names no issue is never folded', () => {
    const groups = groupInbox([entry('x', 'issue_comment'), entry('y', 'issue_comment')]);
    expect(groups).toHaveLength(2);
  });
});

describe('a tab counts entries as shown', () => {
  const entry = (id: string, kind: string, issueId: string | null, read: boolean) => ({
    id,
    kind,
    payload: issueId ? { issueId } : {},
    readAt: read ? '2026-12-09T10:00:00Z' : null,
  });

  test('a fold of unread comments is one; a read entry is none', () => {
    expect(
      unreadEntries([
        entry('c3', 'issue_comment', 'A', false),
        entry('c2', 'issue_comment', 'A', false),
        entry('c1', 'issue_comment', 'B', true),
        entry('m1', 'mention', 'A', false),
      ]),
    ).toBe(2);
  });

  test('a fold with any comment unread counts, though its newest was read', () => {
    expect(
      unreadEntries([
        entry('c2', 'issue_comment', 'A', true),
        entry('c1', 'issue_comment', 'A', false),
      ]),
    ).toBe(1);
  });
});
