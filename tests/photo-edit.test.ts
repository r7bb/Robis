import { describe, expect, test } from 'bun:test';
import { cartoonize } from '@robis/web/lib/photo-edit/cartoon.ts';
import {
  ADJUSTMENTS,
  adjust,
  combined,
  LOOKS,
  lookById,
  NEUTRAL,
} from '@robis/web/lib/photo-edit/color.ts';
import { FRAMING_START, panBy, sourceRect, zoomTo } from '@robis/web/lib/photo-edit/crop.ts';

/**
 * The photo editor's arithmetic, on plain pixels: the looks and sliders,
 * the cartoon drawing, and which part of a photo a crop takes. The browser
 * only draws what these say.
 */

/** A one-pixel image of the given colour, as a canvas holds it. */
const pixel = (r: number, g: number, b: number) => new Uint8ClampedArray([r, g, b, 255]);
const rgb = (data: Uint8ClampedArray) => [data[0], data[1], data[2]];

describe('looks and sliders', () => {
  test('neutral leaves a photo exactly as it was, and never edits in place', () => {
    const source = pixel(120, 80, 200);
    const out = adjust(source, NEUTRAL);
    expect(rgb(out)).toEqual([120, 80, 200]);
    expect(out).not.toBe(source);
  });

  test('each slider moves the colour the way its name says', () => {
    const grey = pixel(100, 100, 100);
    expect(adjust(grey, { ...NEUTRAL, brightness: 50 })[0]).toBeGreaterThan(100);
    expect(adjust(grey, { ...NEUTRAL, brightness: -50 })[0]).toBeLessThan(100);
    // Contrast pushes away from mid-grey; a dark grey gets darker.
    expect(adjust(grey, { ...NEUTRAL, contrast: 50 })[0]).toBeLessThan(100);
    const warm = adjust(grey, { ...NEUTRAL, warmth: 60 });
    expect(warm[0]).toBeGreaterThan(warm[2]!);
    const cool = adjust(grey, { ...NEUTRAL, warmth: -60 });
    expect(cool[2]).toBeGreaterThan(cool[0]!);
    const flat = adjust(pixel(200, 50, 50), { ...NEUTRAL, saturation: -100 });
    expect(flat[0]).toBe(flat[1]);
    expect(flat[1]).toBe(flat[2]);
    // Fade lifts the blacks.
    expect(adjust(pixel(0, 0, 0), { ...NEUTRAL, fade: 100 })[0]).toBeGreaterThan(10);
    // The alpha is left alone.
    expect(adjust(pixel(10, 10, 10), { ...NEUTRAL, brightness: 100 })[3]).toBe(255);
  });

  test('a look and the sliders add up, held to each slider’s range', () => {
    const mono = lookById('mono');
    expect(combined(mono, { ...NEUTRAL, saturation: -50 }).saturation).toBe(-100);
    expect(combined(lookById('warm'), { ...NEUTRAL, warmth: 90 }).warmth).toBe(100);
    for (const { id, min, max } of ADJUSTMENTS) {
      expect(combined(lookById('original'), { ...NEUTRAL, [id]: 1000 })[id]).toBe(max);
      expect(combined(lookById('original'), { ...NEUTRAL, [id]: -1000 })[id]).toBe(min);
    }
  });

  test('every look has its own name, and an unknown one is the original', () => {
    const names = LOOKS.map((look) => look.name);
    expect(new Set(names).size).toBe(names.length);
    expect(LOOKS[0]!.id).toBe('original');
    expect(lookById('nonsense').id).toBe('original');
    expect(LOOKS.some((look) => look.cartoon)).toBe(true);
  });
});

