'use client';

import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useT } from '../lib/i18n/locale-context.tsx';
import { keyCap } from '../lib/key-lines.ts';
import { placeMenu, stepMenu } from '../lib/overflow-fit.ts';
import { labelOf, type MenuAction } from '../lib/proxy-actions.ts';
import { Kbd } from './ui/kbd.tsx';

/** Where a menu opens: a point, with the menu starting there or ending there. */
export type MenuPoint = { x: number; y: number; align?: 'start' | 'end' };

/** How a menu closed: let go of (focus goes back), or by running an action (it went where that sent it). */
export type MenuClose = 'dismissed' | 'ran';

/** How long an action has to change its words (Copied, Starred) before the menu reads them again. */
const SETTLE_MS = 60;
/** How long those new words show before the menu closes. */
const FLASH_MS = 650;

type Placed = { left: number; top: number; origin: string };

/**
 * A menu of actions, opened at a point (a right click, a long press) or
 * under the button that opened it. It sits above everything, so no panel
 * or scrolling box clips it, and it keeps inside the window, opening to
 * the left or upwards when there is no room. Arrow keys, Home, End and a
 * first letter move through it; Escape, Tab, a click elsewhere, scrolling
 * or resizing let it go. An action that answers in its own words (Copied,
 * Starred) shows them a moment before the menu closes.
 */
export function ActionMenu({
  at,
  actions,
  label,
  onClose,
  header,
  opener,
  grow = false,
}: {
  at: MenuPoint | null;
  actions: readonly MenuAction[];
  label: string;
  onClose: (how: MenuClose) => void;
  /** The button that opens it, whose own press toggles it rather than counting as a click elsewhere. */
  opener?: React.RefObject<HTMLElement | null>;
  /** Shown above the actions, as a row of quick reactions. */
  header?: ReactNode;
  /** Grows out of what opened it, as a held tab's menu does, rather than just appearing. */
  grow?: boolean;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const [flash, setFlash] = useState<{ index: number; text: string } | null>(null);
  const busy = useRef(false);
  const timers = useRef<number[]>([]);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const element = menu.current;
    if (!element) return;
    // A new place (or none) starts afresh: nothing still running from the last one.
    for (const timer of timers.current) window.clearTimeout(timer);
    timers.current = [];
    busy.current = false;
    setFlash(null);
    if (!at) {
      if (isOpen(element)) element.hidePopover?.();
      setPlaced(null);
      return;
    }
    if (!isOpen(element)) element.showPopover?.();
    setPlaced(placeAt(at, element.getBoundingClientRect()));
  }, [at]);

  // Actions that arrive after it opened (a list still loading) change its size: placed again.
  const count = actions.length;
  useLayoutEffect(() => {
    const element = menu.current;
    if (!at || !element || !isOpen(element) || count === 0) return;
    setPlaced(placeAt(at, element.getBoundingClientRect()));
  }, [at, count]);

  // Focus goes in once it is placed and shown; a hidden menu cannot take it.
  useEffect(() => {
    const element = menu.current;
    if (!placed || !element || element.contains(document.activeElement)) return;
    items(element)[0]?.focus();
  }, [placed]);

  useLetGo(menu, at !== null, busy, close, opener);

  const later = (run: () => void, ms: number) => {
    timers.current.push(window.setTimeout(run, ms));
  };

  const choose = (action: MenuAction, index: number) => {
    busy.current = true;
    const target = action.target;
    if (!target) {
      const said = (text: string | undefined) => {
        if (!text) {
          close.current('ran');
          return;
        }
        setFlash({ index, text });
        later(() => close.current('ran'), FLASH_MS);
      };
      const result = action.run();
      if (result instanceof Promise) {
        result.then(
          () => said(action.done),
          () => said(action.failed),
        );
      } else {
        said(action.done);
      }
      return;
    }
    const before = labelOf(target);
    action.run();
    later(() => {
      const after = target.isConnected ? labelOf(target) : before;
      if (after === before || target.hasAttribute('aria-expanded')) {
        close.current('ran');
        return;
      }
      setFlash({ index, text: after });
      later(() => close.current('ran'), FLASH_MS);
    }, SETTLE_MS);
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const element = menu.current;
    if (!element) return;
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      close.current('dismissed');
      return;
    }
    const list = items(element);
    const now = list.indexOf(document.activeElement as HTMLElement);
    const next =
      stepMenu(Math.max(0, now), event.key, list.length) ?? byLetter(list, now, event.key);
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    list[next]?.focus();
  };

  return (
    <div
      ref={menu}
      popover="manual"
      role="menu"
      aria-label={label}
      data-grow={grow ? '' : undefined}
      onKeyDown={onKey}
      style={{
        left: placed?.left ?? 0,
        top: placed?.top ?? 0,
        transformOrigin: placed?.origin,
        visibility: placed ? 'visible' : 'hidden',
      }}
      className="action-menu fixed inset-auto m-0 max-h-[min(36rem,calc(100dvh-16px))] w-max min-w-44 max-w-[min(18rem,calc(100vw-16px))] overflow-y-auto overscroll-contain rounded-xl border border-line bg-raised p-1 text-content shadow-pop"
    >
      {at ? header : null}
      {at
        ? actions.map((action, index) => (
            <MenuRow
              key={`${action.group ?? ''}${action.label}`}
              heading={action.group !== actions[index - 1]?.group ? action.group : undefined}
              action={action}
              after={index > 0 && Boolean(action.danger) && !actions[index - 1]?.danger}
              flash={flash?.index === index ? flash.text : null}
              onChoose={() => choose(action, index)}
            />
          ))
        : null}
    </div>
  );
}

