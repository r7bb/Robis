'use client';

import { type RefObject, useEffect, useRef } from 'react';
import { alongEdge, swipeIntent } from '../../lib/swipe-away.ts';
import { pullFor, swipeReplies } from './swipe-reply.ts';

/** The row springing back after a swipe. */
const SPRING_MS = 200;

/** The message row a touch began on, and its message id; none on a field or outside a row. */
function rowAt(target: EventTarget | null): { row: HTMLElement; id: string } | null {
  if (!(target instanceof Element)) return null;
  if (target.closest('input, textarea, [contenteditable="true"]')) return null;
  // Words being selected: the finger is moving a selection handle, not the row.
  if (window.getSelection()?.isCollapsed === false) return null;
  const row = target.closest<HTMLElement>('[data-message-row]');
  const id = row?.closest('[id^="message-"]')?.id.slice('message-'.length);
  return row && id ? { row, id } : null;
}

function place(row: HTMLElement, pull: number, eased: boolean) {
  row.style.transition = eased ? `translate ${SPRING_MS}ms var(--ease)` : 'none';
  row.style.translate = pull ? `${-pull}px 0` : '';
}

/** The row under a finger `along` pixels to the left: moved, and marked once far enough to reply. */
function follow(row: HTMLElement, along: number) {
  place(row, pullFor(along), false);
  if (swipeReplies(along)) row.dataset.replyReady = '';
  else delete row.dataset.replyReady;
}

/**
 * Swipe a message left with a finger to answer it (swipe-reply.ts): the row
 * follows, is marked once far enough (`data-reply-ready`), and let go there,
 * `onReply` gets its id; it springs back either way. Up and down stays a
 * scroll, and right is left to the chat's own swipe away. Off when the
 * reader may not post (`onReply` null).
 */
export function useSwipeReply(
  list: RefObject<HTMLElement | null>,
  onReply: ((messageId: string) => void) | null,
) {
  const latest = useRef(onReply);
  latest.current = onReply;
  const on = onReply !== null;

  useEffect(() => {
    const found = list.current;
    if (!found || !on) return;
    const area: HTMLElement = found;
    let start: { x: number; y: number; finger: number; row: HTMLElement; id: string } | null = null;
    let mode: ReturnType<typeof swipeIntent> = 'undecided';
    let along = 0;

    const fingerOf = (event: TouchEvent) =>
      [...event.changedTouches].find((touch) => touch.identifier === start?.finger) ?? null;

    function settle() {
      if (start && mode === 'swipe') {
        place(start.row, 0, true);
        delete start.row.dataset.replyReady;
      }
      start = null;
      mode = 'undecided';
    }

    function onStart(event: TouchEvent) {
      const touch = event.touches[0];
      const at = event.touches.length === 1 && touch ? rowAt(event.target) : null;
      if (!touch || !at) return settle();
      start = { x: touch.clientX, y: touch.clientY, finger: touch.identifier, ...at };
      mode = 'undecided';
      along = 0;
    }

    function onMove(event: TouchEvent) {
      const touch = start && fingerOf(event);
      if (!start || !touch) return;
      const moved = alongEdge(touch.clientX - start.x, touch.clientY - start.y, 'left');
      if (mode === 'undecided') mode = swipeIntent(moved.along, moved.across);
      if (mode !== 'swipe') return;
      // Leftwards: the row follows, and the list under it does not scroll.
      // A scroll the browser has already begun cannot be stopped: let it run, row and all.
      if (event.cancelable) event.preventDefault();
      along = moved.along;
      follow(start.row, along);
    }

    function onEnd(event: TouchEvent) {
      if (!start || !fingerOf(event)) return;
      const { id } = start;
      const replies = mode === 'swipe' && swipeReplies(along);
      settle();
      if (replies) latest.current?.(id);
    }

    area.addEventListener('touchstart', onStart, { passive: true });
    // Not passive: a leftward swipe keeps the list still.
    area.addEventListener('touchmove', onMove, { passive: false });
    area.addEventListener('touchend', onEnd);
    area.addEventListener('touchcancel', settle);
    return () => {
      area.removeEventListener('touchstart', onStart);
      area.removeEventListener('touchmove', onMove);
      area.removeEventListener('touchend', onEnd);
      area.removeEventListener('touchcancel', settle);
      // Torn down mid-swipe (the room changed, or posting stopped): the row goes back.
      if (start) {
        place(start.row, 0, false);
        delete start.row.dataset.replyReady;
      }
    };
  }, [list, on]);
}
