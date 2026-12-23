import type { CSSProperties } from 'react';
import { MARK_TILES } from '../../components/brand/mark.ts';
import { SKYLINE } from './skyline-model.ts';

/** The part of the mark's 32-unit box each tile fills, to draw it alone. */
const CUT_BOX = ['2 2 12 12', '16 2 13 12', '2 16 12 12', '16 16 14 12'];

/**
 * The edge of day, as a row of columns each capped with a tile of the mark
 * (`skyline-model.ts`). Decoration (`hero.css`): where the scroll plays the
 * opening it rises with day; elsewhere it stands on the line between the
 * night screen and the paper, swaying as that line scrolls past.
 */
export function Skyline() {
  return (
    <div aria-hidden="true" data-skyline="" className="pointer-events-none">
      {SKYLINE.map((column, index) => {
        const tile = MARK_TILES[column.tile];
        return (
          <div
            // The columns never move or change order.
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed row
            key={index}
            data-skyline-column=""
            style={{ '--pace': column.pace, '--phase': column.phase } as CSSProperties}
          >
            <svg
              aria-hidden="true"
              viewBox={CUT_BOX[column.tile]}
              data-skyline-cap=""
              preserveAspectRatio="xMidYMax meet"
              focusable="false"
            >
              {/* Paper is a stylesheet colour, which an SVG attribute cannot read. */}
              <path
                d={tile?.d}
                style={{ fill: column.coloured ? tile?.fill : 'rgb(var(--surface))' }}
              />
            </svg>
            <span data-skyline-bar="" />
          </div>
        );
      })}
    </div>
  );
}
