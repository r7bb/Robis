'use client';

import { usePathname, useRouter } from 'next/navigation';
import { type RefObject, useEffect, useRef } from 'react';
import { type AppTab, tabBeside, tabHref } from '../../lib/app-tabs.ts';
import { currentTabOrder } from '../../lib/tab-order.ts';
import {
  backSwipeIntent,
  backSwipeOutcome,
  tabSwipeIntent,
  tabSwipeOutcome,
} from '../../lib/tab-swipe.ts';

/** The phone's width, where the five screens and their swipe live (Tailwind's `md` is above it). */
const PHONE = '(max-width: 767px)';
/** A touch this close to either side is left to the phone's own back and forward swipe. */
const EDGE_PX = 24;
/** How far past the first or last screen the page gives, as a share of the finger's travel. */
const RUBBER = 0.35;
/** How long the spring back, or the move off to the next screen, takes. */
const SETTLE_MS = 200;
/** If the next screen has not come within this long, the page comes back as it was. */
const GIVE_UP_MS = 1500;

/** Which way the next screen comes in, read once by the screen that arrives. */
let arriving: 'next' | 'previous' | null = null;

type Start = { x: number; y: number; at: number };

const scrollsSideways = (node: Element) => {
  const { overflowX } = getComputedStyle(node);
  return (overflowX === 'auto' || overflowX === 'scroll') && node.scrollWidth > node.clientWidth;
};

/** A touch with something of its own to do: a field, a strip that scrolls sideways, a story. */
function busyAt(target: EventTarget | null, page: HTMLElement): boolean {
  if (!(target instanceof Element)) return true;
  if (
    target.closest(
      'input, textarea, select, [contenteditable="true"], [data-no-tab-swipe], dialog, [role="dialog"], [data-sheet]',
    )
  ) {
    return true;
  }
  for (let node: Element | null = target; node && node !== page; node = node.parentElement) {
    if (scrollsSideways(node)) return true;
  }
  return false;
}

/** Asked to keep still: the page follows the finger, but nothing glides or fades on its own. */
const keepsStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The page moved `offset` pixels sideways, eased or with the finger, and faded as it leaves. */
function place(page: HTMLElement, offset: number, eased: boolean, faded = false) {
  page.style.transition =
    eased && !keepsStill()
      ? `translate ${SETTLE_MS}ms var(--ease), opacity ${SETTLE_MS}ms`
      : 'none';
  page.style.translate = offset ? `${offset}px 0` : '';
  page.style.opacity = faded ? '0.35' : '';
}

/** Where a touch starts a swipe across the screens, or null for one left to something else. */
function swipeStart(event: TouchEvent, page: HTMLElement): Start | null {
  const touch = event.touches[0];
  if (!touch || event.touches.length !== 1 || !window.matchMedia(PHONE).matches) return null;
  const fromEdge = touch.clientX < EDGE_PX || touch.clientX > window.innerWidth - EDGE_PX;
  if (fromEdge || busyAt(event.target, page)) return null;
  return { x: touch.clientX, y: touch.clientY, at: performance.now() };
}

/** A swipe let go: on to the screen beside, the drawer opened, or back where it was. */
function letGo(
  page: HTMLElement,
  dx: number,
  ms: number,
  current: AppTab,
  then: { go: (to: AppTab) => void; openMenu: () => void },
) {
  const order = currentTabOrder();
  const outcome = tabSwipeOutcome(dx, ms, page.offsetWidth, current, order);
  if (outcome === 'next' || outcome === 'previous') {
    const to = tabBeside(current, outcome, order);
    if (to) {
      // Off it goes that way, faded, until the next screen takes its place.
      if (keepsStill()) place(page, 0, false);
      else place(page, Math.sign(dx) * page.offsetWidth * 0.3, true, true);
      arriving = outcome;
      then.go(to);
      return;
    }
  }
  place(page, 0, true);
  if (outcome === 'drawer') then.openMenu();
}

/** A swipe back let go: off to the right and back a screen, or where it was. */
function letGoBack(page: HTMLElement, dx: number, ms: number, back: () => void) {
  if (backSwipeOutcome(dx, ms, page.offsetWidth) !== 'back') return place(page, 0, true);
  if (keepsStill()) place(page, 0, false);
  else place(page, page.offsetWidth * 0.3, true, true);
  arriving = 'previous';
  back();
}

type Then = { go: (to: AppTab) => void; openMenu: () => void; back: () => void };

/**
 * One screen's swipe: where the finger started, what it is doing, and how
 * far it has gone. On one of the five screens it moves between them; on
 * any other (`current` null) a swipe right goes back.
 */
class TabSwipe {
  private start: Start | null = null;
  private mode: ReturnType<typeof tabSwipeIntent> = 'undecided';
  private dx = 0;

  constructor(
    private readonly page: HTMLElement,
    private readonly current: AppTab | null,
    private readonly then: Then,
  ) {}

  reset = () => {
    if (this.mode === 'swipe') place(this.page, 0, true);
    this.start = null;
    this.mode = 'undecided';
  };

