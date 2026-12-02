/**
 * Words and stickers laid over a story photo: what they say, where they sit
 * (as shares of the frame, so they land in the same place at any size), how
 * big and in what colour. Plain data, changed by returning new lists, and
 * drawn by `drawOverlays` onto the preview and the saved photo alike.
 */

export type Overlay = {
  id: string;
  kind: 'text' | 'sticker';
  text: string;
  /** The middle of it, 0 to 1 across and down the frame. */
  x: number;
  y: number;
  /** Its height as a share of the frame's height. */
  size: number;
  /** A colour from `OVERLAY_COLOURS`; stickers ignore it. */
  colour: string;
  /** Words on a filled box rather than bare. */
  boxed: boolean;
};

export const OVERLAY_COLOURS = ['#ffffff', '#111114', '#ffd84a', '#ff5c7a', '#5cc8ff', '#7cf29a'];
export const STICKERS = ['🔥', '❤️', '😂', '🎉', '👏', '✨', '🚀', '✅', '☕', '🙌', '😍', '💯'];

/** How long one piece of words may be: a story is glanced at, not read. */
export const OVERLAY_TEXT_MAX = 80;
const SIZE_MIN = 0.03;
const SIZE_MAX = 0.3;
const TEXT_SIZE = 0.06;
const STICKER_SIZE = 0.12;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

let made = 0;
const nextId = () => `o${Date.now().toString(36)}${(made++).toString(36)}`;

/** New words in the middle of the frame, trimmed to the longest allowed. */
export function textOverlay(text: string, colour = OVERLAY_COLOURS[0]!): Overlay {
  return {
    id: nextId(),
    kind: 'text',
    text: text.trim().slice(0, OVERLAY_TEXT_MAX),
    x: 0.5,
    y: 0.5,
    size: TEXT_SIZE,
    colour,
    boxed: false,
  };
}

/** A sticker a little above the middle, where a thumb would put it. */
export function stickerOverlay(mark: string): Overlay {
  return {
    id: nextId(),
    kind: 'sticker',
    text: mark,
    x: 0.5,
    y: 0.38,
    size: STICKER_SIZE,
    colour: OVERLAY_COLOURS[0]!,
    boxed: false,
  };
}

/** The list with one overlay changed (moved, resized, recoloured), the rest as they were. */
export function changed(
  overlays: readonly Overlay[],
  id: string,
  change: Partial<Pick<Overlay, 'x' | 'y' | 'size' | 'colour' | 'boxed'>>,
): Overlay[] {
  return overlays.map((overlay) => {
    if (overlay.id !== id) return overlay;
    const next = { ...overlay, ...change };
    return {
      ...next,
      x: clamp(next.x, 0, 1),
      y: clamp(next.y, 0, 1),
      size: clamp(next.size, SIZE_MIN, SIZE_MAX),
    };
  });
}

/** The list without one overlay. */
export function removed(overlays: readonly Overlay[], id: string): Overlay[] {
  return overlays.filter((overlay) => overlay.id !== id);
}

export type Box = { id: string; left: number; top: number; right: number; bottom: number };

/** The topmost overlay under a point (in the frame's pixels), from the boxes last drawn. */
export function hit(boxes: readonly Box[], x: number, y: number): string | null {
  for (let i = boxes.length - 1; i >= 0; i--) {
    const box = boxes[i]!;
    if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return box.id;
  }
  return null;
}

/** Readable text on a colour: dark on the light ones, light on the dark. */
function inkOn(colour: string): string {
  const value = Number.parseInt(colour.slice(1), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150 ? '#111114' : '#ffffff';
}

/**
 * Draws the overlays onto a frame `width` by `height`, in order, and says
 * where each landed (for picking one up by its box). Words get a soft
 * shadow so they read on any photo, or a box behind them when boxed.
 */
export function drawOverlays(
  context: CanvasRenderingContext2D,
  overlays: readonly Overlay[],
  width: number,
  height: number,
): Box[] {
  const boxes: Box[] = [];
  for (const overlay of overlays) {
    const px = Math.max(8, overlay.size * height);
    const x = overlay.x * width;
    const y = overlay.y * height;
    context.save();
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font =
      overlay.kind === 'sticker'
        ? `${px}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`
        : `700 ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    const textWidth = context.measureText(overlay.text).width;
    const padX = overlay.boxed ? px * 0.35 : px * 0.1;
    const padY = overlay.boxed ? px * 0.25 : px * 0.1;
    const box = {
      id: overlay.id,
      left: x - textWidth / 2 - padX,
      top: y - px / 2 - padY,
      right: x + textWidth / 2 + padX,
      bottom: y + px / 2 + padY,
    };
    if (overlay.kind === 'text' && overlay.boxed) {
      context.fillStyle = overlay.colour;
      context.beginPath();
      context.roundRect(box.left, box.top, box.right - box.left, box.bottom - box.top, px * 0.25);
      context.fill();
      context.fillStyle = inkOn(overlay.colour);
    } else if (overlay.kind === 'text') {
      context.shadowColor = 'rgba(0,0,0,0.45)';
      context.shadowBlur = px * 0.18;
      context.shadowOffsetY = px * 0.04;
      context.fillStyle = overlay.colour;
    }
    context.fillText(overlay.text, x, y);
    context.restore();
    boxes.push(box);
  }
  return boxes;
}
