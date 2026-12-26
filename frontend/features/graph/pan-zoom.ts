/**
 * Moving about the graph: how far it is zoomed and where it sits in its
 * frame. A point on the graph at (x, y) shows at (x × k + view.x, y × k +
 * view.y) in the frame. Pure, so the sums are tested apart from the page.
 */

export type View = { x: number; y: number; k: number };

/** As far out and in as the graph zooms: a big board whole, a card twice its size. */
export const MIN_ZOOM = 0.2;
export const MAX_ZOOM = 2;
/** One press of a zoom button. */
export const ZOOM_STEP = 1.25;
/** Room left around the graph when it is fitted to its frame. */
const FIT_MARGIN = 16;
/** How quickly a wheel zooms: a notch of a mouse wheel is about a step. */
const WHEEL_RATE = 0.002;
/** A line of a wheel that scrolls by lines, in pixels. */
const LINE_HEIGHT = 16;
/** A trackpad's pinch comes as a wheel with small turns: made as quick as a mouse's. */
const PINCH_RATE = 8;
/** How far a press moves before it is a drag, not a click. */
export const DRAG_SLOP = 5;

const clampZoom = (k: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k));

/** Zoomed by `factor`, the point under (cx, cy) in the frame staying where it is. */
export function zoomAt(view: View, factor: number, cx: number, cy: number): View {
  const k = clampZoom(view.k * factor);
  const ratio = k / view.k;
  return { k, x: cx - (cx - view.x) * ratio, y: cy - (cy - view.y) * ratio };
}

/** Moved by (dx, dy) in the frame. */
export const panBy = (view: View, dx: number, dy: number): View => ({
  ...view,
  x: view.x + dx,
  y: view.y + dy,
});

/**
 * The whole graph in its frame, centred, never zoomed in past its own size
 * (a small graph stays readable, not blown up) nor out past the least zoom.
 */
export function fitView(
  width: number,
  height: number,
  frameWidth: number,
  frameHeight: number,
): View {
  if (width <= 0 || height <= 0 || frameWidth <= 0 || frameHeight <= 0) return { x: 0, y: 0, k: 1 };
  const k = clampZoom(
    Math.min(1, (frameWidth - FIT_MARGIN * 2) / width, (frameHeight - FIT_MARGIN * 2) / height),
  );
  return { k, x: (frameWidth - width * k) / 2, y: (frameHeight - height * k) / 2 };
}

/** The point (px, py) of the graph in the middle of the frame, at the same zoom. */
export function centreOn(
  view: View,
  px: number,
  py: number,
  frameWidth: number,
  frameHeight: number,
): View {
  return { k: view.k, x: frameWidth / 2 - px * view.k, y: frameHeight / 2 - py * view.k };
}

/**
 * Moved as little as needed for a box of the graph (a card) to be wholly in
 * the frame, with `margin` around it; unchanged when it already is. A box
 * bigger than the frame is lined up at its top left corner.
 */
export function bringIntoView(
  view: View,
  box: { x: number; y: number; width: number; height: number },
  frameWidth: number,
  frameHeight: number,
  margin = FIT_MARGIN,
): View {
  const shift = (start: number, size: number, frame: number) => {
    const end = start + size;
    if (start < margin || size > frame - margin * 2) return margin - start;
    if (end > frame - margin) return frame - margin - end;
    return 0;
  };
  const dx = shift(box.x * view.k + view.x, box.width * view.k, frameWidth);
  const dy = shift(box.y * view.k + view.y, box.height * view.k, frameHeight);
  return dx === 0 && dy === 0 ? view : panBy(view, dx, dy);
}

/**
 * How much a turn of the wheel zooms: up zooms in, down zooms out. `mode`
 * is the wheel event's deltaMode; `pinch` a trackpad's pinch (ctrlKey).
 */
export function wheelFactor(deltaY: number, mode: number, pinch = false): number {
  const pixels = (mode === 1 ? deltaY * LINE_HEIGHT : deltaY) * (pinch ? PINCH_RATE : 1);
  return Math.exp(-pixels * WHEEL_RATE);
}

/** How far apart two touches are. */
export const spread = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);
