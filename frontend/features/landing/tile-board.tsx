'use client';

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { MARK_TILES } from '../../components/brand/mark.ts';
import { useReducedMotion } from '../../lib/use-reduced-motion.ts';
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
  type TileShape,
} from './tile-board-model.ts';
import { useOnScreen } from './use-scroll.ts';

/** The same first board on the server and the client. */
const SEED = 20261223;
/** How often a tile moves on. */
const STEP_MS = 1700;
/** How long a tile takes to cross to its new lane. */
const MOVE_MS = 620;
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';

/**
 * A spring for tiles that land: a quick rise, about 9 per cent past the
 * mark, then a settle. Sampled from a damped spring (stiffness 170,
 * damping 16) as a CSS `linear()` curve, so no spring library runs.
 */
const SPRING =
  'linear(0, 0.046, 0.16, 0.309, 0.469, 0.623, 0.758, 0.87, 0.956, 1.018, 1.058, 1.079, 1.087, 1.084, 1.075, 1.063, 1.049, 1.036, 1.023, 1.013, 1.005, 0.999, 0.996, 0.993, 0.992, 0.993, 0.993, 0.994, 0.995, 0.997, 0.998, 0.999, 0.999, 1, 1, 1, 1)';

/** The spring where the browser can draw `linear()`, the plain ease elsewhere. */
function landing(): string {
  return typeof CSS !== 'undefined' && CSS.supports('transition-timing-function', SPRING)
    ? SPRING
    : EASE;
}
/** How far past the board a tile may be let go and still land on it. */
const DROP_MARGIN = 48;

/** Each shape cut from the mark: its path and the part of the 32 box it fills. */
const CUTS: Record<TileShape, { d: string; box: string; wide: number }> = {
  square: { d: MARK_TILES[0]?.d ?? '', box: '2 2 12 12', wide: 1 },
  bowl: { d: MARK_TILES[1]?.d ?? '', box: '16 2 13 12', wide: 13 / 12 },
  leg: { d: MARK_TILES[3]?.d ?? '', box: '16 16 14 12', wide: 14 / 12 },
};

/**
 * Work moving across a board, drawn with the mark's own pieces: every
 * couple of seconds a tile steps one lane on, and when Done is full its
 * oldest tile ships and a new one arrives in Todo.
 *
 * A mouse can pick a tile up and drop it on another lane; the board holds
 * still while it does, and a little after.
 *
 * Decoration, so hidden from assistive technology. It moves only while it
 * can be seen and the tab is open, and never under reduced motion. Moves are
 * played FLIP style: the board changes at once and each tile glides from
 * where it was to where it now is.
 */
export function TileBoard({ className = '' }: { className?: string }) {
  const [board, setBoard] = useState<Board>(() => boardOf(SEED));
  const [boardRef, onScreen] = useOnScreen<HTMLDivElement>();
  const reduced = useReducedMotion();
  const random = useRef(seeded(SEED + 1));
  const places = useRef(new Map<number, DOMRect>());

  // The board as last drawn, for the timer to step on from.
  const shown = useRef(board);
  shown.current = board;
  // While a tile is held, and until this time after, the board waits.
  const held = useRef(false);
  const restUntil = useRef(0);
  const grab = grabber({ boardRef, shown, places, held, restUntil, random, setBoard });

  useEffect(() => {
    if (!onScreen || reduced) return;
    let busy = false;
    const timer = window.setInterval(() => {
      const waiting = held.current || performance.now() < restUntil.current;
      if (document.hidden || busy || waiting || faint(boardRef.current)) return;
      const current = shown.current;
      const next = stepBoard(current, random.current);
      const gone = shippedBetween(current, next);
      if (gone.length === 0) {
        setBoard(next);
        return;
      }
      // A shipped tile fades out first, then the board moves on.
      busy = true;
      void Promise.all(gone.map((id) => fadeOut(boardRef.current, id))).then(() => {
        busy = false;
        // A tile picked up meanwhile, or dropped, wins over this step.
        if (held.current || shown.current !== current) return;
        setBoard(next);
      });
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, [onScreen, reduced, boardRef]);

  // A new size moves every tile at once: forget the old places, so the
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
      // A tile just dropped is still where the pointer left it; its glide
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
      className={`grid grid-cols-4 gap-x-[clamp(0.5rem,2vw,2.5rem)] [--tile:clamp(1.9rem,min(8.2vw,12.5svh),7.5rem)] ${className}`}
    >
      {LANES.map((name, lane) => (
        <div
          key={name}
          data-lane-drop={lane}
          className="grid content-start gap-[clamp(0.75rem,2vh,1.25rem)] rounded-b-xl border-t-2 border-content/15 pt-[clamp(0.75rem,2vh,1.25rem)] transition-colors duration-200 data-[drop-on]:bg-content/[0.05]"
        >
          <span
            aria-hidden="true"
            className="text-[clamp(0.85rem,1.1vw,1.05rem)] font-medium text-content/70"
          >
            {name}
          </span>
          <div
            aria-hidden="true"
            className="flex min-h-[calc(var(--tile)*3+1.5rem)] flex-col items-start gap-[clamp(0.4rem,0.9vw,0.75rem)]"
          >
            {laneOf(board, lane).map((tile) => (
              <Tile key={tile.id} tile={tile} onGrab={grab} />
            ))}
          </div>
        </div>
      ))}
      <p
        aria-hidden="true"
        className="col-span-4 mt-[clamp(0.5rem,1.5vh,1rem)] hidden text-right text-sm text-content/55 [@media(hover:hover)]:block"
      >
        Drag a tile to move it on.
      </p>
    </div>
  );
}

function Tile({
  tile,
  onGrab,
}: {
  tile: BoardTile;
  onGrab: (event: ReactPointerEvent<SVGSVGElement>, id: number) => void;
}) {
  const cut = CUTS[tile.shape];
  return (
    <svg
      aria-hidden="true"
      data-board-tile=""
      data-id={tile.id}
      data-lane={tile.lane}
      viewBox={cut.box}
      focusable="false"
      onPointerDown={(event) => onGrab(event, tile.id)}
      className="relative select-none [@media(hover:hover)]:cursor-grab data-[dragging]:z-10 data-[dragging]:cursor-grabbing data-[dragging]:[filter:drop-shadow(0_0.6rem_0.8rem_rgb(0_0_0/0.18))] data-[dragging]:[scale:1.08]"
      style={{ height: 'var(--tile)', width: `calc(var(--tile) * ${cut.wide})` }}
    >
      <path d={cut.d} fill={MARK_TILES[tile.tint]?.fill} />
    </svg>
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
 * Picking a tile up with a mouse or a pen (a finger is scrolling the page):
 * it follows the pointer, the lane under it lights, and let go it moves
 * there (`moveTile`) and glides into its place from where it was dropped.
 * A drop the board refuses, or one well off the board, glides it home.
 */
function grabber({ boardRef, shown, places, held, restUntil, random, setBoard }: GrabParts) {
  return (event: ReactPointerEvent<SVGSVGElement>, id: number) => {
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

/**
 * Whether the board is too faint to see: on a wide screen it waits,
 * invisible, on the opening's stage until the scroll brings it up.
 */
function faint(host: HTMLElement | null): boolean {
  const promise = host?.closest('[data-opening-hero]');
  return promise ? Number(getComputedStyle(promise).opacity) < 0.5 : false;
}

/** Fade one tile out where it stands; resolves when it has gone. */
function fadeOut(host: HTMLElement | null, id: number): Promise<void> {
  const element = host?.querySelector<SVGElement>(`[data-board-tile][data-id="${id}"]`);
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
