/**
 * Which part of a photo a crop takes: the largest frame of the chosen shape
 * the photo holds, made smaller by zooming, moved by dragging, and taken
 * from the photo turned in quarter turns. Plain arithmetic, so the preview
 * and the saved picture take exactly the same part.
 */

export type Framing = {
  /** 1 is the largest frame the photo holds; 4 the closest in. */
  zoom: number;
  /** Where the frame sits across the room it has: -1 at the left edge, 1 at the right. */
  x: number;
  /** The same, down: -1 at the top, 1 at the bottom. */
  y: number;
  /** Quarter turns clockwise, 0 to 3. */
  turns: number;
};

export const FRAMING_START: Framing = { zoom: 1, x: 0, y: 0, turns: 0 };

const ZOOM_MIN = 1;
const ZOOM_MAX = 4;

type Size = { width: number; height: number };
export type Rect = { x: number; y: number; width: number; height: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The photo's size once turned: a quarter turn swaps its sides. */
export function turnedSize(width: number, height: number, turns: number): Size {
  return turns % 2 === 1 ? { width: height, height: width } : { width, height };
}

/**
 * The part of the photo (turned as `framing` says) that the frame covers,
 * in the turned photo's pixels. `aspect` is the frame's width over height.
 */
export function sourceRect(width: number, height: number, aspect: number, framing: Framing): Rect {
  const photo = turnedSize(width, height, framing.turns);
  // The largest frame of this shape inside the photo, then zoomed in.
  const fits = photo.width / photo.height > aspect;
  const fullHeight = fits ? photo.height : photo.width / aspect;
  const frameHeight = fullHeight / framing.zoom;
  const frameWidth = frameHeight * aspect;
  const roomX = (photo.width - frameWidth) / 2;
  const roomY = (photo.height - frameHeight) / 2;
  return {
    x: roomX + framing.x * roomX,
    y: roomY + framing.y * roomY,
    width: frameWidth,
    height: frameHeight,
  };
}

/** The framing zoomed to `zoom`, held to its range. A new framing. */
export function zoomTo(framing: Framing, zoom: number): Framing {
  return { ...framing, zoom: clamp(zoom, ZOOM_MIN, ZOOM_MAX) };
}

/**
 * The framing after the picture is dragged by `dx`, `dy` screen pixels in a
 * preview `view` big: dragging the picture right shows more of its left.
 * Never past an edge; a new framing.
 */
export function panBy(
  framing: Framing,
  dx: number,
  dy: number,
  view: Size,
  photo: Size,
  aspect: number,
): Framing {
  const turned = turnedSize(photo.width, photo.height, framing.turns);
  const frame = sourceRect(photo.width, photo.height, aspect, framing);
  const roomX = (turned.width - frame.width) / 2;
  const roomY = (turned.height - frame.height) / 2;
  // Screen pixels to photo pixels, then to the share of the room moved.
  const moveX = roomX > 0 ? (dx * frame.width) / view.width / roomX : 0;
  const moveY = roomY > 0 ? (dy * frame.height) / view.height / roomY : 0;
  return {
    ...framing,
    x: clamp(framing.x - moveX, -1, 1),
    y: clamp(framing.y - moveY, -1, 1),
  };
}
