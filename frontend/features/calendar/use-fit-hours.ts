'use client';

import { useLayoutEffect, useRef, useState } from 'react';

/** An hour is never drawn shorter than this; below it the hours scroll instead. */
const MIN_HOUR_PX = 20;
/** Before the page is measured (and on the server): a comfortable hour. */
const FIRST_HOUR_PX = 40;

/** What sits under `from` inside `scroller`: each ancestor's bottom padding, border and margin. */
function roomBelow(from: HTMLElement, scroller: HTMLElement): number {
  let room = 0;
  for (let node = from.parentElement; node && node !== scroller; node = node.parentElement) {
    const style = getComputedStyle(node);
    room +=
      Number.parseFloat(style.paddingBottom) +
      Number.parseFloat(style.borderBottomWidth) +
      Number.parseFloat(style.marginBottom);
  }
  return room;
}

/**
 * Sizes the week's hours to the space left on screen, so the whole week
 * shows without scrolling: the box runs from where it starts to the bottom
 * of the page's scrolling area, less what the page keeps under it. When that
 * cannot give every hour `MIN_HOUR_PX`, the hours keep that height and the
 * box scrolls, rather than squeezing meetings to nothing.
 */
export function useFitHours(hourCount: number) {
  const ref = useRef<HTMLElement>(null);
  const [room, setRoom] = useState<number | null>(null);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const scroller = box.closest('main') ?? document.documentElement;
    const measure = () => {
      const top =
        box.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      // The rest of the grid's frame under the hours (its footer and border), then the page's.
      const frame = box.parentElement;
      const frameBelow = frame
        ? frame.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom
        : 0;
      const below = frameBelow + (frame ? roomBelow(frame, scroller) : 0);
      setRoom(Math.floor(scroller.clientHeight - top - below));
    };
    measure();
    // The scrolling area for the screen's size, and the whole week view for
    // anything above the hours that grows (issues due loading, a message).
    // The rows themselves are remade with each week, so they are not watched.
    const watcher = new ResizeObserver(measure);
    watcher.observe(scroller);
    const view = box.parentElement?.closest('section');
    if (view) watcher.observe(view);
    return () => watcher.disconnect();
  }, []);

  const fits = room !== null && room >= hourCount * MIN_HOUR_PX;
  const gridPx = room === null ? hourCount * FIRST_HOUR_PX : fits ? room : hourCount * MIN_HOUR_PX;
  return {
    ref,
    /** Whether the hours had to scroll, the screen being too short for them. */
    scrolls: room !== null && !fits,
    boxPx: room === null ? gridPx : Math.max(room, MIN_HOUR_PX * 4),
    gridPx,
  };
}
