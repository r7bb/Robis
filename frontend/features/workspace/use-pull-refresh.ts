'use client';

import { useQueryClient } from '@tanstack/react-query';
import { type RefObject, useEffect } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { PULL_TRIGGER, pullIntent, pullLetGo, pullShown } from '../../lib/pull-refresh.ts';

/** The phone's width, where the screens are pulled to refresh (Tailwind's `md` is above it). */
const PHONE = '(max-width: 767px)';
/** How long the mark takes to go back up, or to settle while it fetches. */
const SETTLE_MS = 200;
/** The least time the mark turns, so a fast answer still reads as having happened. */
const LEAST_TURN_MS = 500;
/** The most time the mark turns: offline, the fetches wait for the network, and it stops waiting. */
const MOST_TURN_MS = 8000;
/** Touches in a dialog or sheet belong to it, not to the screen under it. */
const NOT_THE_SCREEN =
  'input, textarea, select, [contenteditable="true"], [data-no-tab-swipe], dialog, [role="dialog"], [data-sheet]';

type Start = { x: number; y: number };
type Parts = {
  mark: HTMLElement;
  said: HTMLElement;
  refresh: () => Promise<unknown>;
  /** What a screen reader hears as it turns and once it is done, in the reader's language. */
  words: { refreshing: string; done: string };
};

/** A touch at the very top of everything it is inside, and not in a field: a pull may start. */
function atTop(target: EventTarget | null, page: HTMLElement): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest(NOT_THE_SCREEN)) return false;
  // A list already scrolled down (a chat's messages, say) scrolls back up first.
  for (let node: Element | null = target; node; node = node.parentElement) {
    if (node.scrollTop > 0) return false;
    if (node === page) return true;
  }
  return false;
}

/** The mark `shown` pixels down, turned and faded in by how near the trigger it is. */
function draw(mark: HTMLElement, shown: number, eased: boolean) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  mark.style.transition =
    eased && !still ? `translate ${SETTLE_MS}ms var(--ease), opacity ${SETTLE_MS}ms` : 'none';
  mark.style.translate = shown ? `0 ${shown}px` : '';
  mark.style.opacity = shown ? String(Math.min(1, shown / PULL_TRIGGER)) : '';
  mark.style.setProperty('--pull-turn', `${(shown / PULL_TRIGGER) * 270}deg`);
}

const wait = (ms: number) => new Promise((done) => window.setTimeout(done, ms));

/** One screen's pull: where the finger started, what it is doing, and how far the mark is. */
class Pull {
  private start: Start | null = null;
  private mode: ReturnType<typeof pullIntent> = 'undecided';
  private shown = 0;
  private fetching = false;

  constructor(
    private readonly page: HTMLElement,
    private readonly parts: Parts,
  ) {}

  reset = () => {
    if (this.mode === 'pull' && !this.fetching) draw(this.parts.mark, 0, true);
    this.start = null;
    this.mode = 'undecided';
    this.shown = 0;
  };

  onStart = (event: TouchEvent) => {
    this.reset();
    const touch = event.touches[0];
    if (!touch || event.touches.length !== 1 || this.fetching) return;
    if (!window.matchMedia(PHONE).matches || !atTop(event.target, this.page)) return;
    this.start = { x: touch.clientX, y: touch.clientY };
  };

  onMove = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (!this.start || !touch) return;
    // A card being carried, or a swipe something inside has taken, is theirs.
    if (event.defaultPrevented || 'cardLifted' in document.body.dataset) return this.reset();
    const dx = touch.clientX - this.start.x;
    const dy = touch.clientY - this.start.y;
    if (this.mode === 'undecided') this.mode = pullIntent(dx, dy);
    if (this.mode !== 'pull') return;
    // The browser has begun its own scroll or bounce: it keeps the move, rather than both moving.
    if (!event.cancelable) return this.reset();
    event.preventDefault();
    this.shown = pullShown(dy);
    draw(this.parts.mark, this.shown, false);
  };

  onEnd = () => {
    if (this.mode !== 'pull') return this.reset();
    const outcome = pullLetGo(this.shown);
    this.start = null;
    this.mode = 'undecided';
    if (outcome === 'refresh') void this.fetch();
    else draw(this.parts.mark, 0, true);
  };

  /** The screen gone: a fetch still on its way leaves the mark alone. */
  dispose = () => {
    this.disposed = true;
  };

  private disposed = false;

  private async fetch() {
    const { mark, said, refresh, words } = this.parts;
    this.fetching = true;
    draw(mark, PULL_TRIGGER * 0.75, true);
    mark.dataset.state = 'turning';
    said.textContent = words.refreshing;
    // A failed fetch shows as it always does, on the screen itself; the mark only goes back up.
    const fetched = refresh().catch(() => undefined);
    await Promise.all([Promise.race([fetched, wait(MOST_TURN_MS)]), wait(LEAST_TURN_MS)]);
    this.fetching = false;
    if (this.disposed) return;
    delete mark.dataset.state;
    draw(mark, 0, true);
    said.textContent = words.done;
    // Cleared after, so the next pull's words are heard afresh.
    window.setTimeout(() => {
      if (!this.disposed) said.textContent = '';
    }, LEAST_TURN_MS * 2);
  }
}

/**
 * Pull the top of a phone's screen down to fetch what it shows afresh
 * (pull-refresh.ts): a mark follows the finger down, and let go past the
 * trigger every query on the screen is fetched again. A list already
 * scrolled down, a field, a sideways swipe or a carried card is left alone.
 */
export function usePullRefresh(
  pageRef: RefObject<HTMLElement | null>,
  markRef: RefObject<HTMLElement | null>,
  saidRef: RefObject<HTMLElement | null>,
) {
  const queries = useQueryClient();
  const { t } = useT();
  const refreshing = t('pull.refreshing');
  const done = t('pull.done');

  useEffect(() => {
    const page = pageRef.current;
    const mark = markRef.current;
    const said = saidRef.current;
    if (!page || !mark || !said) return;
    const refresh = () => queries.refetchQueries({ type: 'active' });
    const pull = new Pull(page, { mark, said, refresh, words: { refreshing, done } });
    page.addEventListener('touchstart', pull.onStart, { passive: true });
    // Not passive: a pull keeps the page from scrolling under it.
    page.addEventListener('touchmove', pull.onMove, { passive: false });
    page.addEventListener('touchend', pull.onEnd);
    page.addEventListener('touchcancel', pull.reset);
    return () => {
      pull.dispose();
      page.removeEventListener('touchstart', pull.onStart);
      page.removeEventListener('touchmove', pull.onMove);
      page.removeEventListener('touchend', pull.onEnd);
      page.removeEventListener('touchcancel', pull.reset);
    };
  }, [pageRef, markRef, saidRef, queries, refreshing, done]);
}
