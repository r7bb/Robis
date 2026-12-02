/**
 * A photo drawn as a cartoon, on the device: smoothed, its colours set in a
 * few flat bands, and its edges inked. No model and nothing sent anywhere;
 * plain image arithmetic, so it is quick and works offline.
 *
 * Pixels in, new pixels out, as a canvas holds them (RGBA, row by row).
 */

/** Bands per channel: few enough to read as flat colour, enough to keep a face. */
const LEVELS = 6;
/** How steep a change in lightness has to be before it is drawn as a line. */
const EDGE_THRESHOLD = 40;
/** The ink, a warm near-black rather than pure black. */
const INK = [24, 22, 28] as const;
/** One step of smoothing per this many pixels of the shorter side. */
const SMOOTH_PER_PX = 400;

/** One pass of a box blur along rows (or columns), with running sums. */
function boxPass(
  source: Float32Array,
  width: number,
  height: number,
  radius: number,
  alongRows: boolean,
): Float32Array<ArrayBuffer> {
  const out = new Float32Array(source.length);
  const lines = alongRows ? height : width;
  const length = alongRows ? width : height;
  const at = (line: number, i: number) => (alongRows ? line * width + i : i * width + line) * 3;
  const span = radius * 2 + 1;
  for (let line = 0; line < lines; line++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let i = -radius; i <= radius; i++) {
        sum += source[at(line, Math.min(length - 1, Math.max(0, i))) + c]!;
      }
      for (let i = 0; i < length; i++) {
        out[at(line, i) + c] = sum / span;
        const leaving = source[at(line, Math.max(0, i - radius)) + c]!;
        const entering = source[at(line, Math.min(length - 1, i + radius + 1)) + c]!;
        sum += entering - leaving;
      }
    }
  }
  return out;
}

/** The image's colour, smoothed twice over, as floats without alpha. */
function smoothed(
  source: Uint8ClampedArray,
  width: number,
  height: number,
): Float32Array<ArrayBuffer> {
  let rgb = new Float32Array(width * height * 3);
  for (let p = 0; p < width * height; p++) {
    rgb[p * 3] = source[p * 4]!;
    rgb[p * 3 + 1] = source[p * 4 + 1]!;
    rgb[p * 3 + 2] = source[p * 4 + 2]!;
  }
  const radius = Math.max(1, Math.round(Math.min(width, height) / SMOOTH_PER_PX));
  for (let pass = 0; pass < 2; pass++) {
    rgb = boxPass(boxPass(rgb, width, height, radius, true), width, height, radius, false);
  }
  return rgb;
}

/** How steep the lightness is at each pixel (a Sobel operator), 0 for flat. */
function steepness(rgb: Float32Array, width: number, height: number): Float32Array {
  const light = new Float32Array(width * height);
  for (let p = 0; p < light.length; p++) {
    light[p] = 0.2126 * rgb[p * 3]! + 0.7152 * rgb[p * 3 + 1]! + 0.0722 * rgb[p * 3 + 2]!;
  }
  const value = (x: number, y: number) =>
    light[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))]!;
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const gx =
        value(x + 1, y - 1) +
        2 * value(x + 1, y) +
        value(x + 1, y + 1) -
        value(x - 1, y - 1) -
        2 * value(x - 1, y) -
        value(x - 1, y + 1);
      const gy =
        value(x - 1, y + 1) +
        2 * value(x, y + 1) +
        value(x + 1, y + 1) -
        value(x - 1, y - 1) -
        2 * value(x, y - 1) -
        value(x + 1, y - 1);
      out[y * width + x] = Math.hypot(gx, gy) / 4;
    }
  }
  return out;
}

export function cartoonize(
  source: Uint8ClampedArray,
  width: number,
  height: number,
): Uint8ClampedArray<ArrayBuffer> {
  const rgb = smoothed(source, width, height);
  const edges = steepness(rgb, width, height);
  const step = 255 / (LEVELS - 1);
  const out = new Uint8ClampedArray(source.length);
  for (let p = 0; p < width * height; p++) {
    // How much ink: none below the threshold, full at twice it.
    const ink = Math.min(1, Math.max(0, (edges[p]! - EDGE_THRESHOLD) / EDGE_THRESHOLD));
    for (let c = 0; c < 3; c++) {
      const band = Math.round(rgb[p * 3 + c]! / step) * step;
      out[p * 4 + c] = band + (INK[c]! - band) * ink;
    }
    out[p * 4 + 3] = source[p * 4 + 3]!;
  }
  return out;
}
