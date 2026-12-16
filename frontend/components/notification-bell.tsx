'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type PanelPlace, panelBelow } from '../lib/panel-place.ts';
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
  const place = usePanelPlace(open, containerRef);

  // Close on an outside click or Escape, the way a menu is expected to behave.
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    // The panel stays where it opened, so moving the page or the window under it closes it.
    const onMoved = () => setOpen(false);

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onMoved);
    window.addEventListener('resize', onMoved);
    return () => {
      window.removeEventListener('scroll', onMoved);
      window.removeEventListener('resize', onMoved);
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
        // In the top layer, above every card and banner on the page, whatever they stack in.
        <div
          ref={place.panel}
          popover="manual"
          style={place.style}
          className="fixed inset-auto z-50 m-0 overflow-hidden rounded-2xl border border-line bg-raised p-0 text-content shadow-xl md:rounded-lg"
        >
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

/**
 * The open panel lifted into the browser's top layer and set just under
 * the button (panel-place.ts). Lifted, nothing on the page can cover it:
 * a hero that stacks on its own, or a card that rises in, once drew over
 * the panel on a phone. A browser without popovers still gets it fixed
 * on top, as before.
 */
function usePanelPlace(open: boolean, anchor: React.RefObject<HTMLElement | null>) {
  const panel = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<PanelPlace | null>(null);

  useLayoutEffect(() => {
    const element = panel.current;
    const button = anchor.current;
    if (!open || !element || !button) {
      setAt(null);
      return;
    }
    setAt(panelBelow(button.getBoundingClientRect(), window.innerWidth));
    try {
      element.showPopover?.();
    } catch {
      // Already open, or popovers unknown here: the fixed panel shows as it is.
    }
  }, [open, anchor]);

  const style: React.CSSProperties = at
    ? {
        top: at.top,
        left: at.left ?? 'auto',
        right: at.right,
        width: at.width ?? 'auto',
        maxHeight: `calc(100dvh - ${at.top + 8}px)`,
      }
    : { visibility: 'hidden' };
  return { panel, style };
}
