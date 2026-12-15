/**
 * The inbox in two (idea 4): Priority, what asks something of you (you were
 * named, given an issue, invited, a meeting you are in changed, or a cycle
 * with your work open ends tomorrow), and
 * Other, what is good to know (comments on your issues, suggestions). Any
 * kind not named here is Other, so a new kind never jumps the queue. Later
 * holds what was snoozed, until its time comes.
 */

export const INBOX_TABS = ['priority', 'other', 'later'] as const;
export type InboxTab = (typeof INBOX_TABS)[number];

export const INBOX_TAB_NAMES: Record<InboxTab, string> = {
  priority: 'Priority',
  other: 'Other',
  later: 'Later',
};

const PRIORITY_KINDS: ReadonlySet<string> = new Set([
  'mention',
  'assignment',
  'invitation',
  'meeting',
  // You asked to be reminded, so it asks something of you.
  'reminder',
  // Work of yours is open in a cycle that ends, or a release due, tomorrow.
  'cycle_ending',
  'release_due',
  // An issue of yours is due tomorrow.
  'issue_due',
  // A question or a request asked of you in chat.
  'ask',
  // Your week on a board's triage rota: something waits for you to decide.
  'triage_arrival',
]);

export function inboxTabOf(kind: string): InboxTab {
  return PRIORITY_KINDS.has(kind) ? 'priority' : 'other';
}

/** Whether a snoozed entry is still waiting at `now`. */
export function isWaiting(snoozedUntil: string | null | undefined, now: number): boolean {
  return Boolean(snoozedUntil) && new Date(snoozedUntil!).getTime() > now;
}

/**
 * The inbox split by tab, order kept, with each tab's unread count. What
 * waits under Later is soonest first and counts as nothing unread yet.
 */
export function splitInbox<
  T extends { kind: string; readAt: unknown; snoozedUntil?: string | null },
>(items: readonly T[], now: number = Date.now()): Record<InboxTab, { items: T[]; unread: number }> {
  const split: Record<InboxTab, { items: T[]; unread: number }> = {
    priority: { items: [], unread: 0 },
    other: { items: [], unread: 0 },
    later: { items: [], unread: 0 },
  };
  for (const item of items) {
    if (isWaiting(item.snoozedUntil, now)) {
      split.later.items.push(item);
      continue;
    }
    const tab = split[inboxTabOf(item.kind)];
    tab.items.push(item);
    if (!item.readAt) tab.unread++;
  }
  split.later.items.sort(
    (a, b) => new Date(a.snoozedUntil!).getTime() - new Date(b.snoozedUntil!).getTime(),
  );
  return split;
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
