'use client';

import { type CSSProperties, type RefObject, useEffect, useRef } from 'react';
import { MARK_TILES } from '../../components/brand/mark.ts';
import { wordmarkFont } from '../../components/brand/wordmark-font.ts';
import { PIECES, SPARKS } from './opening-pieces.ts';

/** The name, a letter at a time, so each can wake under the pointer. */
const NAME_LETTERS = ['R', 'o', 'b', 'i', 's'];

/** How far the pointer reaches: letters in name heights, sparks in pixels. */
const LETTER_REACH = 1.1;
const SPARK_REACH = 240;
/** How far a spark shies from the pointer at the closest, in pixels. */
const SPARK_SHY = 72;

/** The part of the mark's 32-unit box each tile fills, to draw it alone. */
const CUT_BOX = ['2 2 12 12', '16 2 13 12', '2 16 12 12', '16 16 14 12'];

/**
 * The opening: the name, alone on the dark page, its mark in pieces.
 *
 * The name stands at the left, as large as the screen allows, and wakes
 * under the pointer: each letter near it lifts and grows heavier. The four
 * tiles of its R float loosely round the mark and lean away from the
 * pointer; a few smaller ones, cut from the same shapes, drift on the open
 * right and shy from it. Scrolling gathers the four into the mark and
 * sends the small ones out past the edges, and then
 * the whole name travels up into the header and becomes its logo: one
 * name on the page, never two (`hero.css` holds the choreography).
 *
 * The giant name is built exactly as the header's `Logo` is, in `em`, so it
 * is that logo at a larger size and shrinks onto it without a seam. Where
 * the header's logo sits is measured here, once and on every resize, and
 * handed to the stylesheet as the distance and the scale to travel.
 */
export function Opening({ nameRef }: { nameRef?: RefObject<HTMLSpanElement | null> }) {
  const ownRef = useRef<HTMLSpanElement>(null);
  const lockup = nameRef ?? ownRef;
  const intro = useRef<HTMLDivElement>(null);
  useDock(lockup);
  useLean(lockup);
  usePointerPlay(intro);

  return (
    <div
      ref={intro}
      data-opening-intro=""
      className="grid min-h-[100svh] items-center justify-items-start px-[var(--gutter)] [--gutter:clamp(1.25rem,6vw,7rem)]"
    >
      <div
        aria-hidden="true"
        data-sparks=""
        className="pointer-events-none absolute inset-0 overflow-clip"
      >
        {SPARKS.map((spark) => (
          <span
            key={`${spark.at[0]}-${spark.at[1]}`}
            data-spark-at=""
            style={spark.style as CSSProperties}
            className="absolute"
          >
            <span data-spark="" className="absolute left-0 top-0">
              {spark.shapes.map((tile, step) => (
                <svg
                  key={tile}
                  aria-hidden="true"
                  data-spark-shape=""
                  viewBox={CUT_BOX[tile]}
                  style={{ '--i': step } as CSSProperties}
                  className="absolute inset-0 h-full w-full"
                  focusable="false"
                >
                  <path d={MARK_TILES[tile]?.d} fill={MARK_TILES[tile]?.fill} />
                </svg>
              ))}
            </span>
          </span>
        ))}
      </div>
      <span
        ref={lockup}
        data-dock-big=""
        aria-hidden="true"
        className="inline-flex items-center gap-[0.45em] text-[clamp(3.2rem,12.5vw,14rem)] leading-none"
      >
        <span className="relative h-[1.5em] w-[1.5em] shrink-0">
          {MARK_TILES.map((tile, index) => (
            <span
              key={tile.name}
              data-piece=""
              style={PIECES[index]?.style as CSSProperties}
              className="absolute inset-0"
            >
              <span data-piece-drift="" className="block h-full w-full">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 32 32"
                  className="block h-full w-full"
                  focusable="false"
                >
                  <path d={tile.d} fill={tile.fill} />
                </svg>
              </span>
            </span>
          ))}
        </span>
        <span
          data-name-word=""
          className={`${wordmarkFont.className} font-bold tracking-[-0.035em]`}
        >
          {NAME_LETTERS.map((letter) => (
            <span key={letter} data-letter="">
              {letter}
            </span>
          ))}
        </span>
      </span>
    </div>
  );
}

