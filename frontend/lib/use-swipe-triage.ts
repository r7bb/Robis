'use client';

import { type RefObject, useEffect, useRef } from 'react';
import { type SwipeTriage, triageFor, triageIntent, triagePull } from './swipe-triage.ts';

/** The row springing back after a swipe. */
const SPRING_MS = 200;

/** The inbox row a touch began on, the face that moves, and its entry id; none on a field. */
function rowAt(
  target: EventTarget | null,
): { row: HTMLElement; face: HTMLElement; id: string } | null {
  if (!(target instanceof Element)) return null;
  if (target.closest('input, textarea, [contenteditable="true"], [data-snooze-choices]'))
    return null;
  const row = target.closest<HTMLElement>('[data-inbox-row]');
  const face = row?.querySelector<HTMLElement>('[data-swipe-face]');
  const id = row?.dataset.entryId;
  return row && face && id ? { row, face, id } : null;
}

function place(face: HTMLElement, dx: number, eased: boolean) {
  face.style.transition = eased ? `translate ${SPRING_MS}ms var(--ease)` : 'none';
  face.style.translate = dx ? `${triagePull(dx)}px 0` : '';
}

/** The row under a finger `dx` sideways: moved, and marked (`data-swipe`) with what it would do. */
function follow(row: HTMLElement, face: HTMLElement, dx: number) {
  place(face, dx, false);
  row.dataset.swiping = dx > 0 ? 'right' : 'left';
  const action = triageFor(dx);
  if (action) row.dataset.swipe = action;
  else delete row.dataset.swipe;
}

function release(row: HTMLElement, face: HTMLElement, eased: boolean) {
  place(face, 0, eased);
  delete row.dataset.swipe;
  delete row.dataset.swiping;
}

/**
 * Swipe an inbox entry with a finger (swipe-triage.ts): right for done,
 * left to snooze. The row follows, is marked once far enough, and let go
 * there, `onTriage` gets its entry id and what to do; it springs back
 * either way. Up and down stays a scroll. `showing` names the list shown
 * (null when there is none), so a list drawn anew is listened to.
 */
export function useSwipeTriage(
  list: RefObject<HTMLElement | null>,
  onTriage: (entryId: string, action: SwipeTriage) => void,
  showing: string | null,
) {
  const latest = useRef(onTriage);
  latest.current = onTriage;

  useEffect(() => {
    const found = list.current;
    if (!found || !showing) return;
    const area: HTMLElement = found;
    let start:
      | ({ x: number; y: number; finger: number } & NonNullable<ReturnType<typeof rowAt>>)
      | null = null;
    let mode: ReturnType<typeof triageIntent> = 'undecided';
    let dx = 0;

    const fingerOf = (event: TouchEvent) =>
      [...event.changedTouches].find((touch) => touch.identifier === start?.finger) ?? null;

    function settle() {
      if (start && mode === 'swipe') release(start.row, start.face, true);
      start = null;
      mode = 'undecided';
    }

    function onStart(event: TouchEvent) {
      const touch = event.touches[0];
      const at = event.touches.length === 1 && touch ? rowAt(event.target) : null;
      if (!touch || !at) return settle();
      start = { x: touch.clientX, y: touch.clientY, finger: touch.identifier, ...at };
      mode = 'undecided';
      dx = 0;
    }

    function onMove(event: TouchEvent) {
      const touch = start && fingerOf(event);
      if (!start || !touch) return;
      const moved = touch.clientX - start.x;
      if (mode === 'undecided') mode = triageIntent(moved, touch.clientY - start.y);
      if (mode !== 'swipe') return;
      // Sideways: the row follows, and the list under it does not scroll.
      if (event.cancelable) event.preventDefault();
      dx = moved;
      follow(start.row, start.face, dx);
    }

    function onEnd(event: TouchEvent) {
      if (!start || !fingerOf(event)) return;
      const { id } = start;
      const action = mode === 'swipe' ? triageFor(dx) : null;
      settle();
      if (action) latest.current(id, action);
    }

    area.addEventListener('touchstart', onStart, { passive: true });
    // Not passive: a sideways swipe keeps the list still.
    area.addEventListener('touchmove', onMove, { passive: false });
    area.addEventListener('touchend', onEnd);
    area.addEventListener('touchcancel', settle);
    return () => {
      area.removeEventListener('touchstart', onStart);
      area.removeEventListener('touchmove', onMove);
      area.removeEventListener('touchend', onEnd);
      area.removeEventListener('touchcancel', settle);
      if (start) release(start.row, start.face, false);
    };
  }, [list, showing]);
}
