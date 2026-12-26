import { describe, expect, test } from 'bun:test';
import { NOTIFICATION_KINDS } from '@robis/shared';
import {
  groupInbox,
  inboxTabOf,
  isInboxClear,
  shownUnread,
  splitInbox,
  unreadAmong,
  unreadEntries,
  waitingElsewhere,
} from '@robis/web/lib/inbox-tabs.ts';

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

  /** An entry made at `hour` o'clock today, unread unless `read`. */
  const item = (
    id: string,
    kind: string,
    hour: number,
    extra: { read?: boolean; snoozedUntil?: string | null; dueOn?: string } = {},
  ) => ({
    id,
    kind,
    readAt: extra.read ? '2026-11-24T23:00:00Z' : null,
    createdAt: `2026-11-24T${String(hour).padStart(2, '0')}:00:00Z`,
    snoozedUntil: extra.snoozedUntil ?? null,
    payload: extra.dueOn ? { dueOn: extra.dueOn } : {},
    issue: null,
  });
  const now = Date.parse('2026-11-24T10:00:00Z');
  const today = '2026-11-24';

  test('Priority is ranked, Other keeps the list order, and each counts what is unread', () => {
    const items = [
      item('1', 'issue_comment', 9),
      item('2', 'mention', 8),
      item('3', 'nudge', 7, { read: true }),
      item('4', 'assignment', 6, { read: true }),
      item('5', 'meeting', 5),
      item('6', 'issue_due', 4, { dueOn: today }),
    ];
    const split = splitInbox(items, now, today);
    // Due today first, then a mention, then what was given to you, then the meeting.
    expect(split.priority.items.map((i) => i.id)).toEqual(['6', '2', '4', '5']);
    expect(split.priority.unread).toBe(3);
    expect(split.other.items.map((i) => i.id)).toEqual(['1', '3']);
    expect(split.other.unread).toBe(1);
  });

  test('a Priority kind that asks nothing now is in Other', () => {
    const over = { ...item('1', 'cycle_ending', 9), payload: { endsOn: '2026-11-20' } };
    const split = splitInbox([over], now, today);
    expect(split.priority.items).toEqual([]);
    expect(split.other.items.map((i) => i.id)).toEqual(['1']);
  });

  test('what is snoozed waits under Later, soonest first, and counts as nothing yet', () => {
    const items = [
      item('1', 'mention', 1, { snoozedUntil: '2026-11-27T09:00:00Z' }),
      item('2', 'issue_comment', 2, { snoozedUntil: '2026-11-25T09:00:00Z' }),
      // Its time has come: back where it belongs, unread.
      item('3', 'mention', 3, { snoozedUntil: '2026-11-24T09:00:00Z' }),
      item('4', 'nudge', 4),
    ];
    const split = splitInbox(items, now, today);
    expect(split.later.items.map((i) => i.id)).toEqual(['2', '1']);
    expect(split.later.unread).toBe(0);
    expect(split.priority.items.map((i) => i.id)).toEqual(['3']);
    expect(split.priority.unread).toBe(1);
    expect(split.other.items.map((i) => i.id)).toEqual(['4']);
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

describe('what leaves the list takes off the count', () => {
  const now = Date.parse('2026-11-24T10:00:00Z');
  const items = [
    { id: 'a', readAt: null, snoozedUntil: null },
    { id: 'b', readAt: '2026-11-24T09:00:00Z', snoozedUntil: null },
    { id: 'c', readAt: null, snoozedUntil: '2026-11-25T09:00:00Z' },
    { id: 'd', readAt: null, snoozedUntil: '2026-11-24T09:00:00Z' },
  ];

  test('only unread entries not waiting under Later count', () => {
    expect(unreadAmong(items, new Set(['a', 'b', 'c', 'd']), now)).toBe(2);
    expect(unreadAmong(items, new Set(['b', 'c']), now)).toBe(0);
  });

  test('nothing named, nothing taken off', () => {
    expect(unreadAmong(items, new Set(), now)).toBe(0);
    expect(unreadAmong([], new Set(['a']), now)).toBe(0);
  });
});

describe('the unread count shown', () => {
  const now = Date.parse('2026-11-24T10:00:00Z');
  const notifications = [
    { id: 'a', readAt: null, snoozedUntil: null },
    { id: 'b', readAt: null, snoozedUntil: null },
    { id: 'c', readAt: '2026-11-24T09:00:00Z', snoozedUntil: null },
  ];

  test('nothing until the inbox has been read', () => {
    expect(shownUnread(undefined, new Set(), now)).toBeNull();
    expect(shownUnread(null, new Set(['a']), now)).toBeNull();
  });

  test("the server's count, less unread entries held as done", () => {
    expect(shownUnread({ notifications, unreadCount: 2 }, new Set(), now)).toBe(2);
    expect(shownUnread({ notifications, unreadCount: 2 }, new Set(['a', 'c']), now)).toBe(1);
  });

  test('never below nothing, though the server count lags', () => {
    expect(shownUnread({ notifications, unreadCount: 1 }, new Set(['a', 'b']), now)).toBe(0);
  });
});

describe('a clear inbox', () => {
  test('Priority with nothing in it, once read, is clear', () => {
    expect(isInboxClear('priority', 0, true)).toBe(true);
  });

  test('is not clear while the list is still on its way', () => {
    expect(isInboxClear('priority', 0, false)).toBe(false);
  });

  test('is not clear with anything left in Priority', () => {
    expect(isInboxClear('priority', 1, true)).toBe(false);
  });

  test('only Priority says so: an empty Other or Later keeps its own line', () => {
    expect(isInboxClear('other', 0, true)).toBe(false);
    expect(isInboxClear('later', 0, true)).toBe(false);
  });
});

describe('a clear Priority tab, with something waiting in Other', () => {
  test('points to Other and says how many are unread there', () => {
    expect(waitingElsewhere({ priority: 0, other: 1, later: 0 })).toEqual({
      tab: 'other',
      line: '1 unread in Other.',
    });
    expect(waitingElsewhere({ priority: 0, other: 3, later: 2 })?.line).toBe('3 unread in Other.');
  });

  test('says it in Spanish with Spanish chosen', () => {
    expect(waitingElsewhere({ priority: 0, other: 2, later: 0 }, 'es')?.line).toBe(
      '2 sin leer en Otras.',
    );
  });

  test('says nothing when Other is read, whatever is snoozed for later', () => {
    expect(waitingElsewhere({ priority: 0, other: 0, later: 4 })).toBeNull();
  });
});
