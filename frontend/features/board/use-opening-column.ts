'use client';

import { type RefObject, useEffect, useRef } from 'react';
import {
  COLUMN_PARAM,
  columnAt,
  keepColumn,
  keptColumn,
  openingColumn,
  openingDue,
  scrollFor,
} from './column-strip.ts';

/** Where the board's columns sit side by side, a column at a time (ColumnJump shows below it). */
const PHONE = '(max-width: 767px)';
/** How long scrolling rests before the column it stopped on is written down. */
const KEEP_AFTER_MS = 150;
/** Scrolled further than rounding: the person has swiped the strip themselves. */
const SWIPED_PX = 2;

/** How far apart two columns sit in the strip: a column's width and the gap after it. */
export function stepOf(strip: HTMLElement): number {
  const [first, second] = strip.querySelectorAll<HTMLElement>('[data-column]');
  if (!first) return 0;
  return second ? second.offsetLeft - first.offsetLeft : first.offsetWidth;
}

function sessionShelf(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * On a phone, the board opens on a column worth seeing (`openingColumn`):
 * the one the address names, or where this browser left it, else the one
 * with your own work, else the first with any, picked once the cards
 * have come from the server (`openingDue`). The column in view is kept
 * in the address (`column=`) and for the session as the strip is swiped, so
 * Back and a link open on it again. Wider, every column shows and nothing
 * is moved or written.
 */
export function useOpeningColumn(
  strip: RefObject<HTMLElement | null>,
  {
    ready,
    projectId,
    columns,
    cards,
    me,
  }: {
    /** The board's cards are here, so there is room to scroll into. */
    ready: boolean;
    projectId: string;
    columns: readonly { key: string; closed: boolean }[];
    cards: readonly { column: string; assigneeId?: string | null }[];
    /** Who is looking, so the column with their own work can come first. */
    me: string | null | undefined;
  },
) {
  const opened = useRef(false);
  // Read when the strip scrolls, without listening again on every redraw.
  const keys = useRef<readonly string[]>([]);
  keys.current = columns.map((column) => column.key);

  // Once, when the cards arrive: straight to the column, no animation.
  useEffect(() => {
    const element = strip.current;
    if (!element || !ready || opened.current) return;
    if (!window.matchMedia(PHONE).matches) {
      opened.current = true;
      return;
    }
    const asked = [
      new URLSearchParams(window.location.search).get(COLUMN_PARAM),
      keptColumn(sessionShelf(), projectId),
    ];
    const due = openingDue({
      ready,
      opened: opened.current,
      cards: cards.length,
      asked: asked.some(Boolean),
      moved: element.scrollLeft > SWIPED_PX,
    });
    if (!due) {
      // Swiped before the cards came: their choice stands.
      if (element.scrollLeft > SWIPED_PX) opened.current = true;
      return;
    }
    opened.current = true;
    const mine = cards.map((card) => ({
      column: card.column,
      mine: Boolean(me) && card.assigneeId === me,
    }));
    element.scrollLeft = scrollFor(openingColumn(columns, mine, asked), stepOf(element));
  }, [strip, ready, projectId, columns, cards, me]);

  useEffect(() => {
    const element = strip.current;
    if (!element || !ready) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!window.matchMedia(PHONE).matches) return;
        const at = columnAt(element.scrollLeft, stepOf(element), keys.current.length);
        const key = keys.current[at];
        if (key) keep(projectId, key);
      }, KEEP_AFTER_MS);
    };
    element.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      element.removeEventListener('scroll', onScroll);
    };
  }, [strip, ready, projectId]);
}

/** The column in view, kept for the session and in the address, replacing the entry rather than adding one. */
function keep(projectId: string, key: string) {
  keepColumn(sessionShelf(), projectId, key);
  const url = new URL(window.location.href);
  if (url.searchParams.get(COLUMN_PARAM) === key) return;
  url.searchParams.set(COLUMN_PARAM, key);
  window.history.replaceState(window.history.state, '', url);
}
