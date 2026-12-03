/**
 * A whiteboard as plain data: shapes on an endless board, arrows tying
 * two of them together. Kept in a shared Yjs map, one entry per shape, so
 * two people moving different notes never get in each other's way; the
 * same shape moved by both settles on the last move.
 */

const SHAPE_KINDS = ['note', 'rect', 'ellipse', 'text', 'arrow'] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];

export const COLOURS = ['yellow', 'pink', 'blue', 'green', 'purple', 'grey'] as const;
export type Colour = (typeof COLOURS)[number];

export type Shape = {
  id: string;
  kind: ShapeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  colour: Colour;
  /** Stacking order: higher sits on top. */
  z: number;
  /** For an arrow: the shapes it runs between. */
  from: string | null;
  to: string | null;
};

export type Point = { x: number; y: number };
export type View = { x: number; y: number; zoom: number };

export const MIN_W = 40;
export const MIN_H = 24;
const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 3;
/** Words on one shape; a board is for short things. */
export const MAX_TEXT = 500;
/** Shapes one board draws at most; a peer writing more cannot stall everyone's page. */
export const MAX_SHAPES = 2000;
/** Far beyond any real board; keeps a bad peer's numbers from breaking the page. */
const LIMIT = 1_000_000;

const SIZES: Record<Exclude<ShapeKind, 'arrow'>, { w: number; h: number }> = {
  note: { w: 160, h: 120 },
  rect: { w: 160, h: 100 },
  ellipse: { w: 140, h: 100 },
  text: { w: 200, h: 40 },
};

/** A new shape centred on the point where it was placed. */
export function newShape(
  kind: Exclude<ShapeKind, 'arrow'>,
  at: Point,
  id: string,
  z: number,
  colour: Colour,
): Shape {
  const { w, h } = SIZES[kind];
  return {
    id,
    kind,
    x: Math.round(at.x - w / 2),
    y: Math.round(at.y - h / 2),
    w,
    h,
    text: '',
    colour,
    z,
    from: null,
    to: null,
  };
}

/** An arrow from one shape to another; it follows them when they move. */
export function newArrow(id: string, from: string, to: string, z: number, colour: Colour): Shape {
  return { id, kind: 'arrow', x: 0, y: 0, w: 0, h: 0, text: '', colour, z, from, to };
}

export const moved = (shape: Shape, dx: number, dy: number): Shape => ({
  ...shape,
  x: Math.round(shape.x + dx),
  y: Math.round(shape.y + dy),
});

export const resized = (shape: Shape, w: number, h: number): Shape => ({
  ...shape,
  w: Math.max(MIN_W, Math.round(w)),
  h: Math.max(MIN_H, Math.round(h)),
});

export const withText = (shape: Shape, text: string): Shape => ({
  ...shape,
  text: text.slice(0, MAX_TEXT),
});

/** The next stacking order: a placed or picked-up shape goes on top. */
export const topZ = (shapes: readonly Shape[]): number =>
  shapes.reduce((top, shape) => Math.max(top, shape.z), 0) + 1;

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= LIMIT;

const idOrNull = (value: unknown): value is string | null =>
  value === null || (typeof value === 'string' && value.length <= 64);

/** A shape read back from the shared map, which any editor can write: checked, not trusted. */
export function isShape(value: unknown): value is Shape {
  if (typeof value !== 'object' || value === null) return false;
  const shape = value as Record<string, unknown>;
  return (
    typeof shape.id === 'string' &&
    shape.id.length <= 64 &&
    SHAPE_KINDS.includes(shape.kind as ShapeKind) &&
    COLOURS.includes(shape.colour as Colour) &&
    typeof shape.text === 'string' &&
    shape.text.length <= MAX_TEXT &&
    [shape.x, shape.y, shape.w, shape.h, shape.z].every(finite) &&
    idOrNull(shape.from) &&
    idOrNull(shape.to)
  );
}

/** Every well-formed shape, bottom first; arrows whose ends are gone are left out. */
export function readShapes(values: readonly unknown[]): Shape[] {
  const shapes = values.filter(isShape).slice(0, MAX_SHAPES);
  const ids = new Set(shapes.filter((s) => s.kind !== 'arrow').map((s) => s.id));
  return shapes
    .filter((s) => s.kind !== 'arrow' || (ids.has(s.from ?? '') && ids.has(s.to ?? '')))
    .sort((a, b) => a.z - b.z || a.id.localeCompare(b.id));
}

