'use client';

import { contracts, type Role } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type KeyboardEvent as ReactKeyboardEvent, type ReactNode, useRef } from 'react';
import { call, type NotificationItem } from '../lib/api.ts';
import { localToday } from '../lib/due-date.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import type { Locale } from '../lib/i18n/locales.ts';
import type { MessageKey } from '../lib/i18n/messages/en.ts';
import { mayReplyTo, type ReplyTarget, replyTargetOf } from '../lib/inbox-reply.ts';
import {
  groupInbox,
  INBOX_TAB_KEYS,
  INBOX_TABS,
  type InboxTab,
  isInboxClear,
  splitInbox,
  unreadEntries,
  waitingElsewhere,
} from '../lib/inbox-tabs.ts';
import { isDismissKey, isReplyKey, isSnoozeKey, isUndoKey, listStep } from '../lib/list-keys.ts';
import { priorityGlance, whyPriority } from '../lib/priority-inbox.ts';
import type { SwipeTriage } from '../lib/swipe-triage.ts';
import type { InboxView } from '../lib/use-inbox-view.ts';
import { useMinute } from '../lib/use-minute.ts';
import { useSwipeTriage } from '../lib/use-swipe-triage.ts';
import { InboxClear } from './inbox-clear.tsx';
import { InboxEntry } from './inbox-entry.tsx';

const EMPTY_LINES: Record<InboxTab, MessageKey> = {
  priority: 'inbox.empty.priority',
  other: 'inbox.empty.other',
  later: 'inbox.empty.later',
};

/** Where the list is drawn: in the bell's panel, or as a page of its own. */
export type InboxLayout = 'panel' | 'page';

/** How each layout dresses the same parts; the page has room, and fingers. */
const LOOK: Record<
  InboxLayout,
  { header: string; markAll: string; body: string; list: string; roomyTabs: boolean }
> = {
  panel: {
    header: 'flex items-center justify-between border-b border-line px-4 py-2',
    markAll: 'text-xs text-muted hover:text-content',
    body: '',
    list: 'max-h-[55dvh] divide-y divide-line overflow-y-auto overscroll-contain md:max-h-96',
    roomyTabs: false,
  },
  page: {
    header: 'flex min-h-11 items-center justify-between gap-3 px-4 pb-3 sm:px-0',
    markAll:
      'inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft md:min-h-0 md:py-1.5',
    body: 'overflow-hidden border-y border-line bg-raised sm:rounded-lg sm:border',
    list: 'divide-y divide-line',
    roomyTabs: true,
  },
};

type Group = { lead: { id: string }; rest: readonly { id: string }[] };

/**
 * The reader's role in each workspace they are in, for who may answer
 * where: the inbox spans every workspace, so one role will not do. A
 * workspace missing here is one they left, and nothing in it is answered.
 */
function useWorkspaceRoles(): ReadonlyMap<string, Role> | undefined {
  const workspaces = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => call(contracts['workspaces.list']),
  });
  const list = workspaces.data?.workspaces;
  return list ? new Map(list.map((one) => [one.id, one.role])) : undefined;
}

/** Where an answer to this entry goes, if it can be answered from here and the reader may. */
function replyTargetFor(
  item: NotificationItem,
  roles: ReadonlyMap<string, Role> | undefined,
): ReplyTarget | null {
  const target = replyTargetOf(item);
  if (!target || !roles) return null;
  return mayReplyTo(target, roles.get(target.workspaceId)) ? target : null;
}

/** Every entry a group stands for: its newest and any folded under it. */
const idsOf = (group: Group) => [group.lead.id, ...group.rest.map((one) => one.id)];

/**
 * The inbox itself: a heading with Mark all read, the Priority, Other and
 * Later tabs, the list with its keys and swipes, and Undo under it. The
 * bell's panel and the Inbox page both draw it from a `useInboxView`.
 */
