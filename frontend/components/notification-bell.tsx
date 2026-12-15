'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState } from 'react';
import { call } from '../lib/api.ts';
import { localToday } from '../lib/due-date.ts';
import {
  groupInbox,
  INBOX_TAB_NAMES,
  INBOX_TABS,
  type InboxTab,
  splitInbox,
  unreadAmong,
  unreadEntries,
} from '../lib/inbox-tabs.ts';
import { announceInbox, INBOX_TOGGLE, INBOX_TOGGLE_ATTR } from '../lib/inbox-toggle.ts';
import { isDismissKey, isSnoozeKey, isUndoKey, listStep } from '../lib/list-keys.ts';
import { priorityGlance, whyPriority } from '../lib/priority-inbox.ts';
import type { SwipeTriage } from '../lib/swipe-triage.ts';
import { useUnreadInTitle } from '../lib/unread-title.ts';
import { useInbox } from '../lib/use-inbox.ts';
import { useInboxDone } from '../lib/use-inbox-done.ts';
import { useSwipeTriage } from '../lib/use-swipe-triage.ts';
import { InboxEntry } from './inbox-entry.tsx';

const EMPTY_LINES: Record<InboxTab, string> = {
  priority:
    'Nothing needs you right now. Mentions, work given to you, and anything due or waiting on you lands here, most pressing first.',
  other: 'Nothing else yet. Comments on your issues, replies in spaces and suggestions land here.',
  later: 'Nothing snoozed. Snooze an entry to have it come back when it suits you.',
};

type Group = { lead: { id: string }; rest: readonly { id: string }[] };

/** Every entry a group stands for: its newest and any folded under it. */
const idsOf = (group: Group) => [group.lead.id, ...group.rest.map((one) => one.id)];

/**
 * Inbox for the signed-in user.
 *
 * Scoped by recipient rather than workspace, because notifications span every
 * workspace you belong to; each entry links back into the one it came from.
 */
