import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  lightsUp,
  SPOT_QUERY,
  spotVars,
  spotWithin,
} from '@robis/web/features/landing/spotlight-model.ts';

/**
 * The soft light that follows a mouse across the landing tiles
 * (`spotlight.tsx`). The arithmetic and who gets the light are checked
 * here, with the style's gates read as text; how it looks is checked in a
 * browser.
 */

const LANDING = join(import.meta.dir, '../frontend/features/landing');
const style = readFileSync(join(LANDING, 'spotlight.css'), 'utf8');
const hook = readFileSync(join(LANDING, 'spotlight.tsx'), 'utf8');

describe('where the light sits on a tile', () => {
  test('is the pointer measured from the top left corner of the tile', () => {
    // Arrange
    const pointer = { x: 420, y: 310 };
    const tile = { left: 400, top: 200 };

    // Act
    const spot = spotWithin(pointer, tile);

    // Assert
    expect(spot).toEqual({ x: 20, y: 110 });
  });

  test('can lie outside the tile, so a tile beside the pointer catches the edge of the light', () => {
    expect(spotWithin({ x: 10, y: 50 }, { left: 100, top: 80 })).toEqual({ x: -90, y: -30 });
  });

  test('is rounded to whole pixels, so a still pointer writes nothing new', () => {
    expect(spotWithin({ x: 100.4, y: 99.6 }, { left: 0.2, top: 0.1 })).toEqual({ x: 100, y: 100 });
  });

  test('leaves the pointer and the tile it was given alone', () => {
    const pointer = Object.freeze({ x: 5, y: 6 });
    const tile = Object.freeze({ left: 1, top: 2 });
    expect(() => spotWithin(pointer, tile)).not.toThrow();
    expect(pointer).toEqual({ x: 5, y: 6 });
    expect(tile).toEqual({ left: 1, top: 2 });
  });

  test('is written as the two custom properties the style reads, in pixels', () => {
    expect(spotVars({ x: 20, y: -30 })).toEqual({ '--spot-x': '20px', '--spot-y': '-30px' });
  });
});

describe('who gets the light', () => {
  test('a mouse and a pen do, a finger does not', () => {
    expect(lightsUp('mouse')).toBe(true);
    expect(lightsUp('pen')).toBe(true);
    expect(lightsUp('touch')).toBe(false);
    expect(lightsUp('')).toBe(false);
  });

  test('only a screen that hovers with a fine pointer draws it', () => {
    expect(SPOT_QUERY).toBe('(hover: hover) and (pointer: fine)');
    expect(style).toContain(`@media ${SPOT_QUERY}`);
    expect(hook).toContain('matchMedia(SPOT_QUERY)');
  });
});

describe('how the light is drawn', () => {
  test('the layer is hidden unless the screen hovers, and never catches a click', () => {
    const hover = style.indexOf(`@media ${SPOT_QUERY}`);
    const before = style.slice(0, hover);
    expect(before).toMatch(/\[data-spot-layer\] \{\s*display: none;/);
    expect(style).toContain('pointer-events: none');
  });

  test('it fades in and out only where motion is wanted', () => {
    const wanted = style.indexOf('@media (prefers-reduced-motion: no-preference)');
    expect(wanted).toBeGreaterThan(-1);
    expect(style.slice(0, wanted)).not.toMatch(/\b(transition|animation)\s*:/);
    expect(style).not.toMatch(/animation\s*:/);
  });

  test('it gives way to reduced transparency and forced colours', () => {
    expect(style).toContain('@media (prefers-reduced-transparency: reduce)');
    expect(style).toContain('@media (forced-colors: active)');
  });

  test('one pointer listener on the container, frames only while the pointer moves, no React state', () => {
    expect(hook.match(/addEventListener\('pointermove'/g)).toHaveLength(1);
    expect(hook).not.toContain("addEventListener('scroll'");
    expect(hook).not.toContain('window.addEventListener');
    expect(hook).not.toContain('useState');
    expect(hook).toContain('requestAnimationFrame');
    expect(hook).toContain('cancelAnimationFrame');
  });
});