export function InboxList({
  view,
  heading,
  layout,
  onEntryOpen,
  above,
}: {
  /** The inbox to show, from `useInboxView`. */
  view: InboxView;
  /** What heads it: the panel's name, or the page's own heading. */
  heading: ReactNode;
  layout: InboxLayout;
  /** Between the heading and the list: the page's way to catch up one card at a time. */
  above?: ReactNode;
  /** After an entry is opened (and marked read): the panel shuts. */
  onEntryOpen?: () => void;
}) {
  const queryClient = useQueryClient();
  const { t, locale } = useT();
  const listRef = useRef<HTMLUListElement>(null);
  const { tab, setTab, done, held } = view;
  const look = LOOK[layout];

  const markRead = useMutation({
    mutationFn: (id: string) =>
      call(contracts['notifications.read'], { params: { notificationId: id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const markAllRead = useMutation({
    mutationFn: () => call(contracts['notifications.readAll']),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  // The reader's own day, for what is due, and a clock that moves on each
  // minute, so a meeting about to start turns to on now and leaves when done.
  const today = localToday();
  const minute = useMinute();
  const now = minute?.getTime() ?? Date.now();
  const all = view.inbox.data?.notifications ?? [];
  const split = splitInbox(
    all.filter((item) => !held.has(item.id)),
    now,
    today,
  );
  const items = split[tab].items;
  // Comments on one issue are one entry (inbox-tabs.ts), done together.
  const groups = groupInbox(items);
  // Each tab's count, as its entries show: a fold of comments on one issue counts once.
  const tabUnread = {
    priority: unreadEntries(split.priority.items),
    other: unreadEntries(split.other.items),
    later: unreadEntries(split.later.items),
  };
  const glance = tab === 'priority' ? priorityGlance(items, today, now, locale) : null;
  const markDone = (group: Group) => done.done(idsOf(group));
  const roles = useWorkspaceRoles();
  // A folded group is read as one: every comment in it.
  const readAll = (group: readonly NotificationItem[]) => {
    for (const one of group) {
      if (!one.readAt) markRead.mutate(one.id);
    }
  };

  // A finger's swipe on an entry: right for done, left to snooze (as H does).
  useSwipeTriage(
    listRef,
    (entryId: string, action: SwipeTriage) => {
      const group = groups.find(({ lead }) => lead.id === entryId);
      if (!group) return;
      if (action === 'done') markDone(group);
      else openSnooze(listRef.current?.querySelector(`[data-entry-id="${entryId}"]`) ?? null);
    },
    groups.length > 0 ? tab : null,
  );

  return (
    <>
      <div className={look.header}>
        {heading}
        {(view.unread ?? 0) > 0 && (
          <button type="button" onClick={() => markAllRead.mutate()} className={look.markAll}>
            {t('inbox.markAllRead')}
          </button>
        )}
      </div>
      {above}

      <div className={look.body}>
        <InboxTabs current={tab} unread={tabUnread} onChoose={setTab} roomy={look.roomyTabs} />

        {glance ? (
          <p className="flex items-center gap-1.5 border-b border-line bg-surface/60 px-4 py-2 text-xs text-muted">
            <span className="font-medium text-content">{t('inbox.first')}</span> {glance}
          </p>
        ) : null}

        {isInboxClear(tab, items.length, view.inbox.data !== undefined) ? (
          <InboxClear
            line={t(EMPTY_LINES.priority)}
            elsewhere={elsewhereFrom(tabUnread, setTab, locale, t)}
          />
        ) : items.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-faint">{t(EMPTY_LINES[tab])}</p>
        ) : (
          <ul
            ref={listRef}
            aria-label={t('inbox.listLabel')}
            onKeyDown={(event) => onListKey(event, groups, markDone, done.undo)}
            className={look.list}
          >
            {groups.map(({ lead, rest }) => (
              <InboxEntry
                key={lead.id}
                item={lead}
                more={rest.length}
                why={tab === 'priority' ? whyPriority(lead, today, now, locale) : null}
                replyTarget={replyTargetFor(lead, roles)}
                onOpen={() => {
                  readAll([lead, ...rest]);
                  onEntryOpen?.();
                }}
                onDone={() => markDone({ lead, rest })}
                onReplied={() => readAll([lead, ...rest])}
              />
            ))}
          </ul>
        )}
        <InboxFooter
          listed={items.length > 0}
          held={done.held.length}
          failed={done.failed}
          onUndo={done.undo}
        />
      </div>
    </>
  );
}

/**
 * Under the list: Undo while entries just marked done can still come back,
 * a word if one could not be, and otherwise the keys (or, on a phone, the
 * swipes) that work on it.
 */
function InboxFooter({
  listed,
  held,
  failed,
  onUndo,
}: {
  /** Whether the list has entries. */
  listed: boolean;
  /** How many entries are marked done and can still be taken back. */
  held: number;
  failed: boolean;
  onUndo: () => void;
}) {
  const { t, plural } = useT();
  return (
    <>
      <div role="status" aria-live="polite">
        {held > 0 ? (
          <div className="flex items-center justify-between gap-3 border-t border-line bg-surface px-4 py-2 text-xs text-content">
            <span>{plural('inbox.done', held)}</span>
            <button
              type="button"
              onClick={onUndo}
              className="rounded-md px-2 py-1 font-medium text-accent-soft transition-colors hover:bg-raised"
            >
              {t('inbox.undo')}
            </button>
          </div>
        ) : null}
      </div>
      {failed ? (
        <p role="alert" className="border-t border-line px-4 py-2 text-xs text-danger-soft">
          {t('inbox.doneFailed')}
        </p>
      ) : null}
      {listed && held === 0 ? (
        <p
          aria-hidden="true"
          className="border-t border-line px-4 py-1.5 text-[0.625rem] text-faint"
        >
          <span className="md:hidden">{t('inbox.swipes')}</span>
          <span className="hidden md:inline">{t('inbox.keys')}</span>
        </p>
      ) : null}
    </>
  );
}

/** The entries' own links in the list, in order: what the keys move between. */
function entryLinks(within: Element | null): HTMLElement[] {
  return [...(within?.querySelectorAll<HTMLElement>('[data-entry-link]') ?? [])];
}

/** Opens an entry's reply box, if it has one; the box puts focus in its field. */
function openReply(entry: Element | null) {
  entry?.querySelector<HTMLElement>('[data-reply][aria-expanded="false"]')?.click();
}

/** Opens an entry's snooze choices (or brings it back), focus on the first of them. */
function openSnooze(entry: Element | null) {
  entry?.querySelector<HTMLElement>('[data-snooze]')?.click();
  requestAnimationFrame(() =>
    entry?.querySelector<HTMLElement>('[data-snooze-choices] button')?.focus(),
  );
}

/**
 * Keys on the list (list-keys.ts): up and down, or J and K, between entries,
 * Home and End to the ends, R answers the one in hand where it was said, H
 * snoozes it, E or Delete marks it done, focus going on to the next, and Z
 * takes that back while it can.
 */
function onListKey(
  event: ReactKeyboardEvent<HTMLUListElement>,
  groups: readonly Group[],
  markDone: (group: Group) => void,
  undo: () => void,
) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  // Words typed in a snooze's "Or type when", or in a reply, are words, not keys for the list.
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
    return;
  }
  const links = entryLinks(event.currentTarget);
  const at = links.indexOf(document.activeElement as HTMLElement);
  if (isUndoKey(event.key)) {
    event.preventDefault();
    undo();
    return;
  }
  if (at >= 0 && isReplyKey(event.key)) {
    event.preventDefault();
    openReply(links[at]!.closest('li'));
    return;
  }
  if (at < 0 || !(isSnoozeKey(event.key) || isDismissKey(event.key))) {
    const to = listStep(event.key, at, links.length);
    if (to === null) return;
    event.preventDefault();
    links[to]?.focus();
    return;
  }
  event.preventDefault();
  if (isSnoozeKey(event.key)) {
    openSnooze(links[at]!.closest('li'));
    return;
  }
  const group = groups[at];
  if (group) markDone(group);
  (links[at + 1] ?? links[at - 1])?.focus();
}

/** A tab's size: small in the panel, a finger's height on the page below `md`. */
const TAB_SIZE = {
  snug: 'px-2 pb-1.5 text-xs',
  roomy:
    'inline-flex min-h-11 items-center px-3 text-sm md:inline-block md:min-h-0 md:px-2 md:pb-1.5 md:text-xs',
};

/**
 * Priority and Other, as a tab strip: the arrow keys move between them and
 * only the chosen one is in the Tab order. Each shows its unread count.
 */
function InboxTabs({
  current,
  unread: counts,
  onChoose,
  roomy,
}: {
  current: InboxTab;
  /** Each tab's unread entries, as shown. */
  unread: Record<InboxTab, number>;
  onChoose: (tab: InboxTab) => void;
  /** Taller tabs, for a finger, on the page. */
  roomy: boolean;
}) {
  const { t } = useT();
  const size = roomy ? TAB_SIZE.roomy : TAB_SIZE.snug;
  return (
    <div
      role="tablist"
      aria-label={t('inbox.tabs')}
      className="flex gap-1 border-b border-line px-3 pt-2"
      onKeyDown={(event) => onTabKey(event, current, onChoose)}
    >
      {INBOX_TABS.map((tab) => {
        const selected = tab === current;
        const unread = counts[tab];
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            data-tab={tab}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChoose(tab)}
            className={`-mb-px border-b-2 ${size} font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
              selected
                ? 'border-accent text-content'
                : 'border-transparent text-faint hover:text-muted'
            }`}
          >
            {t(INBOX_TAB_KEYS[tab])}
            {unread > 0 ? <span className="ml-1.5 text-faint">{unread}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** Keys on the tab strip: left and right between tabs, Home and End, down into the list. */
function onTabKey(
  event: ReactKeyboardEvent<HTMLDivElement>,
  current: InboxTab,
  onChoose: (tab: InboxTab) => void,
) {
  // Down from the tabs goes on into the list below.
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    entryLinks(event.currentTarget.parentElement)[0]?.focus();
    return;
  }
  const step = { ArrowRight: 1, ArrowLeft: -1, Home: 0, End: 0 }[event.key];
  if (step === undefined) return;
  event.preventDefault();
  // Kept now: the event's target is gone by the time the frame runs.
  const list = event.currentTarget;
  const at = INBOX_TABS.indexOf(current);
  const index =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? INBOX_TABS.length - 1
        : (at + step + INBOX_TABS.length) % INBOX_TABS.length;
  const next = INBOX_TABS[index]!;
  onChoose(next);
  requestAnimationFrame(() => list.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus());
}

/** The clear Priority tab's pointer to unread entries in Other, if any. */
function elsewhereFrom(
  unread: Record<InboxTab, number>,
  onChoose: (tab: InboxTab) => void,
  locale: Locale,
  t: (key: MessageKey) => string,
) {
  const waiting = waitingElsewhere(unread, locale);
  if (!waiting) return null;
  return {
    line: waiting.line,
    name: t(INBOX_TAB_KEYS[waiting.tab]),
    onOpen: () => onChoose(waiting.tab),
  };
}
