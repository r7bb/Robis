/**
 * The phone's tab bar, smaller while you read down a screen and full size
 * again the moment you head back up, as apps' bars do: a word on whether
 * it is compact, from where the screen was and is scrolled to. A little
 * movement either way changes nothing, so a resting thumb does not make
 * it flicker; near the top it is always full size.
 */

/** Scrolled less than this from the top, the bar is full size. */
export const NEAR_TOP_PX = 48;
/** Movement smaller than this, either way, leaves the bar as it was. */
export const JITTER_PX = 8;

export function nextCompact(compact: boolean, from: number, to: number): boolean {
  if (to <= NEAR_TOP_PX) return false;
  const moved = to - from;
  if (Math.abs(moved) < JITTER_PX) return compact;
  return moved > 0;
}
