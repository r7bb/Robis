'use client';

import { CalendarBlankIcon } from '@phosphor-icons/react';
import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { springOr } from '../../lib/spring.ts';
import { useReducedMotion } from '../../lib/use-reduced-motion.ts';
import { cardFor, dueSoon } from './hero-cards.ts';
import { useLandingMotion } from './landing-motion.ts';
import {
  type Board,
  type BoardTile,
  boardOf,
  LANES,
  laneOf,
  moveTile,
  seeded,
  shippedBetween,
  stepBoard,
} from './tile-board-model.ts';
import { useOnScreen } from './use-scroll.ts';

/** The same first board on the server and the client. */
const SEED = 20261223;
/** How often a card moves on: slow enough to read one as it goes. */
const STEP_MS = 2400;
/** How long a card takes to cross to its new lane. */
const MOVE_MS = 620;
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';

/** Cards land on the shared spring, or on the plain ease where `linear()` is not drawn. */
const landing = (): string => springOr(EASE);
/** How far past the board a card may be let go and still land on it. */
const DROP_MARGIN = 48;

/**
 * The owner's face on a card, in the mark's four colours. Written out in
 * full so the stylesheet keeps every class.
 */
const FACES = [
  'bg-tint-lime text-tint-lime-ink',
  'bg-tint-sky text-tint-sky-ink',
  'bg-tint-coral text-tint-coral-ink',
  'bg-tint-amber text-tint-amber-ink',
] as const;

/**
 * Work moving across a board, as small issue cards like the app's: a key,
 * a title, the owner and a due mark (`hero-cards.ts`, all made up). Every
 * couple of seconds a card steps one lane on, and when Done is full its
 * oldest card ships and a new one arrives in To do.
 *
 * A mouse can pick a card up and drop it on another lane; the board holds
 * still while it does, and a little after.
 *
 * Decoration, so hidden from assistive technology: the example card
 * further down (`answers.tsx`) is the one a screen reader is told about.
 * It moves only while it can be seen and the tab is open, and never under
 * reduced motion or once paused from the header (a card can still be
 * dragged then). Moves are played FLIP style: the board changes at once
 * and each card glides from where it was to where it now is.
 *
 * Four lanes side by side on a laptop; on a phone or a tablet two by two,
 * with taller cards, so a title has room for two lines.
 */
