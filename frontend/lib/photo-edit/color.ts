/**
 * The photo editor's looks and sliders, as arithmetic on a canvas's pixels.
 *
 * One pipeline for the preview and the saved photo, so what is seen is what
 * is posted: the browser draws the crop, and this works out each pixel.
 * Pixels in, new pixels out; the source is never changed.
 */

export type Adjustments = {
  /** -100 to 100: darker to lighter. */
  brightness: number;
  /** -100 to 100: flatter to punchier. */
  contrast: number;
  /** -100 (grey) to 100: duller to more colourful. */
  saturation: number;
  /** -100 to 100: bluer to more golden. */
  warmth: number;
  /** 0 to 100: blacks lifted, as an old print's are. */
  fade: number;
};

export type AdjustmentId = keyof Adjustments;

/** Each slider, as it is shown, with its range. */
export const ADJUSTMENTS: readonly { id: AdjustmentId; name: string; min: number; max: number }[] =
  [
    { id: 'brightness', name: 'Brightness', min: -100, max: 100 },
    { id: 'contrast', name: 'Contrast', min: -100, max: 100 },
    { id: 'saturation', name: 'Saturation', min: -100, max: 100 },
    { id: 'warmth', name: 'Warmth', min: -100, max: 100 },
    { id: 'fade', name: 'Fade', min: 0, max: 100 },
  ];

export const NEUTRAL: Adjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  fade: 0,
};

export type Look = {
  id: string;
  name: string;
  adjust: Adjustments;
  /** Drawn as a cartoon (cartoon.ts) after the colour is set. */
  cartoon?: true;
};

const look = (id: string, name: string, adjust: Partial<Adjustments>, cartoon?: true): Look => ({
  id,
  name,
  adjust: { ...NEUTRAL, ...adjust },
  ...(cartoon ? { cartoon } : {}),
});

/** The looks on offer, the original first. Names of our own, not another app's. */
export const LOOKS: readonly Look[] = [
  look('original', 'Original', {}),
  look('bright', 'Bright', { brightness: 22, contrast: 6, saturation: 8 }),
  look('vivid', 'Vivid', { brightness: 4, contrast: 18, saturation: 40 }),
  look('warm', 'Warm', { brightness: 6, contrast: 4, saturation: 10, warmth: 35 }),
  look('golden', 'Golden', {
    brightness: 10,
    contrast: 8,
    saturation: 22,
    warmth: 55,
    fade: 5,
  }),
  look('cool', 'Cool', { brightness: 2, contrast: 6, saturation: -5, warmth: -35 }),
  look('soft', 'Soft', { brightness: 12, contrast: -18, saturation: -10, warmth: 8, fade: 25 }),
  look('film', 'Film', { brightness: 2, contrast: -8, saturation: -18, warmth: 15, fade: 35 }),
  look('mono', 'Mono', { contrast: 12, saturation: -100 }),
  look('noir', 'Noir', { brightness: -8, contrast: 45, saturation: -100 }),
  look('cartoon', 'Cartoon', { brightness: 6, contrast: 10, saturation: 30 }, true),
];

/** The look with this id, or the original for one that does not exist. */
export function lookById(id: string): Look {
  return LOOKS.find((candidate) => candidate.id === id) ?? LOOKS[0]!;
}

/** A look's own settings with the sliders added, each held to its range. */
export function combined(chosen: Look, sliders: Adjustments): Adjustments {
  const out = { ...NEUTRAL };
  for (const { id, min, max } of ADJUSTMENTS) {
    out[id] = Math.min(max, Math.max(min, chosen.adjust[id] + sliders[id]));
  }
  return out;
}

/** How far each slider moves a channel at its end, in levels of 255. */
const WARMTH_LEVELS = 40;
const FADE_LIFT = 60;
const BRIGHTNESS_GAIN = 0.6;

/**
 * The pixels with the adjustments applied: brightness as a gain, contrast
 * about mid-grey, saturation about each pixel's own lightness, warmth as
 * red up and blue down, and fade lifting the shadows. A copy; `source` is
 * left as it was.
 */
export function adjust(
  source: Uint8ClampedArray,
  settings: Adjustments,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(source);
  const gain = 1 + (settings.brightness / 100) * BRIGHTNESS_GAIN;
  const contrast = 1 + settings.contrast / 100;
  const saturation = 1 + settings.saturation / 100;
  const warmth = (settings.warmth / 100) * WARMTH_LEVELS;
  const lift = (settings.fade / 100) * FADE_LIFT;
  for (let i = 0; i < out.length; i += 4) {
    let r = (out[i]! * gain - 128) * contrast + 128;
    let g = (out[i + 1]! * gain - 128) * contrast + 128;
    let b = (out[i + 2]! * gain - 128) * contrast + 128;
    const lightness = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = lightness + (r - lightness) * saturation + warmth;
    g = lightness + (g - lightness) * saturation;
    b = lightness + (b - lightness) * saturation - warmth;
    // Shadows lifted most, highlights hardly at all.
    out[i] = r + lift * (1 - Math.max(0, r) / 255);
    out[i + 1] = g + lift * (1 - Math.max(0, g) / 255);
    out[i + 2] = b + lift * (1 - Math.max(0, b) / 255);
  }
  return out;
}
