import type { TouchEvent as ReactTouchEvent } from 'react';

/**
 * Moving a board card with a finger. Phones do not drag the way a mouse
 * does, so a touch has its own path to the same moves:
 *
 * - press a card and hold it still for `LIFT_MS`: it lifts, with a small
 *   buzz where the phone has one, and a copy of it follows the finger;
 * - a finger that moves before then is scrolling, and is left alone;
 * - while lifted, the board stops scrolling under the finger and the slot
 *   where it would land opens as it does for a mouse; once the finger
 *   carries it, near an edge the board scrolls itself, faster the closer
 *   the finger is (held still by an edge, it stays put);
 * - letting go drops it there, or, never carried, opens its menu
 *   (held-card.ts); the system taking the touch away (a call coming in)
 *   puts it back.
 *
 * Nothing re-renders as the finger moves: the copy is moved directly, and
 * the board hears only where it would land, which changes far less often.
 */

/** How long a press is held still before the card lifts. */
export const LIFT_MS = 380;
/** How far a finger may wander before a press counts as a scroll. */
export const SLOP_PX = 10;
/** How near an edge the finger has to be for the board to scroll itself. */
export const EDGE_PX = 56;
/** The most the board scrolls itself in one frame. */
export const MAX_STEP_PX = 16;
/** A copy fading away after the drop. */
const GHOST_FADE_MS = 140;
/** How long after a drop a stray click (the browser's tap) is swallowed. */
const SWALLOW_CLICK_MS = 400;
/** A small buzz on lifting and on setting down, where the phone has one. */
const LIFT_BUZZ_MS = 8;

/**
 * What a finger letting go does: nothing here if the card never lifted (a
 * tap, or a scroll); its menu if it lifted but was never carried; and a
 * drop where it was carried otherwise.
 */
export function letGoAs(lifted: boolean, carried: boolean): 'nothing' | 'menu' | 'drop' {
  if (!lifted) return 'nothing';
  return carried ? 'drop' : 'menu';
}

/** Whether a finger that has moved by (dx, dy) since it went down is scrolling. */
export function isScroll(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) > SLOP_PX;
}

/**
 * How far to scroll this frame with the finger `at` along an axis that is
 * visible from `start` to `end`: back near the start, on near the end,
 * faster the closer, and nothing in between.
 */
export function edgeStep(at: number, start: number, end: number): number {
  const fromStart = at - start;
  const fromEnd = end - at;
  if (fromStart < EDGE_PX) return -MAX_STEP_PX * Math.min(1, (EDGE_PX - fromStart) / EDGE_PX);
  if (fromEnd < EDGE_PX) return MAX_STEP_PX * Math.min(1, (EDGE_PX - fromEnd) / EDGE_PX);
  return 0;
}

export type TouchDragHandlers = {
  /** The press was held: the card is lifted. */
  lift: () => void;
  /** The finger is at (x, y): where would the card land? */
  aim: (x: number, y: number) => void;
  /** Let go: drop it where it was last aimed; `from` is where the copy was. */
  drop: (from: { left: number; top: number }) => void;
  /** Let go where it lifted, never carried: open its menu. */
  hold: () => void;
  /** Taken away: put it back. */
  cancel: () => void;
};

function scrolls(element: HTMLElement, axis: 'x' | 'y'): boolean {
  const style = getComputedStyle(element);
  const overflow = axis === 'x' ? style.overflowX : style.overflowY;
  const room =
    axis === 'x'
      ? element.scrollWidth > element.clientWidth
      : element.scrollHeight > element.clientHeight;
  return room && (overflow === 'auto' || overflow === 'scroll');
}

