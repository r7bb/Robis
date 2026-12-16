'use client';

import { useEffect, useRef, useState } from 'react';
import { useUnreadInTitle } from '../lib/unread-title.ts';
import { useInboxView } from '../lib/use-inbox-view.ts';
import { InboxList } from './inbox-list.tsx';

/**
 * Inbox for the signed-in user.
 *
 * Scoped by recipient rather than workspace, because notifications span every
 * workspace you belong to; each entry links back into the one it came from.
 */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const view = useInboxView(open);

  // Close on an outside click or Escape, the way a menu is expected to behave.
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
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

  const { unread } = view;
  const anyUnread = (unread ?? 0) > 0;
  // A small bump when the count goes up, never on load and never as it falls.
  const bump = useBumpOnRise(unread);
  // The same count in the tab's title, and on the installed app's icon.
  useUnreadInTitle(unread);

  // Signed out, or the API is unreachable: show nothing rather than an error.
  if (view.inbox.isError) return null;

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
          <InboxList
            view={view}
            layout="panel"
            heading={<span className="text-sm font-semibold text-content">Notifications</span>}
            onEntryOpen={() => setOpen(false)}
          />
        </div>
      )}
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
