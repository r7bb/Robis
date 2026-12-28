/**
 * When and where a tooltip shows (components/tip-layer.tsx). No DOM here.
 *
 * The first tooltip waits a moment, so a pointer passing over the page
 * does not set them flashing; once one has shown, the next shows at once
 * while the pointer moves along a row of buttons, and the wait comes back
 * only after a pause with none shown.
 */

/** How long the pointer rests on something before its first tooltip shows. */
export const TIP_DELAY_MS = 450;

/** How soon after one tooltip goes that the next shows without waiting. */
export const TIP_WARM_MS = 400;

/** Space between the tooltip and what it names, and from the window's edge. */
export const TIP_GAP_PX = 6;

/**
 * How long to wait before showing a tooltip: none while one is showing or
 * has just gone, the full wait otherwise.
 */
export function tipDelay(now: number, showing: boolean, lastHiddenAt: number | null): number {
  if (showing) return 0;
  if (lastHiddenAt !== null && now - lastHiddenAt <= TIP_WARM_MS) return 0;
  return TIP_DELAY_MS;
}

type Box = { left: number; top: number; width: number; height: number };
type Size = { width: number; height: number };

/**
 * Where a tooltip goes: centred under what it names, above it when there
 * is no room below, and kept inside the window on every side.
 */
export function placeTip(
  anchor: Box,
  tip: Size,
  view: Size,
): { left: number; top: number; side: 'below' | 'above' } {
  const centred = anchor.left + anchor.width / 2 - tip.width / 2;
  const left = clamp(centred, TIP_GAP_PX, view.width - tip.width - TIP_GAP_PX);
  const below = anchor.top + anchor.height + TIP_GAP_PX;
  if (below + tip.height + TIP_GAP_PX <= view.height) return { left, top: below, side: 'below' };
  const above = anchor.top - TIP_GAP_PX - tip.height;
  return { left, top: Math.max(TIP_GAP_PX, above), side: 'above' };
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(value, Math.max(low, high)));
}

/**
 * What a control's title does for a screen reader while its tooltip shows
 * (the title is lifted off so the browser does not draw its own as well):
 * `name` when it was the control's only name, so it stays its name;
 * `describe` when it adds something beyond the name; `none` when it only
 * repeats it.
 */
export function titleRole(
  title: string,
  control: { ariaLabel: string | null; labelledBy: boolean; text: string },
): 'name' | 'describe' | 'none' {
  const said = title.trim();
  const name = control.ariaLabel?.trim() || control.text.trim();
  if (!control.labelledBy && !name) return 'name';
  return said === name ? 'none' : 'describe';
}
