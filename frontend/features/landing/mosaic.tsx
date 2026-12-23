'use client';

import { type CSSProperties, useEffect, useState } from 'react';
import { LogoMark } from '../../components/brand/logo.tsx';
import { TINT_CLASSES } from '../../lib/tints.ts';
import {
  changeSome,
  MARK_INDEX,
  MOSAIC_COLUMNS,
  mosaicOf,
  STEP_MS,
  seeded,
  type Tile,
} from './mosaic-model.ts';
import { useOnScreen, useReducedMotion } from './use-scroll.ts';
import './mosaic.css';

/** Any fixed number: the opening mosaic is the same on every visit. */
const OPENING_SEED = 20261223;

/**
 * The strip of moving shapes under the hero's words.
 *
 * Decoration, so it is hidden from assistive technology. It moves only while
 * on screen and the tab is visible, a few tiles at a time; with reduced
 * motion it is the still opening frame.
 */
export function Mosaic() {
  const [tiles, setTiles] = useState<Tile[]>(() => mosaicOf(OPENING_SEED));
  const [ref, onScreen] = useOnScreen<HTMLDivElement>();
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!onScreen || reduced) return;
    const random = seeded(Date.now());
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      setTiles((current) => changeSome(current, random));
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, [onScreen, reduced]);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-mosaic=""
      data-tints="bright"
      style={{ '--cols': MOSAIC_COLUMNS } as CSSProperties}
    >
      {tiles.map((tile, index) => {
        const column = index % MOSAIC_COLUMNS;
        // Phones keep the middle six columns, mark included.
        const edge = column < 3 || column > 8;
        const style = {
          '--col': index % MOSAIC_COLUMNS,
          '--row': Math.floor(index / MOSAIC_COLUMNS),
          '--turn': tile.turn,
        } as CSSProperties;
        if (index === MARK_INDEX) {
          return (
            <span key="mark" data-cell="" data-edge={edge} style={style}>
              <span data-mark="">
                <LogoMark size={48} />
              </span>
            </span>
          );
        }
        return (
          // Keyed by position: the same tile changes shape, rather than a new
          // one replacing it, so the change is a morph and not a swap.
          // biome-ignore lint/suspicious/noArrayIndexKey: positions are fixed
          <span key={index} data-cell="" data-edge={edge} style={style}>
            <span data-tile="" data-shape={tile.shape} className={TINT_CLASSES[tile.tint].block} />
          </span>
        );
      })}
    </div>
  );
}
