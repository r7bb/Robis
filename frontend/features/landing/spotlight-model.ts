/**
 * The arithmetic behind the soft light that follows a mouse across the
 * landing tiles (`spotlight.tsx`). Pure, so it is tested without a page.
 */

/** A point on the screen, in CSS pixels. */
export type Point = { readonly x: number; readonly y: number };

/** Where a tile's top left corner sits on the screen, as a bounding box gives it. */
type Corner = { readonly left: number; readonly top: number };

/** Screens that point with hover and precision: a mouse, a trackpad or a pen. */
export const SPOT_QUERY = '(hover: hover) and (pointer: fine)';

/**
 * Where the light sits on a tile: the pointer measured from the tile's top
 * left corner, in whole pixels so a pointer resting still writes nothing
 * new. Not held inside the tile: a tile beside the pointer gets a spot just
 * off its edge, so its rim catches the edge of the light as the pointer
 * nears it.
 */
export function spotWithin(pointer: Point, tile: Corner): Point {
  return { x: Math.round(pointer.x - tile.left), y: Math.round(pointer.y - tile.top) };
}

/** The spot as the two custom properties the style reads. */
export function spotVars(spot: Point): Readonly<Record<'--spot-x' | '--spot-y', string>> {
  return { '--spot-x': `${spot.x}px`, '--spot-y': `${spot.y}px` };
}

/** A mouse or a pen gets the light; a finger has nothing to follow. */
export function lightsUp(pointerType: string): boolean {
  return pointerType === 'mouse' || pointerType === 'pen';
}
