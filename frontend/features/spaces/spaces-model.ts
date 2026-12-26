import type { contracts, ResponseOf } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * Spaces as the pages hold them: pure, so the reply tree and the words
 * around it are tested without a browser.
 */

export type Space = ResponseOf<(typeof contracts)['spaces.list']>['spaces'][number];
export type ThreadSummary = ResponseOf<(typeof contracts)['spaces.threads']>['threads'][number];
export type ThreadPage = ResponseOf<(typeof contracts)['spaces.thread']>;
export type Reply = ThreadPage['replies'][number];
export type ThreadKind = ThreadSummary['kind'];
export type ThreadSort = 'active' | 'new' | 'top' | 'unanswered';
export type LeaderPeriod = 'week' | 'month' | 'all';

export const spacesKey = (workspaceId: string) => ['spaces', workspaceId] as const;
export const threadKey = (workspaceId: string, threadId: string) =>
  ['space-thread', workspaceId, threadId] as const;
export const leadersKey = (workspaceId: string, period: LeaderPeriod) =>
  ['spaces-leaders', workspaceId, period] as const;

/** Each kind of thread: its name and hint as message keys, and its colours. */
export const KINDS: Record<ThreadKind, { label: MessageKey; hint: MessageKey; tone: string }> = {
  question: {
    label: 'thread.kind.question',
    hint: 'thread.hint.question',
    tone: 'bg-sky-500/15 text-sky-300 ring-sky-400/30',
  },
  idea: {
    label: 'thread.kind.idea',
    hint: 'thread.hint.idea',
    tone: 'bg-amber-500/15 text-amber-300 ring-amber-400/30',
  },
  discussion: {
    label: 'thread.kind.discussion',
    hint: 'thread.hint.discussion',
    tone: 'bg-violet-500/15 text-violet-300 ring-violet-400/30',
  },
  tip: {
    label: 'thread.kind.tip',
    hint: 'thread.hint.tip',
    tone: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/30',
  },
};

/** Each way to sort a space's threads, by the key of its name. */
export const SORTS: Record<ThreadSort, MessageKey> = {
  active: 'space.sort.active',
  new: 'space.sort.new',
  top: 'space.sort.top',
  unanswered: 'space.sort.unanswered',
};

/** The sort named in a space's address, or Active when it names none we know. */
export function sortFrom(param: string | null): ThreadSort {
  return param && Object.hasOwn(SORTS, param) ? (param as ThreadSort) : 'active';
}

/** A space's address with its sort, leaving Active, the usual one, unsaid. */
export function sortedSpaceHref(workspaceId: string, spaceId: string, sort: ThreadSort): string {
  const base = `/workspaces/${workspaceId}/spaces/${spaceId}`;
  return sort === 'active' ? base : `${base}?sort=${sort}`;
}

export const PERIODS: Record<LeaderPeriod, MessageKey> = {
  week: 'spaces.period.week',
  month: 'spaces.period.month',
  all: 'spaces.period.all',
};

export type ReplyNode = Reply & { children: ReplyNode[] };

/**
 * Replies as a tree, each under the reply it answers, oldest first at
 * every level. A reply whose parent is not in the list (past what was
 * loaded) sits at the top level rather than being lost.
 */
export function nestReplies(replies: readonly Reply[]): ReplyNode[] {
  const nodes = new Map<string, ReplyNode>(
    replies.map((reply) => [reply.id, { ...reply, children: [] }]),
  );
  const roots: ReplyNode[] = [];
  for (const reply of replies) {
    const node = nodes.get(reply.id)!;
    const parent = reply.parentId ? nodes.get(reply.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

/** Every reply under a node, at any depth: what "Hide" hides. */
export function descendants(node: ReplyNode): number {
  return node.children.reduce((sum, child) => sum + 1 + descendants(child), 0);
}

/** "1 reply", "0 replies": a count of replies, a zero said as a number. */
export function countReplies(count: number, locale: Locale = 'en'): string {
  return translatePlural(locale, 'space.replies', count);
}

/** "3 replies", "1 reply", "No replies yet". */
export function repliesLine(count: number, locale: Locale = 'en'): string {
  return count === 0 ? translate(locale, 'space.noReplies') : countReplies(count, locale);
}

/** "14 helpful · 3 answers", leaving out a zero. */
export function leaderLine(helpful: number, answers: number, locale: Locale = 'en'): string {
  const parts = [
    helpful > 0 ? translatePlural(locale, 'spaces.helpfulCount', helpful) : '',
    answers > 0 ? translatePlural(locale, 'spaces.answers', answers) : '',
  ].filter(Boolean);
  return parts.join(' · ');
}

/** A text field in the spaces forms. */
export const FIELD =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/** Open spaces first, as listed; archived ones apart, for the fold at the foot. */
export function openAndArchived<T extends { archivedAt: string | Date | null }>(
  spaces: readonly T[],
): { open: T[]; archived: T[] } {
  return {
    open: spaces.filter((space) => !space.archivedAt),
    archived: spaces.filter((space) => space.archivedAt),
  };
}

/** An issue someone could link to a thread, as the picker lists it. */
export type IssueChoice = { id: string; title: string; key: string | null };

/** How many issues the link picker lists at once. */
const ISSUE_CHOICES_SHOWN = 6;

/** Whether typed words are an issue key, such as web-12. */
export function looksLikeIssueKey(typed: string): boolean {
  return /^[A-Za-z][A-Za-z0-9]{0,9}-\d{1,9}$/.test(typed.trim());
}

/**
 * The issues the link picker offers: the one a typed key names first, then
 * what the search found, each once, none already linked, a few at most.
 */
export function issueChoices(
  byKey: IssueChoice | null,
  found: readonly IssueChoice[],
  linkedIds: ReadonlySet<string>,
): IssueChoice[] {
  const seen = new Set<string>();
  const choices: IssueChoice[] = [];
  for (const choice of [...(byKey ? [byKey] : []), ...found]) {
    if (seen.has(choice.id) || linkedIds.has(choice.id)) continue;
    seen.add(choice.id);
    choices.push(choice);
    if (choices.length === ISSUE_CHOICES_SHOWN) break;
  }
  return choices;
}