  onStart = (event: TouchEvent) => {
    this.reset();
    this.start = swipeStart(event, this.page);
    this.dx = 0;
  };

  onMove = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (!this.start || !touch) return;
    // Something inside took this swipe for itself (a reply, an entry, a lifted card): it is theirs.
    if (event.defaultPrevented || 'cardLifted' in document.body.dataset) return this.reset();
    this.dx = touch.clientX - this.start.x;
    const dy = touch.clientY - this.start.y;
    if (this.mode === 'undecided')
      this.mode = this.current ? tabSwipeIntent(this.dx, dy) : backSwipeIntent(this.dx, dy);
    if (this.mode !== 'swipe') return;
    if (event.cancelable) event.preventDefault();
    const follows = this.current
      ? Boolean(tabBeside(this.current, this.dx < 0 ? 'next' : 'previous', currentTabOrder()))
      : this.dx > 0;
    place(this.page, follows ? this.dx : this.dx * RUBBER, false);
  };

  onEnd = () => {
    if (!this.start || this.mode !== 'swipe') return this.reset();
    const ms = performance.now() - this.start.at;
    this.start = null;
    this.mode = 'undecided';
    if (this.current) letGo(this.page, this.dx, ms, this.current, this.then);
    else letGoBack(this.page, this.dx, ms, this.then.back);
  };
}

/**
 * The screen that arrives comes in from the side it was swiped or tapped
 * from; read on each new address, since a swipe back may land on a screen
 * that is not one of the five either.
 */
function useArrival(pageRef: RefObject<HTMLElement | null>, address: string) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs for each new screen
  useEffect(() => {
    const page = pageRef.current;
    if (!page) return;
    place(page, 0, false);
    if (!arriving) return;
    page.dataset.tabEnter = arriving;
    arriving = null;
    const done = window.setTimeout(() => delete page.dataset.tabEnter, SETTLE_MS * 2);
    return () => {
      window.clearTimeout(done);
      delete page.dataset.tabEnter;
    };
  }, [address, pageRef]);
}

/**
 * The five screens on a phone, swiped between (tab-swipe.ts): the page
 * follows a finger sideways, and let go far enough, or flicked, the screen
 * beside comes in from that side; past the first, `openMenu` opens the
 * drawer. On any other screen a swipe right, from anywhere on it, goes
 * back. A swipe something inside has taken (a message's reply, an inbox
 * entry, a card being dragged) is left to it, as are fields, sideways
 * strips and the screen's own edges.
 */
export function useTabSwipe(
  pageRef: RefObject<HTMLElement | null>,
  workspaceId: string,
  tab: AppTab | null,
  openMenu: () => void,
) {
  const router = useRouter();
  const latest = useRef({ openMenu, router });
  latest.current = { openMenu, router };
  useArrival(pageRef, usePathname());

  useEffect(() => {
    const found = pageRef.current;
    if (!found) return;
    const page: HTMLElement = found;
    let giveUp = 0;
    // The next screen never came: the page comes back, and nothing is left to slide in later.
    const comeBack = () => {
      window.clearTimeout(giveUp);
      giveUp = 0;
      arriving = null;
      place(page, 0, false);
    };
    const swipe = new TabSwipe(page, tab, {
      go: (to) => {
        giveUp = window.setTimeout(comeBack, GIVE_UP_MS);
        latest.current.router.push(tabHref(to, workspaceId));
      },
      openMenu: () => latest.current.openMenu(),
      // Back where you came from, or, opened straight from a link, to the Feed.
      back: () => {
        giveUp = window.setTimeout(comeBack, GIVE_UP_MS);
        if (window.history.length > 1) latest.current.router.back();
        else latest.current.router.push(tabHref('feed', workspaceId));
      },
    });
    // A new touch while a move is still on its way is taken as giving up on it.
    const onStart = (event: TouchEvent) => {
      if (giveUp) comeBack();
      swipe.onStart(event);
    };
    page.addEventListener('touchstart', onStart, { passive: true });
    // Not passive: a sideways swipe keeps the page from scrolling up and down under it.
    page.addEventListener('touchmove', swipe.onMove, { passive: false });
    page.addEventListener('touchend', swipe.onEnd);
    page.addEventListener('touchcancel', swipe.reset);
    return () => {
      window.clearTimeout(giveUp);
      page.removeEventListener('touchstart', onStart);
      page.removeEventListener('touchmove', swipe.onMove);
      page.removeEventListener('touchend', swipe.onEnd);
      page.removeEventListener('touchcancel', swipe.reset);
      place(page, 0, false);
    };
  }, [pageRef, tab, workspaceId]);
}

/** A tab tapped: the screen it opens comes in from its side of the bar, as a swipe's would. */
export function noteTabMove(from: AppTab | null, to: AppTab) {
  if (!from || from === to) return;
  const order = currentTabOrder();
  arriving = order.indexOf(to) > order.indexOf(from) ? 'next' : 'previous';
}
