'use client';

import {
  Children,
  Fragment,
  isValidElement,
  type ReactElement,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { shownActions } from '../lib/overflow-fit.ts';
import { actionsIn, type MenuAction } from '../lib/proxy-actions.ts';
import { ActionMenu, type MenuClose, type MenuPoint } from './action-menu.tsx';

/** The gap between actions, in pixels (Tailwind's gap-1). */
const GAP = 4;
/** The More button's width, kept for it whenever anything is hidden. */
const MORE_WIDTH = 30;
/** An action in the row; one that draws nothing takes no room or gap. */
const SHOWN = 'flex shrink-0 items-center whitespace-nowrap empty:hidden';
/** An action folded into More: kept, unseen and out of the pointer's way. */
const HIDDEN =
  'pointer-events-none absolute right-0 top-0 flex items-center whitespace-nowrap opacity-0 empty:hidden';
/** A dialog an action opens (Insights, Pinned) wraps its words and takes clicks, wherever its action is. */
const DIALOGS_AS_USUAL = '[&_dialog]:pointer-events-auto [&_dialog]:whitespace-normal';
/** Where a hidden action's own tab stop is kept while More stands in for it. */
const KEPT_TAB = 'data-kept-tabindex';

/**
 * A row of actions that keeps to the room it has, as the window, a panel's
 * edge or the layout around it moves (the priority-plus pattern): every
 * action shows while they fit, each on one line, and those that do not go
 * into More, last first. A hidden action stays where it was, so its
 * keyboard shortcut still works, and More presses it for you.
 *
 * `atMost` keeps the row short whatever the room: only that many actions
 * can show, the rest always wait in More. `pinned` actions, from the start,
 * never fold, as one that focus comes back to must stay on the screen.
 */
export function OverflowBar({
  children,
  label,
  moreLabel = `More ${label}`,
  atMost = Number.POSITIVE_INFINITY,
  pinned = 0,
}: {
  children: ReactNode;
  label: string;
  /** The More button's name, where "More" and the label do not make one in the reader's language. */
  moreLabel?: string;
  atMost?: number;
  pinned?: number;
}) {
  const items = flatten(children);
  const row = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const [fits, setFits] = useState(Math.min(items.length, atMost));
  // Whether anything folded draws at all: an action that draws nothing needs no More.
  const [folded, setFolded] = useState(items.length > atMost);
  const [menuAt, setMenuAt] = useState<MenuPoint | null>(null);
  const [actions, setActions] = useState<readonly MenuAction[]>([]);

  const count = items.length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new action count means new slots to watch
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    const measure = () => {
      const widths = slots(element).map((slot) => slot.offsetWidth);
      const rules = { gap: GAP, moreWidth: MORE_WIDTH, atMost, pinned };
      const { shown, folded } = shownActions(widths, element.clientWidth, rules);
      setFits(shown);
      setFolded(folded);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const slot of slots(element)) observer.observe(slot);
    return () => observer.disconnect();
  }, [count, atMost, pinned]);

  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    for (const [index, slot] of slots(element).entries()) keepOutOfTabOrder(slot, index >= fits);
  });

  const hidden = fits < items.length && folded;

  const open = () => {
    const element = row.current;
    const button = more.current;
    if (!element || !button) return;
    // More takes focus first, so a dialog an action opens hands it back here.
    setActions(actionsIn(slots(element).slice(fits), () => button.focus()));
    const box = button.getBoundingClientRect();
    setMenuAt({ x: box.right, y: box.bottom + 4, align: 'end' });
  };

  const onClose = (how: MenuClose) => {
    setMenuAt(null);
    if (how === 'dismissed') more.current?.focus();
  };

  return (
    <div ref={row} className="relative flex min-w-[30px] flex-1 items-center justify-end gap-1">
      {items.map(({ key, element }, index) => (
        <span
          key={key}
          data-bar-slot
          className={`${index < fits ? SHOWN : HIDDEN} ${DIALOGS_AS_USUAL}`}
        >
          {element}
        </span>
      ))}
      {hidden ? (
        <button
          ref={more}
          type="button"
          aria-label={moreLabel}
          aria-haspopup="menu"
          aria-expanded={menuAt !== null}
          title={moreLabel}
          onClick={() => (menuAt ? setMenuAt(null) : open())}
          className="flex h-7 w-[30px] shrink-0 items-center justify-center rounded-md text-base leading-none text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft aria-expanded:bg-surface aria-expanded:text-content"
        >
          <span aria-hidden="true">⋯</span>
        </button>
      ) : null}
      <ActionMenu at={menuAt} actions={actions} label={label} onClose={onClose} opener={more} />
    </div>
  );
}

type Item = { key: string; element: ReactElement };

/** Each action, out of any fragments it was handed in, keyed by where it came from so none collide. */
function flatten(children: ReactNode, within = ''): Item[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement(child)) return [];
    const key = `${within}${String(child.key)}`;
    if (child.type === Fragment) {
      return flatten((child.props as { children?: ReactNode }).children, `${key}/`);
    }
    return [{ key, element: child }];
  });
}

function slots(row: HTMLElement): HTMLElement[] {
  return [...row.querySelectorAll<HTMLElement>(':scope > [data-bar-slot]')];
}

/**
 * A hidden action's controls leave the tab order (More stands in for
 * them) and come back as they were when it shows again. Anything inside
 * a dialog it opened is left alone.
 */
function keepOutOfTabOrder(slot: HTMLElement, out: boolean) {
  const controls = slot.querySelectorAll<HTMLElement>('button, a[href], input, [tabindex]');
  for (const control of controls) {
    if (control.closest('dialog')) continue;
    const kept = control.getAttribute(KEPT_TAB);
    if (out && kept === null) {
      control.setAttribute(KEPT_TAB, control.getAttribute('tabindex') ?? '');
      control.setAttribute('tabindex', '-1');
    } else if (!out && kept !== null) {
      if (kept === '') control.removeAttribute('tabindex');
      else control.setAttribute('tabindex', kept);
      control.removeAttribute(KEPT_TAB);
    }
  }
}
