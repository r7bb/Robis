/**
 * The inbox in three: Priority, what needs you, ranked with the reason each
 * entry is there (priority-inbox.ts: you were named, given an issue, it is
 * due or overdue, others wait on it, your call on triage, a meeting you are
 * in changed or about to start); Other, what is good to know (comments on issues you filed or
 * watch, replies, suggestions); and Later, what was snoozed, until its time
 * comes. Any kind not named in Priority is Other, so a new kind never jumps
 * the queue.
 */

import { localToday } from './due-date.ts';
import type { Locale } from './i18n/locales.ts';
import type { MessageKey } from './i18n/messages/en.ts';
import { translate } from './i18n/translate.ts';
import { PRIORITY_KINDS, type Rankable, rankPriority, whyPriority } from './priority-inbox.ts';

export const INBOX_TABS = ['priority', 'other', 'later'] as const;
export type InboxTab = (typeof INBOX_TABS)[number];

/** Each tab's name, from the message files. */
export const INBOX_TAB_KEYS: Record<InboxTab, MessageKey> = {
  priority: 'inbox.tab.priority',
  other: 'inbox.tab.other',
  later: 'inbox.tab.later',
};

/** The tab a kind can reach: Priority only for kinds that can ask something of you. */
export function inboxTabOf(kind: string): InboxTab {
  return PRIORITY_KINDS.has(kind) ? 'priority' : 'other';
}

/** Whether a snoozed entry is still waiting at `now`. */
export function isWaiting(snoozedUntil: string | null | undefined, now: number): boolean {
  return Boolean(snoozedUntil) && new Date(snoozedUntil!).getTime() > now;
}

/**
 * How many of `items` named in `ids` the unread count holds: not read, and
 * not waiting under Later. What leaves the list takes that much off it.
 */
export function unreadAmong(
  items: readonly { id: string; readAt: unknown; snoozedUntil?: string | null }[],
  ids: ReadonlySet<string>,
  now: number = Date.now(),
): number {
  return items.filter(
    (item) => ids.has(item.id) && !item.readAt && !isWaiting(item.snoozedUntil, now),
  ).length;
}

/**
 * The unread count to show: the server's, less what is held as done while
 * Undo is offered; null until the inbox has been read at all.
 */
export function shownUnread(
  inbox:
    | {
        notifications: readonly { id: string; readAt: unknown; snoozedUntil?: string | null }[];
        unreadCount: number;
      }
    | null
    | undefined,
  held: ReadonlySet<string>,
  now: number = Date.now(),
): number | null {
  if (!inbox) return null;
  return Math.max(0, inbox.unreadCount - unreadAmong(inbox.notifications, held, now));
}

/**
 * The inbox split by tab, with each tab's unread count. Priority is ranked,
 * most pressing first (priority-inbox.ts), on the reader's own `today`; an
 * entry of a Priority kind that asks nothing now (its issue done, its cycle
 * over) is in Other. Other keeps the list's order, newest first. What waits
 * under Later is soonest first and counts as nothing unread yet.
 */
export function splitInbox<T extends Rankable>(
  items: readonly T[],
  now: number = Date.now(),
  today: string = localToday(new Date(now)),
): Record<InboxTab, { items: T[]; unread: number }> {
  const priority: T[] = [];
  const other: T[] = [];
  const later: T[] = [];
  for (const item of items) {
    if (isWaiting(item.snoozedUntil, now)) later.push(item);
    else if (whyPriority(item, today, now)) priority.push(item);
    else other.push(item);
  }
  const unread = (list: readonly T[]) => list.filter((item) => !item.readAt).length;
  const soonest = (a: T, b: T) =>
    new Date(a.snoozedUntil!).getTime() - new Date(b.snoozedUntil!).getTime();
  return {
    priority: { items: rankPriority(priority, today, now), unread: unread(priority) },
    other: { items: other, unread: unread(other) },
    later: { items: [...later].sort(soonest), unread: 0 },
  };
}

/** The kinds that fold together when about one issue: a run of comments is one piece of news. */
const FOLDED_KINDS: ReadonlySet<string> = new Set(['issue_comment']);

/**
 * The inbox's entries with comments on one issue folded under the newest,
 * as Linear has it, so a busy issue is one entry, not ten. Everything else
 * (a mention, an assignment) stays an entry of its own. Order is the list's:
 * a group sits where its newest entry does.
 */
export function groupInbox<T extends { id: string; kind: string; payload: { issueId?: string } }>(
  items: readonly T[],
): { lead: T; rest: T[] }[] {
  const groups: { lead: T; rest: T[] }[] = [];
  const byIssue = new Map<string, { lead: T; rest: T[] }>();
  for (const item of items) {
    const issueId = FOLDED_KINDS.has(item.kind) ? item.payload.issueId : undefined;
    const key = issueId ? `${item.kind}:${issueId}` : null;
    const open = key ? byIssue.get(key) : undefined;
    if (open) {
      open.rest.push(item);
      continue;
    }
    const group = { lead: item, rest: [] as T[] };
    groups.push(group);
    if (key) byIssue.set(key, group);
  }
  return groups;
}

/** How many entries, as shown (a fold once), have anything unread: a tab's count. */
export function unreadEntries<
  T extends { id: string; kind: string; payload: { issueId?: string }; readAt: unknown },
>(items: readonly T[]): number {
  return groupInbox(items).filter(({ lead, rest }) => [lead, ...rest].some((one) => !one.readAt))
    .length;
}

/**
 * Whether the inbox shows itself clear: Priority, read at least once, and
 * nothing in it. Never while the list is still on its way, so a slow first
 * answer does not claim there is nothing waiting.
 */
export function isInboxClear(tab: InboxTab, shown: number, loaded: boolean): boolean {
  return tab === 'priority' && loaded && shown === 0;
}

/**
 * Said under a clear Priority tab when Other still has unread entries, so
 * "You’re clear" is not read as nothing at all while the badge says 1.
 * Snoozed entries are not counted: they were put away on purpose.
 */
export function waitingElsewhere(
  unread: Record<InboxTab, number>,
  locale: Locale = 'en',
): { tab: InboxTab; line: string } | null {
  if (unread.other === 0) return null;
  const name = translate(locale, INBOX_TAB_KEYS.other);
  return { tab: 'other', line: translate(locale, 'inbox.unreadIn', { count: unread.other, name }) };
}
