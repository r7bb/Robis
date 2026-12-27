/**
 * How often an ambient canvas (the landing field, the /start threads) draws.
 *
 * `requestAnimationFrame` fires at the screen's own rate, 120 times a second
 * on a ProMotion laptop. A slow drift reads just as smoothly at 30, so at
 * rest the loop skips frames until the next one is due, and only while the
 * pointer moves does it draw at 60, so a ripple under the hand keeps up.
 */

/** Frames a second while nothing happens. */
export const AMBIENT_FPS = 30;
/** Frames a second while the pointer moves, and a little after. */
export const ACTIVE_FPS = 60;
/** How long after the pointer last moved the canvas still counts as active. */
export const ACTIVE_FOR_MS = 1500;
/**
 * Frames land a hair early or late; without slack a 60 Hz screen aiming at
 * 30 would sometimes wait three frames instead of two.
 */
const SLACK_MS = 2;

/**
 * Whether a frame should be drawn now, given when the last one was drawn and
 * when the pointer last moved (both in `performance.now()` time).
 */
export function frameDue(now: number, drawnAt: number, pointerAt: number): boolean {
  const fps = now - pointerAt < ACTIVE_FOR_MS ? ACTIVE_FPS : AMBIENT_FPS;
  return now - drawnAt >= 1000 / fps - SLACK_MS;
}