describe('the cartoon look', () => {
  /** A width-by-height image, its left half one colour and its right half another. */
  function halves(width: number, height: number, left: number, right: number) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const at = (y * width + x) * 4;
        const v = x < width / 2 ? left : right;
        data.set([v, v, v, 255], at);
      }
    }
    return data;
  }

  test('flat colour stays flat, in a few bands, with no lines drawn', () => {
    const out = cartoonize(halves(24, 24, 133, 133), 24, 24);
    const values = new Set<number>();
    for (let i = 0; i < out.length; i += 4) values.add(out[i]!);
    expect(values.size).toBe(1);
    // Posterised: the value sits on one of the bands, not where it began.
    expect([...values][0]).not.toBe(133);
  });

  test('a sharp edge is inked, and the sides keep their colours', () => {
    const width = 32;
    const out = cartoonize(halves(width, 16, 30, 230), width, 16);
    const row = 8;
    const at = (x: number) => out[(row * width + x) * 4]!;
    // Far from the edge: dark stays dark, light stays light.
    expect(at(2)).toBeLessThan(90);
    expect(at(width - 3)).toBeGreaterThan(180);
    // At the edge, a line darker than the light side.
    const edge = Math.min(at(width / 2 - 1), at(width / 2));
    expect(edge).toBeLessThan(at(width - 3) - 100);
    expect(out[3]).toBe(255);
  });

  test('a large photo is drawn in good time', () => {
    const size = 720;
    const started = performance.now();
    cartoonize(halves(size, size, 40, 200), size, size);
    expect(performance.now() - started).toBeLessThan(1500);
  });
});

describe('cropping', () => {
  test('at the start: the largest centred frame of the shape the photo holds', () => {
    // A landscape photo cropped square: its full height, its middle.
    expect(sourceRect(4000, 3000, 1, FRAMING_START)).toEqual({
      x: 500,
      y: 0,
      width: 3000,
      height: 3000,
    });
    // A portrait story frame from a landscape photo.
    const story = sourceRect(1920, 1080, 9 / 16, FRAMING_START);
    expect(story.height).toBe(1080);
    expect(story.width).toBeCloseTo(607.5, 1);
    expect(story.x).toBeCloseTo((1920 - 607.5) / 2, 1);
  });

  test('zoomed, the frame shrinks about its centre; panned, it moves within the photo', () => {
    const zoomed = sourceRect(4000, 3000, 1, zoomTo(FRAMING_START, 2));
    expect(zoomed).toEqual({ x: 1250, y: 750, width: 1500, height: 1500 });
    const left = sourceRect(4000, 3000, 1, { ...FRAMING_START, x: -1 });
    expect(left.x).toBe(0);
    const right = sourceRect(4000, 3000, 1, { ...FRAMING_START, x: 1 });
    expect(right.x).toBe(1000);
    // Zoom is held to 1 (the whole frame) through 4.
    expect(zoomTo(FRAMING_START, 0.2).zoom).toBe(1);
    expect(zoomTo(FRAMING_START, 9).zoom).toBe(4);
  });

  test('dragging the picture right shows more of its left, and never past an edge', () => {
    const view = { width: 300, height: 300 };
    const moved = panBy(FRAMING_START, 60, 0, view, { width: 4000, height: 3000 }, 1);
    expect(moved.x).toBeLessThan(0);
    expect(moved.y).toBe(0);
    const far = panBy(FRAMING_START, 10_000, -10_000, view, { width: 4000, height: 3000 }, 1);
    expect(far.x).toBe(-1);
    // A photo already the frame's shape has no room to move sideways.
    expect(panBy(FRAMING_START, 60, 0, view, { width: 3000, height: 3000 }, 1).x).toBe(0);
    expect(FRAMING_START).toEqual({ zoom: 1, x: 0, y: 0, turns: 0 });
  });

  test('a quarter turn crops from the photo turned on its side', () => {
    const turned = sourceRect(4000, 3000, 1, { ...FRAMING_START, turns: 1 });
    // Turned, the photo is 3000 wide and 4000 tall: the square is its width.
    expect(turned).toEqual({ x: 0, y: 500, width: 3000, height: 3000 });
  });
});