/** The nearest thing above `from` that scrolls along `axis`, else the page. */
function scrollerOf(from: HTMLElement, axis: 'x' | 'y'): HTMLElement {
  for (let node = from.parentElement; node; node = node.parentElement) {
    if (scrolls(node, axis)) return node;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

/** The visible stretch of a scroller along an axis, in the viewport's terms. */
function spanOf(scroller: HTMLElement, axis: 'x' | 'y'): [number, number] {
  if (scroller === document.scrollingElement || scroller === document.documentElement) {
    return axis === 'x' ? [0, window.innerWidth] : [0, window.innerHeight];
  }
  const box = scroller.getBoundingClientRect();
  return axis === 'x' ? [box.left, box.right] : [box.top, box.bottom];
}

/** A copy of the card that follows the finger, lifted off the board. */
function makeGhost(card: HTMLElement): HTMLElement {
  const box = card.getBoundingClientRect();
  const ghost = card.cloneNode(true) as HTMLElement;
  for (const name of ['data-card', 'data-index', 'id', 'tabindex']) ghost.removeAttribute(name);
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  ghost.classList.add('touch-ghost');
  Object.assign(ghost.style, {
    position: 'fixed',
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    margin: '0',
  });
  document.body.append(ghost);
  return ghost;
}

/**
 * The click a browser may send after a long press, which would open the
 * card just dropped. Only that one: the next touch, or a moment, ends it.
 */
function swallowNextClick() {
  const swallow = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const stop = () => {
    window.removeEventListener('click', swallow, { capture: true });
    window.removeEventListener('touchstart', stop, { capture: true });
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  window.addEventListener('touchstart', stop, { capture: true, once: true });
  setTimeout(stop, SWALLOW_CLICK_MS);
}

/** The touch with `id` among `list`, so a second finger never takes over the drag. */
function find(list: TouchList, id: number): Touch | undefined {
  for (let i = 0; i < list.length; i++) {
    const touch = list.item(i);
    if (touch?.identifier === id) return touch;
  }
  return undefined;
}

/**
 * Begin watching a touch on a card. Call from its `onTouchStart`; it
 * cleans up after itself when the finger lifts, scrolls, or is taken away,
 * and returns a way to end it early (the board going away mid-drag).
 */
export function startTouchDrag(
  event: ReactTouchEvent<HTMLElement>,
  handlers: TouchDragHandlers,
): (() => void) | null {
  const first = event.touches[0];
  if (event.touches.length !== 1 || !first) return null;
  const finger = first.identifier;
  const card = event.currentTarget;
  const startX = first.clientX;
  const startY = first.clientY;
  let x = startX;
  let y = startY;
  let ghost: HTMLElement | null = null;
  // Moved past the slop since it lifted: carried, rather than held still.
  let carried = false;
  let frame = 0;
  const across = scrollerOf(card, 'x');
  const down = scrollerOf(card, 'y');

  function follow() {
    if (ghost) ghost.style.translate = `${x - startX}px ${y - startY}px`;
  }

  /** Near an edge, the board scrolls itself; the landing place moves with it. */
  function tick() {
    const [left, right] = spanOf(across, 'x');
    const [top, bottom] = spanOf(down, 'y');
    const dx = edgeStep(x, left, right);
    const dy = edgeStep(y, top, bottom);
    if (dx !== 0) across.scrollLeft += dx;
    if (dy !== 0) down.scrollTop += dy;
    if (dx !== 0 || dy !== 0) handlers.aim(x, y);
    frame = requestAnimationFrame(tick);
  }

  // While lifted nothing on the page is selected by the finger, on any screen.
  const selecting = document.body.style.userSelect;
  function lift() {
    document.body.style.userSelect = 'none';
    // Told to the five screens' swipe (use-tab-swipe.ts), so carrying a card never turns the screen.
    document.body.dataset.cardLifted = '';
    ghost = makeGhost(card);
    handlers.lift();
    navigator.vibrate?.(LIFT_BUZZ_MS);
    handlers.aim(x, y);
  }
  const timer = setTimeout(lift, LIFT_MS);

  function onMove(moved: TouchEvent) {
    const touch = find(moved.touches, finger);
    if (!touch) return;
    x = touch.clientX;
    y = touch.clientY;
    if (!ghost) {
      if (isScroll(x - startX, y - startY)) finish();
      return;
    }
    // Lifted: the finger moves the card, not the page.
    moved.preventDefault();
    if (!carried && isScroll(x - startX, y - startY)) {
      carried = true;
      frame = requestAnimationFrame(tick);
    }
    follow();
    handlers.aim(x, y);
  }

  function onEnd(ended: TouchEvent) {
    // Another finger lifting is not this one letting go.
    if (!find(ended.changedTouches, finger)) return;
    const does = letGoAs(ghost !== null, carried);
    if (does === 'menu') {
      // The copy fades where it is (finish), and the tap the browser sends
      // after a long press does not land on the menu as it opens.
      handlers.hold();
      swallowNextClick();
    }
    if (does === 'drop' && ghost) {
      const box = ghost.getBoundingClientRect();
      // The card glides into place from where its copy was (let-go.ts),
      // so the copy goes at once rather than fading over it.
      ghost.remove();
      ghost = null;
      handlers.drop({ left: box.left, top: box.top });
      // And a buzz as it is set down, to match the one it was lifted with.
      navigator.vibrate?.(LIFT_BUZZ_MS);
      swallowNextClick();
    }
    finish();
  }

  function onCancel(cancelled: TouchEvent) {
    if (!find(cancelled.changedTouches, finger)) return;
    if (ghost) handlers.cancel();
    finish();
  }

  /** A long press would otherwise open the link's menu over the card. */
  function onMenu(menu: Event) {
    if (ghost) menu.preventDefault();
  }

  function finish() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    document.body.style.userSelect = selecting;
    delete document.body.dataset.cardLifted;
    window.removeEventListener('touchmove', onMove);
    window.removeEventListener('touchend', onEnd);
    window.removeEventListener('touchcancel', onCancel);
    window.removeEventListener('contextmenu', onMenu);
    const leaving = ghost;
    ghost = null;
    if (!leaving) return;
    leaving.style.opacity = '0';
    setTimeout(() => leaving.remove(), GHOST_FADE_MS);
  }

  // Not passive: once lifted, a move has to be able to stop the scroll.
  window.addEventListener('touchmove', onMove, { passive: false });
  window.addEventListener('touchend', onEnd);
  window.addEventListener('touchcancel', onCancel);
  window.addEventListener('contextmenu', onMenu);
  return finish;
}
