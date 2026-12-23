'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MARK_TILES } from '../../components/brand/mark.ts';
import { useReducedMotion } from '../../lib/use-reduced-motion.ts';
import { AutoToggle } from './auto-advance.tsx';
import { toggleMotion, useMotionPaused } from './motion-pause.ts';
import {
  type Board,
  type BoardTile,
  boardOf,
  LANES,
  laneOf,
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
 * Decoration, so hidden from assistive technology; the button in the Done
 * lane pauses it, and with it all the page's motion (`motion-pause.ts`).
 * It moves only while it can be seen and the tab is open, and never under
 * reduced motion. Moves are
 * played FLIP style: the board changes at once and each tile glides from
 * where it was to where it now is.
 */
export function TileBoard({ className = '' }: { className?: string }) {
  const [board, setBoard] = useState<Board>(() => boardOf(SEED));
  const [boardRef, onScreen] = useOnScreen<HTMLDivElement>();
  const reduced = useReducedMotion();
  const paused = useMotionPaused();
  const random = useRef(seeded(SEED + 1));
  const places = useRef(new Map<number, DOMRect>());

  // The board as last drawn, for the timer to step on from.
  const shown = useRef(board);
  shown.current = board;

  useEffect(() => {
    if (!onScreen || reduced || paused) return;
    let busy = false;
    const timer = window.setInterval(() => {
      if (document.hidden || busy || faint(boardRef.current)) return;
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
        setBoard(next);
      });
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, [onScreen, reduced, paused, boardRef]);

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
          { duration: MOVE_MS, easing: EASE },
        );
      } else if (was.x !== place.x || was.y !== place.y) {
        element.animate(
          [
            { transform: `translate(${was.x - place.x}px, ${was.y - place.y}px)` },
            { transform: 'none' },
          ],
          { duration: MOVE_MS, easing: EASE },
        );
      }
    }
    places.current = now;
  }, [board]);

  return (
    <div
      ref={boardRef}
      data-board=""
      className={`grid grid-cols-4 gap-x-[clamp(0.5rem,2vw,2.5rem)] [--tile:clamp(1.9rem,4.4vw,4.25rem)] ${className}`}
    >
      {LANES.map((name, lane) => (
        <div key={name} className="grid content-start gap-4 border-t-2 border-content/15 pt-4">
          <div className="flex min-h-9 items-center justify-between gap-2">
            <span aria-hidden="true" className="text-sm font-medium text-content/70">
              {name}
            </span>
            {lane === LANES.length - 1 && !reduced ? (
              <AutoToggle
                stopped={paused}
                onToggle={toggleMotion}
                label="the page's motion"
                className="text-content"
              />
            ) : null}
          </div>
          <div
            aria-hidden="true"
            className="flex min-h-[calc(var(--tile)*2+0.75rem)] flex-wrap content-start gap-3"
          >
            {laneOf(board, lane).map((tile) => (
              <Tile key={tile.id} tile={tile} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Tile({ tile }: { tile: BoardTile }) {
  const cut = CUTS[tile.shape];
  return (
    <svg
      aria-hidden="true"
      data-board-tile=""
      data-id={tile.id}
      data-lane={tile.lane}
      viewBox={cut.box}
      focusable="false"
      style={{ height: 'var(--tile)', width: `calc(var(--tile) * ${cut.wide})` }}
    >
      <path d={cut.d} fill={MARK_TILES[tile.tint]?.fill} />
    </svg>
  );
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