export function NotificationBell() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<InboxTab>('priority');
  const containerRef = useRef<HTMLDivElement>(null);

  const inbox = useInbox();

  const markRead = useMutation({
    mutationFn: (id: string) =>
      call(contracts['notifications.read'], { params: { notificationId: id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  // Done, with a moment to take it back (use-inbox-done.ts).
  const done = useInboxDone(open);
  const listRef = useRef<HTMLUListElement>(null);

  const markAllRead = useMutation({
    mutationFn: () => call(contracts['notifications.readAll']),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  // Read afresh on opening: between polls the list could be some seconds behind.
  const { refetch } = inbox;
  useEffect(() => {
    if (open) void refetch();
  }, [open, refetch]);

  // Close on an outside click or Escape, the way a menu is expected to behave.
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Element;
      // The phone's Inbox tab toggles it itself; closing here first would reopen it.
      if (target.closest?.(`[${INBOX_TOGGLE_ATTR}]`)) return;
      if (!containerRef.current?.contains(target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // The phone's Inbox tab, in the bar at the bottom, opens it and is told when it opens or shuts.
  useEffect(() => {
    const toggle = () => setOpen((value) => !value);
    window.addEventListener(INBOX_TOGGLE, toggle);
    return () => window.removeEventListener(INBOX_TOGGLE, toggle);
  }, []);
  useEffect(() => announceInbox(open), [open]);

  // What is held as done is out of the list and the count while Undo is offered.
  const held = new Set(done.held);
  const all = inbox.data?.notifications ?? [];
  const unread = inbox.data ? Math.max(0, inbox.data.unreadCount - unreadAmong(all, held)) : null;
  const anyUnread = (unread ?? 0) > 0;
  // A small bump when the count goes up, never on load and never as it falls.
  const bump = useBumpOnRise(unread);
  // The same count in the tab's title, and on the installed app's icon.
  useUnreadInTitle(unread);

  // The reader's own day, for what is due; only read once the list is open.
  const today = open ? localToday() : '';
  const split = splitInbox(
    all.filter((item) => !held.has(item.id)),
    Date.now(),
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
  const glance = tab === 'priority' ? priorityGlance(items, today) : null;
  const markDone = (group: Group) => done.done(idsOf(group));

  // A finger's swipe on an entry: right for done, left to snooze (as H does).
  useSwipeTriage(
    listRef,
    (entryId: string, action: SwipeTriage) => {
      const group = groups.find(({ lead }) => lead.id === entryId);
      if (!group) return;
      if (action === 'done') markDone(group);
      else openSnooze(listRef.current?.querySelector(`[data-entry-id="${entryId}"]`) ?? null);
    },
    open && groups.length > 0 ? tab : null,
  );

  // Signed out, or the API is unreachable: show nothing rather than an error.
  if (inbox.isError) return null;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        // In a workspace on a phone, the Inbox tab at the bottom stands for it (globals.css).
        className="inbox-bell relative rounded-md px-2 py-1 text-sm text-muted hover:text-content"
      >
        {/* Named by its own words, the count read as "N unread" (C9). */}
        Inbox
        {anyUnread && (
          <span
            data-bump={bump.on || undefined}
            onAnimationEnd={bump.done}
            className="ml-1.5 inline-block rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-accent-contrast"
          >
            {unread}
            <span className="sr-only"> unread</span>
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-2 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 overflow-hidden rounded-2xl border border-line bg-raised shadow-xl md:absolute md:inset-x-auto md:bottom-auto md:right-0 md:z-10 md:mt-2 md:w-96 md:rounded-lg">
          <div className="flex items-center justify-between border-b border-line px-4 py-2">
            <span className="text-sm font-semibold text-content">Notifications</span>

            {anyUnread && (
              <button
                type="button"
                onClick={() => markAllRead.mutate()}
                className="text-xs text-muted hover:text-content"
              >
                Mark all read
              </button>
            )}
          </div>

          <InboxTabs current={tab} unread={tabUnread} onChoose={setTab} />

          {glance ? (
            <p className="flex items-center gap-1.5 border-b border-line bg-surface/60 px-4 py-2 text-xs text-muted">
              <span className="font-medium text-content">First:</span> {glance}
            </p>
          ) : null}

          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-faint">{EMPTY_LINES[tab]}</p>
          ) : (
            <ul
              ref={listRef}
              aria-label="Notifications: up and down to move, E for done, H to snooze, Z to undo"
              onKeyDown={(event) => onListKey(event, groups, markDone, done.undo)}
              className="max-h-[55dvh] divide-y divide-line overflow-y-auto overscroll-contain md:max-h-96"
            >
              {groups.map(({ lead, rest }) => (
                <InboxEntry
                  key={lead.id}
                  item={lead}
                  more={rest.length}
                  why={tab === 'priority' ? whyPriority(lead, today) : null}
                  onOpen={() => {
                    // A folded group is read as one: every comment in it.
                    for (const one of [lead, ...rest]) {
                      if (!one.readAt) markRead.mutate(one.id);
                    }
                    setOpen(false);
                  }}
                  onDone={() => markDone({ lead, rest })}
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
      )}
    </div>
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
  return (
    <>
      <div role="status" aria-live="polite">
        {held > 0 ? (
          <div className="flex items-center justify-between gap-3 border-t border-line bg-surface px-4 py-2 text-xs text-content">
            <span>{held === 1 ? 'Marked done' : `${held} marked done`}</span>
            <button
              type="button"
              onClick={onUndo}
              className="rounded-md px-2 py-1 font-medium text-accent-soft transition-colors hover:bg-raised"
            >
              Undo
            </button>
          </div>
        ) : null}
      </div>
      {failed ? (
        <p role="alert" className="border-t border-line px-4 py-2 text-xs text-danger-soft">
          That could not be marked done, so it is back in the list.
        </p>
      ) : null}
      {listed && held === 0 ? (
        <p aria-hidden="true" className="border-t border-line px-4 py-1.5 text-[10px] text-faint">
          <span className="md:hidden">Swipe right for done, left to snooze</span>
          <span className="hidden md:inline">
            ↑ ↓ to move · Enter opens · E done · H snoozes · Z undoes
          </span>
        </p>
      ) : null}
    </>
  );
}

/** The entries' own links in the panel, in order: what the keys move between. */
function entryLinks(within: Element | null): HTMLElement[] {
  return [...(within?.querySelectorAll<HTMLElement>('[data-entry-link]') ?? [])];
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
 * Home and End to the ends, H snoozes the one in hand, E or Delete marks it
 * done, focus going on to the next, and Z takes that back while it can.
 */
function onListKey(
  event: ReactKeyboardEvent<HTMLUListElement>,
  groups: readonly Group[],
  markDone: (group: Group) => void,
  undo: () => void,
) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  // Words typed in a snooze's "Or type when" are words, not keys for the list.
  if (event.target instanceof HTMLInputElement) return;
  const links = entryLinks(event.currentTarget);
  const at = links.indexOf(document.activeElement as HTMLElement);
  if (isUndoKey(event.key)) {
    event.preventDefault();
    undo();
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

/**
 * Priority and Other, as a tab strip: the arrow keys move between them and
 * only the chosen one is in the Tab order. Each shows its unread count.
 */
function InboxTabs({
  current,
  unread: counts,
  onChoose,
}: {
  current: InboxTab;
  /** Each tab's unread entries, as shown. */
  unread: Record<InboxTab, number>;
  onChoose: (tab: InboxTab) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Notifications"
      className="flex gap-1 border-b border-line px-3 pt-2"
      onKeyDown={(event) => {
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
        requestAnimationFrame(() =>
          list.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus(),
        );
      }}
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
            className={`-mb-px border-b-2 px-2 pb-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
              selected
                ? 'border-accent text-content'
                : 'border-transparent text-faint hover:text-muted'
            }`}
          >
            {INBOX_TAB_NAMES[tab]}
            {unread > 0 ? <span className="ml-1.5 text-faint">{unread}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** True for one bump each time `count` rises, after the first value it is given. */
function useBumpOnRise(count: number | null): { on: boolean; done: () => void } {
  const last = useRef<number | null>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (count === null) return;
    if (last.current !== null && count > last.current) setOn(true);
    last.current = count;
  }, [count]);
  return { on, done: () => setOn(false) };
}