export function TileBoard({ className = '' }: { className?: string }) {
  const [board, setBoard] = useState<Board>(() => boardOf(SEED));
  const [boardRef, onScreen] = useOnScreen<HTMLDivElement>();
  const reduced = useReducedMotion();
  const moving = useLandingMotion();
  const random = useRef(seeded(SEED + 1));
  const places = useRef(new Map<number, DOMRect>());

  // The board as last drawn, for the timer to step on from.
  const shown = useRef(board);
  shown.current = board;
  // While a card is held, and until this time after, the board waits.
  const held = useRef(false);
  const restUntil = useRef(0);
  const grab = grabber({ boardRef, shown, places, held, restUntil, random, setBoard });

  useEffect(() => {
    if (!onScreen || !moving) return;
    let busy = false;
    const timer = window.setInterval(() => {
      const waiting = held.current || performance.now() < restUntil.current;
      if (document.hidden || busy || waiting) return;
      const current = shown.current;
      const next = stepBoard(current, random.current);
      const gone = shippedBetween(current, next);
      if (gone.length === 0) {
        setBoard(next);
        return;
      }
      // A shipped card fades out first, then the board moves on.
      busy = true;
      void Promise.all(gone.map((id) => fadeOut(boardRef.current, id))).then(() => {
        busy = false;
        // A card picked up meanwhile, or dropped, wins over this step.
        if (held.current || shown.current !== current) return;
        setBoard(next);
      });
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, [onScreen, moving, boardRef]);

  // A new size moves every card at once: forget the old places, so the
  // next step does not play that as a move.
  useEffect(() => {
    const host = boardRef.current;
    if (!host) return;
    const resize = new ResizeObserver(() => {
      places.current = new Map();
    });
    resize.observe(host);
    return () => resize.disconnect();
  }, [boardRef]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs after every new board, to play the move it made.
  useLayoutEffect(() => {
    const host = boardRef.current;
    if (!host) return;
    const origin = host.getBoundingClientRect();
    const now = new Map<number, DOMRect>();
    for (const element of host.querySelectorAll<HTMLElement>('[data-board-tile]')) {
      // A card just dropped is still where the pointer left it; its glide
      // home starts from there (`grabber` noted the place).
      element.style.transform = '';
      const id = Number(element.dataset.id);
      const box = element.getBoundingClientRect();
      const place = new DOMRect(
        box.left - origin.left,
        box.top - origin.top,
        box.width,
        box.height,
      );
      now.set(id, place);
      const was = places.current.get(id);
      if (reduced || places.current.size === 0) continue;
      if (!was) {
        element.animate(
          [
            { opacity: 0, transform: 'scale(0.4)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: MOVE_MS, easing: landing() },
        );
      } else if (was.x !== place.x || was.y !== place.y) {
        element.animate(
          [
            { transform: `translate(${was.x - place.x}px, ${was.y - place.y}px)` },
            { transform: 'none' },
          ],
          { duration: MOVE_MS, easing: landing() },
        );
      }
    }
    places.current = now;
  }, [board]);

  return (
    <div
      ref={boardRef}
      data-board=""
      className={`grid grid-cols-2 gap-x-[clamp(0.75rem,1.6vw,1.5rem)] gap-y-6 [--card:6.5rem] lg:grid-cols-4 lg:[--card:clamp(5.75rem,11svh,6.5rem)] ${className}`}
    >
      {LANES.map((name, lane) => (
        <div
          key={name}
          data-lane-drop={lane}
          className="grid content-start gap-[clamp(0.6rem,1.4vh,0.9rem)] rounded-b-xl border-t-2 border-content/15 pt-[clamp(0.6rem,1.4vh,0.9rem)] transition-colors duration-200 data-[drop-on]:bg-content/[0.05]"
        >
          <span
            aria-hidden="true"
            className="text-[clamp(0.85rem,1.1vw,1rem)] font-medium text-content/70"
          >
            {name}
          </span>
          <div
            aria-hidden="true"
            className="flex min-h-[calc(var(--card)*3+1.2rem)] flex-col gap-[0.6rem]"
          >
            {laneOf(board, lane).map((tile) => (
              <Card key={tile.id} tile={tile} done={lane === LANES.length - 1} onGrab={grab} />
            ))}
          </div>
        </div>
      ))}
      <p
        aria-hidden="true"
        className="col-span-2 hidden text-right text-sm text-content/70 lg:col-span-4 [@media(hover:hover)]:block"
      >
        Drag a card to move it on.
      </p>
    </div>
  );
}

/** One card on the board, in the app's own words for a card (`hero-cards.ts`). */
function Card({
  tile,
  done,
  onGrab,
}: {
  tile: BoardTile;
  done: boolean;
  onGrab: (event: ReactPointerEvent<HTMLDivElement>, id: number) => void;
}) {
  const card = cardFor(tile.card);
  const soon = !done && dueSoon(card.due);
  return (
    <div
      data-board-tile=""
      data-id={tile.id}
      data-lane={tile.lane}
      onPointerDown={(event) => onGrab(event, tile.id)}
      className="relative flex h-[var(--card)] select-none flex-col justify-between gap-1 rounded-xl border border-[rgb(20_20_20/0.08)] bg-[rgb(255_255_255)] px-3 py-2.5 text-[rgb(20_20_20)] shadow-[0_1px_2px_rgb(20_20_20/0.06)] [@media(hover:hover)]:cursor-grab data-[dragging]:z-10 data-[dragging]:cursor-grabbing data-[dragging]:shadow-[0_0.8rem_1.6rem_rgb(20_20_20/0.16)] data-[dragging]:[scale:1.04]"
    >
      <div className="flex items-center justify-between gap-2 text-[0.7rem] font-medium tabular-nums sm:text-xs">
        <span className="text-[rgb(20_20_20/0.62)]">{card.key}</span>
        <span
          className={`inline-flex items-center gap-1 ${soon ? 'font-semibold text-[rgb(184_52_22)]' : 'text-[rgb(20_20_20/0.62)]'}`}
        >
          <CalendarBlankIcon aria-hidden="true" size={12} weight="bold" />
          {card.due}
        </span>
      </div>
      <p
        className={`line-clamp-2 text-[0.8rem] font-semibold leading-tight tracking-[-0.01em] sm:text-sm ${done ? 'text-[rgb(20_20_20/0.62)] line-through decoration-[rgb(20_20_20/0.3)]' : ''}`}
      >
        {card.title}
      </p>
      <div className="flex min-w-0 items-center gap-1.5 text-[0.7rem] font-medium text-[rgb(20_20_20/0.72)] sm:text-xs">
        <span
          className={`grid size-[1.15rem] shrink-0 place-items-center rounded-full text-[0.6rem] font-bold ${FACES[tile.tint % FACES.length]}`}
        >
          {card.owner.charAt(0)}
        </span>
        <span className="truncate">{card.owner}</span>
      </div>
    </div>
  );
}

type GrabParts = {
  boardRef: RefObject<HTMLDivElement | null>;
  shown: RefObject<Board>;
  places: RefObject<Map<number, DOMRect>>;
  held: RefObject<boolean>;
  restUntil: RefObject<number>;
  random: RefObject<() => number>;
  setBoard: (board: Board) => void;
};

/**
 * Picking a card up with a mouse or a pen (a finger is scrolling the page):
 * it follows the pointer, the lane under it lights, and let go it moves
 * there (`moveTile`) and glides into its place from where it was dropped.
 * A drop the board refuses, or one well off the board, glides it home.
 */
function grabber({ boardRef, shown, places, held, restUntil, random, setBoard }: GrabParts) {
  return (event: ReactPointerEvent<HTMLDivElement>, id: number) => {
    const host = boardRef.current;
    if (!host || event.pointerType === 'touch' || event.button !== 0) return;
    event.preventDefault();
    const element = event.currentTarget;
    element.setPointerCapture(event.pointerId);
    element.dataset.dragging = '';
    held.current = true;
    const startX = event.clientX;
    const startY = event.clientY;
    let lane: number | null = null;

    const onMove = (move: PointerEvent) => {
      element.style.transform = `translate(${move.clientX - startX}px, ${move.clientY - startY}px)`;
      lane = laneAt(host, move.clientX, move.clientY);
      for (const column of host.querySelectorAll<HTMLElement>('[data-lane-drop]')) {
        column.toggleAttribute('data-drop-on', Number(column.dataset.laneDrop) === lane);
      }
    };
    const onEnd = (end: PointerEvent) => {
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onEnd);
      element.removeEventListener('pointercancel', onEnd);
      element.removeEventListener('lostpointercapture', onEnd);
      for (const column of host.querySelectorAll('[data-lane-drop]')) {
        column.removeAttribute('data-drop-on');
      }
      delete element.dataset.dragging;
      held.current = false;
      restUntil.current = performance.now() + STEP_MS;

      const current = shown.current;
      const next =
        end.type === 'pointerup' && lane !== null
          ? moveTile(current, id, lane, random.current)
          : current;
      const dx = end.clientX - startX;
      const dy = end.clientY - startY;
      if (next === current) {
        element.style.transform = '';
        element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
          duration: MOVE_MS,
          easing: landing(),
        });
        return;
      }
      // Its glide into the new lane starts where it was let go.
      const origin = host.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      places.current.set(
        id,
        new DOMRect(box.left - origin.left, box.top - origin.top, box.width, box.height),
      );
      const gone = shippedBetween(current, next);
      void Promise.all(gone.map((shipped) => fadeOut(host, shipped))).then(() => setBoard(next));
    };
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerup', onEnd);
    element.addEventListener('pointercancel', onEnd);
    // Capture lost any other way still lets go, so the board never stays held.
    element.addEventListener('lostpointercapture', onEnd);
  };
}

/** The lane under the pointer: the nearest column, if the pointer is on or by the board. */
function laneAt(host: HTMLElement, x: number, y: number): number | null {
  const board = host.getBoundingClientRect();
  const near =
    x >= board.left - DROP_MARGIN &&
    x <= board.right + DROP_MARGIN &&
    y >= board.top - DROP_MARGIN &&
    y <= board.bottom + DROP_MARGIN;
  if (!near) return null;
  let best: number | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const column of host.querySelectorAll<HTMLElement>('[data-lane-drop]')) {
    const box = column.getBoundingClientRect();
    const distance = Math.abs(x - (box.left + box.width / 2));
    if (distance < bestDistance) {
      bestDistance = distance;
      best = Number(column.dataset.laneDrop);
    }
  }
  return best;
}

/** Fade one card out where it stands; resolves when it has gone. */
function fadeOut(host: HTMLElement | null, id: number): Promise<void> {
  const element = host?.querySelector<HTMLElement>(`[data-board-tile][data-id="${id}"]`);
  if (!element) return Promise.resolve();
  const fade = element.animate(
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateY(-0.5rem) scale(0.8)' },
    ],
    { duration: 320, easing: EASE, fill: 'forwards' },
  );
  return fade.finished.then(
    () => undefined,
    () => undefined,
  );
}