/** A shape and every arrow tied to it: what goes when it is deleted. */
export function removalOf(shapes: readonly Shape[], id: string): string[] {
  return [id, ...shapes.filter((s) => s.from === id || s.to === id).map((s) => s.id)];
}

/**
 * The words on the board, top to bottom and left to right, one shape a
 * line. Kept as the document's text, so a whiteboard is found by search,
 * exported and versioned like any other document.
 */
export function boardText(shapes: readonly Shape[]): string {
  return shapes
    .filter((s) => s.kind !== 'arrow' && s.text.trim() !== '')
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((s) => s.text.trim())
    .join('\n');
}

const centre = (s: Shape): Point => ({ x: s.x + s.w / 2, y: s.y + s.h / 2 });

/** Where the line from a shape's centre toward a point leaves its box. */
function edgePoint(shape: Shape, toward: Point): Point {
  const c = centre(shape);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const scale = Math.min(
    dx === 0 ? Number.POSITIVE_INFINITY : shape.w / 2 / Math.abs(dx),
    dy === 0 ? Number.POSITIVE_INFINITY : shape.h / 2 / Math.abs(dy),
  );
  return { x: c.x + dx * scale, y: c.y + dy * scale };
}

/** An arrow's two ends, on the edges of the shapes it joins. */
export function arrowEnds(from: Shape, to: Shape): { start: Point; end: Point } {
  return { start: edgePoint(from, centre(to)), end: edgePoint(to, centre(from)) };
}

/** A point on screen (relative to the board's box) as a point on the board. */
export const toBoard = (view: View, screen: Point): Point => ({
  x: (screen.x - view.x) / view.zoom,
  y: (screen.y - view.y) / view.zoom,
});

/** Zoom by a factor, keeping the board point under `at` where it is on screen. */
export function zoomedAt(view: View, factor: number, at: Point): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom * factor));
  const ratio = zoom / view.zoom;
  return { zoom, x: at.x - (at.x - view.x) * ratio, y: at.y - (at.y - view.y) * ratio };
}

/** A view that shows every shape in a box of the given size, never closer than 1:1. */
export function fitted(shapes: readonly Shape[], width: number, height: number): View {
  const boxes = shapes.filter((s) => s.kind !== 'arrow');
  if (boxes.length === 0) return { x: width / 2, y: height / 2, zoom: 1 };
  const pad = 48;
  // Folded rather than spread: a very large board would overflow the call stack.
  const edges = boxes.reduce(
    (box, s) => ({
      left: Math.min(box.left, s.x),
      top: Math.min(box.top, s.y),
      right: Math.max(box.right, s.x + s.w),
      bottom: Math.max(box.bottom, s.y + s.h),
    }),
    { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
  );
  const left = edges.left - pad;
  const top = edges.top - pad;
  const right = edges.right + pad;
  const bottom = edges.bottom + pad;
  const zoom = Math.max(MIN_ZOOM, Math.min(1, width / (right - left), height / (bottom - top)));
  return {
    zoom,
    x: (width - (right - left) * zoom) / 2 - left * zoom,
    y: (height - (bottom - top) * zoom) / 2 - top * zoom,
  };
}

/** The topmost shape (not an arrow) under a board point, if any. */
export function shapeAt(shapes: readonly Shape[], point: Point): Shape | null {
  for (let index = shapes.length - 1; index >= 0; index -= 1) {
    const s = shapes[index]!;
    if (s.kind === 'arrow') continue;
    if (point.x >= s.x && point.x <= s.x + s.w && point.y >= s.y && point.y <= s.y + s.h) {
      return s;
    }
  }
  return null;
}

/** The three corners of an arrow's head, its tip on `end`, pointing away from `start`. */
export function arrowHead(start: Point, end: Point, size = 10): [Point, Point, Point] {
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const spread = Math.PI / 7;
  const corner = (turn: number): Point => ({
    x: end.x - size * Math.cos(angle + turn),
    y: end.y - size * Math.sin(angle + turn),
  });
  return [end, corner(spread), corner(-spread)];
}
