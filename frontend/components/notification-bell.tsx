'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState } from 'react';
import { call } from '../lib/api.ts';
import {
  groupInbox,
  INBOX_TAB_NAMES,
  INBOX_TABS,
  type InboxTab,
  splitInbox,
  unreadEntries,
} from '../lib/inbox-tabs.ts';
import { announceInbox, INBOX_TOGGLE, INBOX_TOGGLE_ATTR } from '../lib/inbox-toggle.ts';
import { isDismissKey, isSnoozeKey, listStep } from '../lib/list-keys.ts';
import { useUnreadInTitle } from '../lib/unread-title.ts';
import { useInbox } from '../lib/use-inbox.ts';
import { InboxEntry } from './inbox-entry.tsx';

const EMPTY_LINES: Record<InboxTab, string> = {
  priority:
    'Nothing needs you. Mentions, issues given to you, invitations and meeting changes land here.',
  other: 'Nothing else yet. Comments on your issues, replies in spaces and suggestions land here.',
  later: 'Nothing snoozed. Snooze an entry to have it come back when it suits you.',
};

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

  const dismiss = useMutation({
    mutationFn: (id: string) =>
      call(contracts['notifications.delete'], { params: { notificationId: id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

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

  // A small bump when the count goes up, never on load and never as it falls.
  const bump = useBumpOnRise(inbox.data ? inbox.data.unreadCount : null);
  // The same count in the tab's title, and on the installed app's icon.
  useUnreadInTitle(inbox.data ? inbox.data.unreadCount : null);
  // Signed out, or the API is unreachable: show nothing rather than an error.
  if (inbox.isError) return null;

  const unread = inbox.data?.unreadCount ?? 0;
  const split = splitInbox(inbox.data?.notifications ?? []);
  const items = split[tab].items;
  // Comments on one issue are one entry (inbox-tabs.ts), dismissed together.
  const groups = groupInbox(items);
  // Each tab's count, as its entries show: a fold of comments on one issue counts once.
  const tabUnread = {
    priority: unreadEntries(split.priority.items),
    other: unreadEntries(split.other.items),
    later: unreadEntries(split.later.items),
  };
  const dismissAll = (entries: readonly { id: string }[]) => {
    for (const one of entries) dismiss.mutate(one.id);
  };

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
        {unread > 0 && (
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
        <div className="absolute right-0 z-10 mt-2 w-96 overflow-hidden rounded-lg border border-line bg-raised shadow-xl max-md:fixed max-md:inset-x-2 max-md:bottom-[calc(5rem+env(safe-area-inset-bottom))] max-md:z-40 max-md:mt-0 max-md:w-auto max-md:rounded-2xl">
          <div className="flex items-center justify-between border-b border-line px-4 py-2">
            <span className="text-xs font-medium uppercase tracking-wide text-faint">
              Notifications
            </span>

            {unread > 0 && (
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

          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-faint">{EMPTY_LINES[tab]}</p>
          ) : (
            <ul
              aria-label="Notifications: up and down to move, H to snooze, Delete to dismiss"
              onKeyDown={(event) => onListKey(event, groups, dismissAll)}
              className="max-h-96 divide-y divide-line overflow-y-auto overscroll-contain max-md:max-h-[55dvh]"
            >
              {groups.map(({ lead, rest }) => (
                <InboxEntry
                  key={lead.id}
                  item={lead}
                  more={rest.length}
                  onOpen={() => {
                    // A folded group is read as one: every comment in it.
                    for (const one of [lead, ...rest]) {
                      if (!one.readAt) markRead.mutate(one.id);
                    }
                    setOpen(false);
                  }}
                  onDismiss={() => dismissAll([lead, ...rest])}
                />
              ))}
            </ul>
          )}
          {items.length > 0 ? (
            <p
              aria-hidden="true"
              className="border-t border-line px-4 py-1.5 text-[10px] text-faint"
            >
              ↑ ↓ to move · Enter opens · H snoozes · Delete dismisses
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** The entries' own links in the panel, in order: what the keys move between. */
function entryLinks(within: Element | null): HTMLElement[] {
  return [...(within?.querySelectorAll<HTMLElement>('[data-entry-link]') ?? [])];
}

/**
 * Keys on the list (list-keys.ts): up and down, or J and K, between entries,
 * Home and End to the ends, H snoozes the one in hand, and Delete dismisses
 * it, focus going on to the next.
 */
function onListKey(
  event: ReactKeyboardEvent<HTMLUListElement>,
  groups: readonly { lead: { id: string }; rest: readonly { id: string }[] }[],
  dismiss: (entries: readonly { id: string }[]) => void,
) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const links = entryLinks(event.currentTarget);
  const at = links.indexOf(document.activeElement as HTMLElement);
  // H opens the entry's snooze choices (or brings it back), focus on the first.
  if (isSnoozeKey(event.key) && at >= 0) {
    event.preventDefault();
    const entry = links[at]!.closest('li');
    entry?.querySelector<HTMLElement>('[data-snooze]')?.click();
    requestAnimationFrame(() =>
      entry?.querySelector<HTMLElement>('[data-snooze-choices] button')?.focus(),
    );
    return;
  }
  if (isDismissKey(event.key) && at >= 0) {
    event.preventDefault();
    const group = groups[at];
    if (group) dismiss([group.lead, ...group.rest]);
    (links[at + 1] ?? links[at - 1])?.focus();
    return;
  }
  const to = listStep(event.key, at, links.length);
  if (to === null) return;
  event.preventDefault();
  links[to]?.focus();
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