/**
 * Where the header's logo is, as the distance and scale for the giant name
 * to travel there: `--dock-x`, `--dock-y` and `--dock-s` on the name.
 *
 * The name's own place is read from layout offsets, not its box on screen,
 * because the scroll may already have it part of the way there.
 */
function useDock(lockup: RefObject<HTMLSpanElement | null>) {
  useEffect(() => {
    const name = lockup.current;
    const stage = name?.closest<HTMLElement>('[data-opening-stage]');
    if (!name || !stage) return;

    const measure = () => {
      const target = document.querySelector('[data-dock]')?.getBoundingClientRect();
      if (!target || name.offsetWidth === 0) return;
      let left = 0;
      let top = 0;
      for (let node: HTMLElement | null = name; node && node !== stage; ) {
        left += node.offsetLeft;
        top += node.offsetTop;
        node = node.offsetParent as HTMLElement | null;
      }
      // The stage is pinned to the top while the name docks, so only its
      // left edge can sit away from the window's.
      const stageLeft = stage.getBoundingClientRect().left;
      name.style.setProperty('--dock-x', `${target.left - stageLeft - left}px`);
      name.style.setProperty('--dock-y', `${target.top - top}px`);
      name.style.setProperty('--dock-s', String(target.width / name.offsetWidth));
    };

    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(stage);
    const dock = document.querySelector('[data-dock]');
    if (dock) resize.observe(dock);
    // The wordmark's font arrives after first paint and changes its width.
    void document.fonts?.ready.then(measure);
    return () => resize.disconnect();
  }, [lockup]);
}

/**
 * The loose tiles lean away from the pointer: `--lean-x` and `--lean-y`,
 * from -1 to 1, set once a frame at most and never through React.
 */
function useLean(lockup: RefObject<HTMLSpanElement | null>) {
  useEffect(() => {
    const name = lockup.current;
    const host = name?.closest('section');
    if (!name || !host) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const apply = () => {
      frame = 0;
      name.style.setProperty('--lean-x', x.toFixed(3));
      name.style.setProperty('--lean-y', y.toFixed(3));
    };
    const onMove = (event: PointerEvent) => {
      x = (event.clientX / window.innerWidth) * 2 - 1;
      y = (event.clientY / window.innerHeight) * 2 - 1;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    host.addEventListener('pointermove', onMove);
    return () => {
      cancelAnimationFrame(frame);
      host.removeEventListener('pointermove', onMove);
    };
  }, [lockup]);
}

/** 0 far away, 1 on top: eased, so the edge of the reach is soft. */
function nearness(distance: number, reach: number) {
  const t = Math.max(0, 1 - distance / reach);
  return t * t * (3 - 2 * t);
}

/**
 * The name and the small tiles answer the pointer: `--near` on each letter,
 * from 0 to 1, and `--px`/`--py` on each spark, pushing it away. A mouse or
 * a pen only (a finger is scrolling), never under reduced motion, set once
 * a frame at most and never through React. All settle back when it leaves.
 */
function usePointerPlay(intro: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const host = intro.current;
    if (!host || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const letters = [...host.querySelectorAll<HTMLElement>('[data-letter]')];
    const sparks = [...host.querySelectorAll<HTMLElement>('[data-spark-at]')];
    let frame = 0;
    let x = 0;
    let y = 0;

    const apply = () => {
      frame = 0;
      for (const letter of letters) {
        const box = letter.getBoundingClientRect();
        const reach = box.height * LETTER_REACH;
        const distance = Math.hypot(x - (box.left + box.width / 2), y - (box.top + box.height / 2));
        letter.style.setProperty('--near', nearness(distance, reach).toFixed(3));
      }
      for (const spark of sparks) {
        const box = spark.getBoundingClientRect();
        const dx = box.left - x;
        const dy = box.top - y;
        const distance = Math.hypot(dx, dy) || 1;
        const push = nearness(distance, SPARK_REACH) * SPARK_SHY;
        spark.style.setProperty('--px', `${((dx / distance) * push).toFixed(1)}px`);
        spark.style.setProperty('--py', `${((dy / distance) * push).toFixed(1)}px`);
      }
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      x = event.clientX;
      y = event.clientY;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      for (const letter of letters) letter.style.setProperty('--near', '0');
      for (const spark of sparks) {
        spark.style.setProperty('--px', '0px');
        spark.style.setProperty('--py', '0px');
      }
    };
    host.addEventListener('pointermove', onMove);
    host.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(frame);
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
    };
  }, [intro]);
}
