'use client';

import { type BoardColumn, columnKeyOf, type IssueStatus, placeOf } from '@robis/shared';
import {
  type DragEvent,
  type KeyboardEvent,
  type TouchEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { dropPosition } from '../../lib/board-order.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { statusLabel } from '../../lib/status-names.ts';
import { celebrate, finishes, settle } from './card-motion.ts';
import { placeOfGap } from './drop-gap.ts';
import { type LetGo, noteLetGo } from './let-go.ts';
import { type LastMove, undoable } from './move-undo.ts';
import { startTouchDrag } from './touch-drag.ts';

/**
 * Moving cards on the board (C1), by pointer and by keyboard. A move is an
 * ordinary edit (the card's new status and position) and goes through the
 * offline queue like every other board write, so it works with no network.
 *
 * By keyboard: focus a card's Move button, press Space or Enter to lift it,
 * the arrow keys to move it (up and down within a column, left and right
 * between columns), Space or Enter to drop it, Escape to put it back. The
 * board's M key (C2) lifts the focused card the same way.
 *
 * By finger: press and hold a card, then move it (touch-drag.ts). Where a
 * mouse would use the browser's own drag, which phones lack. Held and let
 * go without moving, it opens a menu of columns instead (`held`).
 */

type Card = {
  id: string;
  key: string;
  status: IssueStatus;
  stateId?: string | null;
  position: string | null;
};
type Update = (
  id: string,
  input: { status?: IssueStatus; stateId?: string | null; position: string },
) => Promise<void>;
/**
 * A place among the columns: a column's key (its category for a built-in
 * one, its id for one of the board's own) and a place in it.
 */
type Aim = { column: string; index: number } | null;

const sameAim = (a: Aim, b: Aim) => a?.column === b?.column && a?.index === b?.index;

/** The column under a point on the screen, and the place in it, if any. */
function aimAt(x: number, y: number): Aim {
  const column = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-column]');
  if (!column) return null;
  return { column: column.dataset.column ?? '', index: slotUnder(column, y) };
}

/**
 * The place in a column a pointer at `y` points to: before the first card
 * whose middle is below it, or after the last.
 */
function slotUnder(columnElement: HTMLElement, y: number): number {
  const cards = [...columnElement.querySelectorAll<HTMLElement>('[data-index]')];
  const below = cards.find((card) => {
    const box = card.getBoundingClientRect();
    return y < box.top + box.height / 2;
  });
  return below ? Number(below.dataset.index) : cards.length;
}