function MenuRow({
  action,
  heading,
  after,
  flash,
  onChoose,
}: {
  action: MenuAction;
  /** The heading of a new group starting here. */
  heading?: string;
  /** The first action that takes something away: set apart by a line. */
  after: boolean;
  flash: string | null;
  onChoose: () => void;
}) {
  const checkable = action.pressed !== undefined;
  const className = `flex w-full items-center gap-2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-[0.8125rem] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft motion-safe:active:scale-[0.98] ${
    action.danger
      ? 'text-danger-soft hover:bg-danger/10 focus:bg-danger/10'
      : 'text-muted hover:bg-content/5 hover:text-content focus:bg-content/5 focus:text-content'
  }`;
  const words = (
    <span aria-live="polite" className={flash ? 'text-accent-soft' : undefined}>
      {flash ?? action.label}
    </span>
  );
  // One key is a shortcut assistive tech can name; a key then another (P, 1) is not.
  const shortcut = action.keys?.length === 1 ? action.keys[0] : undefined;
  const keys = action.keys?.length ? <MenuKeys keys={action.keys} /> : null;
  return (
    <>
      {after ? <hr className="my-1 border-line/60" /> : null}
      {heading ? (
        <p className="mt-1 border-t border-line/60 px-2.5 pb-1 pt-2 text-xs font-medium text-faint">
          {heading}
        </p>
      ) : null}
      {checkable ? (
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={action.pressed}
          aria-keyshortcuts={shortcut}
          tabIndex={-1}
          onClick={onChoose}
          className={className}
        >
          {words}
          <span aria-hidden="true" className="ml-auto flex items-center gap-2 pl-4">
            {keys}
            {/* Kept as wide when not ticked, so the keys line up down the menu. */}
            <span className="w-3 text-accent-soft">{action.pressed ? '✓' : null}</span>
          </span>
        </button>
      ) : (
        <button
          type="button"
          role="menuitem"
          aria-keyshortcuts={shortcut}
          tabIndex={-1}
          onClick={onChoose}
          className={className}
        >
          {words}
          {keys ? (
            <span aria-hidden="true" className="ml-auto pl-4">
              {keys}
            </span>
          ) : null}
        </button>
      )}
    </>
  );
}

/** An action's shortcut as keycaps, in the reader's language (Mayús for Shift). */
function MenuKeys({ keys }: { keys: readonly string[] }) {
  const { locale } = useT();
  return (
    <span className="flex items-center gap-0.5">
      {keys.map((key, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a sequence can repeat a key, and never reorders
        <Kbd key={index}>{keyCap(key, locale)}</Kbd>
      ))}
    </span>
  );
}

/**
 * Let the menu go on a click elsewhere, focus leaving it, the reader scrolling
 * (a wheel or a finger, not the page moving itself, as a chat keeping to its
 * newest message does) or a resize, unless an action is running.
 */
function useLetGo(
  menu: React.RefObject<HTMLDivElement | null>,
  open: boolean,
  busy: React.RefObject<boolean>,
  close: React.RefObject<(how: MenuClose) => void>,
  opener: React.RefObject<HTMLElement | null> | undefined,
) {
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      if (busy.current) return;
      const element = menu.current;
      if (!(event.target instanceof Node)) return;
      if (element?.contains(event.target) || opener?.current?.contains(event.target)) return;
      close.current('dismissed');
    };
    const left = (event: FocusEvent) => {
      if (busy.current) return;
      const element = menu.current;
      const to = event.relatedTarget;
      if (element && to instanceof Node && element.contains(to)) return;
      // Focus gone to nothing (a click on the page's background) is the pointer's to handle.
      if (to === null) return;
      close.current('dismissed');
    };
    // A phone's bars sliding away change only the height: only a new width moves things.
    const width = window.innerWidth;
    const resized = () => {
      if (!busy.current && window.innerWidth !== width) close.current('dismissed');
    };
    const element = menu.current;
    document.addEventListener('pointerdown', away, true);
    window.addEventListener('wheel', away, { capture: true, passive: true });
    window.addEventListener('touchmove', away, { capture: true, passive: true });
    window.addEventListener('resize', resized);
    element?.addEventListener('focusout', left);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      window.removeEventListener('wheel', away, true);
      window.removeEventListener('touchmove', away, true);
      window.removeEventListener('resize', resized);
      element?.removeEventListener('focusout', left);
    };
  }, [menu, open, busy, close, opener]);
}

function isOpen(element: HTMLElement): boolean {
  try {
    return element.matches(':popover-open');
  } catch {
    return false;
  }
}

function items(element: HTMLElement): HTMLElement[] {
  return [...element.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
}

/** The next item starting with a typed letter, after the one focused. */
function byLetter(list: readonly HTMLElement[], now: number, key: string): number | undefined {
  if (key.length !== 1 || !/\p{L}/u.test(key)) return undefined;
  const letter = key.toLowerCase();
  for (let step = 1; step <= list.length; step += 1) {
    const index = (now + step) % list.length;
    if (list[index]?.textContent?.trim().toLowerCase().startsWith(letter)) return index;
  }
  return undefined;
}

/** Where the menu goes, and the corner it grows from, so it opens out of the pointer. */
function placeAt(at: MenuPoint, box: DOMRect): Placed {
  const x = at.align === 'end' ? at.x - box.width : at.x;
  const { left, top } = placeMenu(
    { x, y: at.y },
    { width: box.width, height: box.height },
    { width: window.innerWidth, height: window.innerHeight },
  );
  const fromRight = left + box.width <= at.x + 1;
  const fromBottom = top + box.height <= at.y + 1;
  return { left, top, origin: `${fromRight ? 'right' : 'left'} ${fromBottom ? 'bottom' : 'top'}` };
}
