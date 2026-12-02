import { cartoonize } from './cartoon.ts';
import { type Adjustments, adjust, combined, lookById, NEUTRAL } from './color.ts';
import { FRAMING_START, type Framing, sourceRect, turnedSize } from './crop.ts';
import { drawOverlays, type Overlay } from './overlays.ts';

/**
 * The photo editor's drawing: the crop drawn by the browser, the colour and
 * the cartoon worked out per pixel (color.ts, cartoon.ts). The preview and
 * the saved photo go through the same steps, at their own sizes.
 */

export type Edit = { lookId: string; sliders: Adjustments; framing: Framing };

export const EDIT_START: Edit = { lookId: 'original', sliders: NEUTRAL, framing: FRAMING_START };

/** The longest side a photo is edited at: larger is slower and posts no better. */
const WORKING_SIDE = 2048;
const QUALITY = 0.9;

/**
 * The photo, the right way up, at most `WORKING_SIDE` on its longest side.
 * `from-image` applies a camera's orientation flag.
 */
export async function decodePhoto(source: Blob): Promise<ImageBitmap> {
  const full = await createImageBitmap(source, { imageOrientation: 'from-image' });
  const scale = Math.min(1, WORKING_SIDE / Math.max(full.width, full.height));
  if (scale === 1) return full;
  try {
    return await createImageBitmap(full, {
      resizeWidth: Math.round(full.width * scale),
      resizeHeight: Math.round(full.height * scale),
      resizeQuality: 'high',
    });
  } finally {
    full.close();
  }
}

/** The photo turned by `turns` quarter turns clockwise, drawn once per turn and kept. */
const turnedCache = new WeakMap<ImageBitmap, Map<number, HTMLCanvasElement>>();

function turned(photo: ImageBitmap, turns: number): CanvasImageSource {
  if (turns % 4 === 0) return photo;
  const kept = turnedCache.get(photo) ?? new Map<number, HTMLCanvasElement>();
  turnedCache.set(photo, kept);
  const cached = kept.get(turns);
  if (cached) return cached;
  const size = turnedSize(photo.width, photo.height, turns);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) return photo;
  context.translate(size.width / 2, size.height / 2);
  context.rotate((turns * Math.PI) / 2);
  context.drawImage(photo, -photo.width / 2, -photo.height / 2);
  kept.set(turns, canvas);
  return canvas;
}

/** Draws the edited photo into `canvas`, filling it, at the canvas's own size. */
export function drawEdit(
  canvas: HTMLCanvasElement,
  photo: ImageBitmap,
  edit: Edit,
  aspect: number,
): void {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context || canvas.width === 0 || canvas.height === 0) return;
  const rect = sourceRect(photo.width, photo.height, aspect, edit.framing);
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    turned(photo, edit.framing.turns),
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  const look = lookById(edit.lookId);
  const { width, height } = canvas;
  const pixels = adjust(
    context.getImageData(0, 0, width, height).data,
    combined(look, edit.sliders),
  );
  const drawn = look.cartoon ? cartoonize(pixels, width, height) : pixels;
  context.putImageData(new ImageData(drawn, width, height), 0, 0);
}

/**
 * The edited photo as a JPEG at most `size`, never larger than the part of
 * the photo it is cut from (enlarging only blurs it).
 */
export async function exportEdit(
  photo: ImageBitmap,
  edit: Edit,
  aspect: number,
  size: { width: number; height: number },
  /** Words and stickers to draw on top, where they were placed. */
  overlays: readonly Overlay[] = [],
): Promise<Blob> {
  const rect = sourceRect(photo.width, photo.height, aspect, edit.framing);
  const scale = Math.min(1, rect.width / size.width, rect.height / size.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(size.width * scale));
  canvas.height = Math.max(1, Math.round(size.height * scale));
  drawEdit(canvas, photo, edit, aspect);
  const context = canvas.getContext('2d');
  if (context && overlays.length > 0) drawOverlays(context, overlays, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The photo could not be saved'))),
      'image/jpeg',
      QUALITY,
    );
  });
}