export function useBoardDrag(
  cards: readonly Card[],
  /** The columns drawn, in order: where the arrow keys step. */
  columns: readonly BoardColumn[],
  update: Update,
  /** Every column the board has, a filter's hidden ones too: where a menu may move a card. */
  known: readonly BoardColumn[] = columns,
) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [lifted, setLifted] = useState<{ id: string; column: string; index: number } | null>(null);
  const [said, setSaid] = useState('');
  // Said aloud in the reader's language as a card is carried by keyboard.
  const { t, locale } = useT();
  /**
   * Where a dragged card would land: its column, lit, and the place in it,
   * where a slot opens, so it is plain before letting go.
   */
  const [over, setOver] = useState<Aim>(null);
  // The same, for a finger's drag, whose handlers outlive the render that
  // made them; and the latest drop, for the same reason.
  const aimed = useRef<Aim>(null);
  const latestDrop = useRef(dropInGap);
  latestDrop.current = dropInGap;
  // Where the mouse holds the card it drags, so a drop can say where the card was.
  const grip = useRef({ x: 0, y: 0 });
  // The last card moved to another column, offered back (move-undo.ts).
  const [lastMove, setLastMove] = useState<LastMove | null>(null);
  // Kept the same across renders, so the note's countdown is not restarted by each one.
  const dismissMove = useCallback(() => setLastMove(null), []);
  // The card held still and let go, whose menu is open (held-card.ts).
  const [held, setHeld] = useState<string | null>(null);
  // A finger's drag under way, to end if the board goes first.
  const touching = useRef<(() => void) | null>(null);
  useEffect(() => () => touching.current?.(), []);
  // A held card gone from the board (deleted elsewhere) has no menu to come back to.
  const heldGone = held !== null && !cards.some((card) => card.id === held);
  useEffect(() => {
    if (heldGone) setHeld(null);
  }, [heldGone]);

  const keyOf = (card: Card) => columnKeyOf(card, known);
  const columnAt = (key: string) => known.find((c) => c.key === key);
  const column = (key: string) => cards.filter((card) => keyOf(card) === key);
  const ownIndex = (id: string, key: string) => column(key).findIndex((card) => card.id === id);

  /** Moves a card to `place` among the other cards of column `key`, as the keyboard counts. */
  async function move(id: string, key: string, place: number, from?: LetGo) {
    const card = cards.find((c) => c.id === id);
    const target = columnAt(key);
    if (!card || !target) return;
    const { status, stateId } = placeOf(target);
    const own = keyOf(card);
    // Where it is now, kept so the move can be undone; a card never placed gets its place's position.
    const back = whereItWas(card, dropPosition(column(own), id, ownIndex(id, own)));
    const next = dropPosition(column(key), id, place);
    // Let go by a pointer or a finger, it glides in from there (use-card-flip.ts);
    // moved by keyboard, it settles where it lands.
    if (from) noteLetGo(id, from, true);
    // Offered before the write, so a slower earlier move cannot replace a newer one's offer.
    const offer = undoable(own, key)
      ? { id, key: card.key, to: status, column: key, toName: target.name, back }
      : null;
    setLastMove(offer);
    try {
      await update(id, own === key ? { position: next } : { status, stateId, position: next });
    } catch (error) {
      // Nothing moved, so there is nothing to take back.
      setLastMove((now) => (now === offer ? null : now));
      throw error;
    }
    if (!from) settle(id);
    if (finishes(card.status, status)) celebrate(id);
  }

  /**
   * Take the last move back: the card goes to its old column, at its old
   * place. Not if it has gone, or someone has moved it on since: their
   * move is newer, and undoing ours would quietly undo theirs.
   */
  async function undoMove() {
    const last = lastMove;
    if (!last) return;
    setLastMove(null);
    const card = cards.find((c) => c.id === last.id);
    if (!card || keyOf(card) !== (last.column ?? last.to)) return;
    await update(last.id, last.back);
    settle(last.id);
  }

  /** A pointer's or finger's drop, into a gap between the cards drawn (drop-gap.ts). */
  function dropInGap(id: string, key: string, gap: number, from?: LetGo) {
    const place = placeOfGap(ownIndex(id, key), gap);
    // Let go beside its own place, it glides back home rather than snapping.
    if (place === null) {
      if (from) noteLetGo(id, from, false);
    } else void move(id, key, place, from);
  }

  function aim(next: Aim) {
    aimed.current = next;
    setOver((now) => (sameAim(now, next) ? now : next));
  }

  function release() {
    setDragging(null);
    aim(null);
  }

  /** A finger on a card: held, it lifts and follows (touch-drag.ts). */
  function touchStart(event: TouchEvent<HTMLElement>, id: string) {
    // A second finger while one is down is not a new drag: the first goes on.
    if (touching.current && event.touches.length > 1) return;
    touching.current?.();
    touching.current = startTouchDrag(event, {
      lift: () => {
        setDragging(id);
        aim(null);
      },
      aim: (x, y) => aim(aimAt(x, y)),
      drop: (from) => {
        const at = aimed.current;
        release();
        touching.current = null;
        if (at) latestDrop.current(id, at.column, at.index, from);
        else noteLetGo(id, from, false);
      },
      hold: () => {
        release();
        touching.current = null;
        setHeld(id);
      },
      cancel: () => {
        release();
        touching.current = null;
      },
    });
  }

  function lift(card: Card) {
    const own = keyOf(card);
    const index = column(own).findIndex((c) => c.id === card.id);
    setLifted({ id: card.id, column: own, index });
    setSaid(t('drag.lifted', { key: card.key }));
  }

  function shift(card: Card, key: string) {
    if (!lifted) return;
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      const others = column(lifted.column).filter((c) => c.id !== card.id).length;
      const index = Math.max(0, Math.min(others, lifted.index + (key === 'ArrowUp' ? -1 : 1)));
      setLifted({ ...lifted, index });
      setSaid(t('drag.position', { key: card.key, at: index + 1, of: others + 1 }));
      return;
    }
    const at = columns.findIndex((c) => c.key === lifted.column);
    const step = key === 'ArrowLeft' ? -1 : 1;
    const next = columns[Math.max(0, Math.min(columns.length - 1, at + step))]!;
    setLifted({ id: card.id, column: next.key, index: 0 });
    // Lower case mid-sentence: "to the top of in progress"; a board's own as it is written.
    const name = next.name ?? statusLabel(next.status, locale).toLowerCase();
    setSaid(t('drag.toTop', { key: card.key, column: name }));
  }

  function onKeyDown(event: KeyboardEvent, card: Card) {
    const { key } = event;
    const pick = key === ' ' || key === 'Enter';
    if (!lifted) {
      if (pick) {
        event.preventDefault();
        lift(card);
      }
      return;
    }
    if (lifted.id !== card.id) return;
    event.preventDefault();
    if (key === 'Escape') {
      setLifted(null);
      setSaid(t('drag.putBack', { key: card.key }));
    } else if (pick) {
      setLifted(null);
      setSaid(t('drag.dropped', { key: card.key }));
      void move(card.id, lifted.column, lifted.index);
    } else if (key.startsWith('Arrow')) {
      shift(card, key);
    }
  }

  /**
   * Put a lifted card back where it was: when focus leaves its Move button,
   * a lift left hanging would drop it later somewhere stale, and the
   * board's other keys would act on a card mid-move.
   */
  function putBack(card: Card) {
    if (lifted?.id !== card.id) return;
    setLifted(null);
    setSaid(t('drag.putBack', { key: card.key }));
  }

  /**
   * What a card needs to be dragged, by mouse or by finger. On a screen
   * mostly touched (`touchFirst`) the browser's own drag is off, so a long
   * press is never taken by both.
   */
  function cardProps(id: string, index: number, canMove: boolean, touchFirst = false) {
    return {
      'data-index': index,
      draggable: canMove && !touchFirst,
      onTouchStart: canMove ? (event: TouchEvent<HTMLElement>) => touchStart(event, id) : undefined,
      onDragStart: (event: DragEvent<HTMLElement>) => {
        event.dataTransfer.effectAllowed = 'move';
        const box = event.currentTarget.getBoundingClientRect();
        grip.current = { x: event.clientX - box.left, y: event.clientY - box.top };
        setDragging(id);
      },
      onDragEnd: release,
    };
  }

  /**
   * What a whole column needs to take a dropped card: anywhere in it, not
   * only on the cards already there, which in a short column is a sliver at
   * the top and a drop below it would put the card back where it was.
   */
  function columnProps(key: string) {
    return {
      'data-column': key,
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (!dragging) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        const index = slotUnder(event.currentTarget, event.clientY);
        aim({ column: key, index });
      },
      onDragLeave: (event: DragEvent<HTMLElement>) => {
        // Leaving for a card inside the column is not leaving the column.
        const into = event.relatedTarget as Node | null;
        if (!into || !event.currentTarget.contains(into)) {
          if (aimed.current?.column === key) aim(null);
        }
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        const gap =
          over?.column === key ? over.index : slotUnder(event.currentTarget, event.clientY);
        const id = dragging;
        release();
        if (!id) return;
        // Where the card was as it was let go: it glides from there into its place.
        const from = { left: event.clientX - grip.current.x, top: event.clientY - grip.current.y };
        dropInGap(id, key, gap, from);
      },
    };
  }

  /**
   * Whether the slot opens before the card at `index` in column `key` (or
   * after the last, at the column's length): not beside the dragged card's
   * own place, where dropping would leave it where it is.
   */
  function slotAt(key: string, index: number): boolean {
    if (!dragging || over?.column !== key || over.index !== index) return false;
    return placeOfGap(ownIndex(dragging, key), index) !== null;
  }

  /** Whether a dragged card is over this column now. */
  const isOver = (key: string) => over?.column === key;

  /** How a card looks while it is being moved. */
  function cardState(id: string) {
    if (dragging === id) return 'scale-[0.97] opacity-40';
    return lifted?.id === id ? 'ring-2 ring-accent-soft' : '';
  }

  /** The held card's menu has gone: focus goes back to the card, not the top of the page. */
  function letGoOfHeld() {
    const id = held;
    setHeld(null);
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-card="${id}"]`)?.focus({ preventScroll: true }),
    );
  }

  /** From the held card's menu: to the top of another column (by key), as the keyboard moves it. */
  const moveHeld = (id: string, key: string) => void move(id, key, 0);

  return {
    lastMove,
    undoMove,
    dismissMove,
    held,
    letGoOfHeld,
    moveHeld,
    dragging,
    over,
    lifted,
    said,
    lift,
    putBack,
    onKeyDown,
    cardProps,
    cardState,
    columnProps,
    slotAt,
    isOver,
  };
}

/** Where a card stood before a move, so the move can be undone. */
function whereItWas(card: Card, here: string) {
  return {
    status: card.status,
    stateId: card.stateId ?? null,
    position: card.position ?? here,
  };
}
