/**
 * Where a panel opened from a button goes when it is lifted above the page
 * (the browser's top layer), so no card or banner below can paint over it:
 * just under the button, across a phone's screen, or lined up with the
 * button's right edge on a wider one.
 */

/** Tailwind's `md`: narrower than this is a phone. */
const WIDE_FROM = 768;
/** The gap between the button and the panel, and the least margin from the screen's edges. */
const GAP = 8;
/** The panel's usual width on a wider screen (Tailwind's `w-96`). */
const WIDTH = 384;

type Box = { top: number; bottom: number; right: number };
export type PanelPlace = { top: number; left?: number; right: number; width?: number };

export function panelBelow(button: Box, viewportWidth: number, width = WIDTH): PanelPlace {
  const top = button.bottom + GAP;
  if (viewportWidth < WIDE_FROM) return { top, left: GAP, right: GAP };
  return {
    top,
    right: Math.max(GAP, viewportWidth - button.right),
    width: Math.min(width, viewportWidth - GAP * 2),
  };
}
