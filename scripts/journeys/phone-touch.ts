/**
 * A finger on the page, over the Chrome DevTools protocol, for the phone
 * journeys: touches sent as the screen would send them, with touch
 * emulation on (phone.ts).
 */

import type { Page } from '../capture/cdp.ts';

export type Point = { x: number; y: number };

export const touch = (page: Page, type: string, at?: Point) =>
  page.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });

/** Several fingers at once: each point a finger down, with its own id. */
export const fingers = (page: Page, type: string, points: Point[]) =>
  page.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map((point, id) => ({ ...point, id })),
  });

/** A finger carried from one point to another, a step at a time. */
export async function carry(page: Page, from: Point, to: Point, stepMs = 25) {
  const steps = 10;
  for (let step = 1; step <= steps; step++) {
    await touch(page, 'touchMove', {
      x: from.x + ((to.x - from.x) * step) / steps,
      y: from.y + ((to.y - from.y) * step) / steps,
    });
    await Bun.sleep(stepMs);
  }
}

/** A quick tap, as a finger gives one: down and up in the same place. */
export async function tap(page: Page, at: Point) {
  await touch(page, 'touchStart', at);
  await Bun.sleep(40);
  await touch(page, 'touchEnd');
}

/** A swipe across, `dx` along from `from`, a little quicker than a carry. */
export async function swipe(page: Page, from: Point, dx: number) {
  await touch(page, 'touchStart', from);
  await carry(page, from, { x: from.x + dx, y: from.y + 4 }, 15);
  await touch(page, 'touchEnd');
}
