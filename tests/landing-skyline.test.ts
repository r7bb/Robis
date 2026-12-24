import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MARK_TILES } from '@robis/web/components/brand/mark.ts';
import { HORIZON_SOFTNESS } from '@robis/web/features/landing/dot-field-model.ts';
import { liftAt, SKYLINE } from '@robis/web/features/landing/skyline-model.ts';

/**
 * Between the night of the name and the day of the promise, day comes up
 * as a row of columns, each a paper bar capped with a tile of the mark,
 * rising and falling at its own pace as the page scrolls.
 */

const css = readFileSync(join(import.meta.dir, '../frontend/features/landing/hero.css'), 'utf8');

describe('the skyline day rises as', () => {
  test('is a row of sixteen columns, each capped with one of the four tiles', () => {
    expect(SKYLINE).toHaveLength(16);
    for (const column of SKYLINE) {
      expect(MARK_TILES[column.tile]).toBeDefined();
    }
  });

  test('wears each colour of the mark once and leaves the rest paper', () => {
    const coloured = SKYLINE.filter((column) => column.coloured);
    expect(coloured).toHaveLength(MARK_TILES.length);
    expect(new Set(coloured.map((column) => column.tile)).size).toBe(MARK_TILES.length);
  });

  test('never sets two coloured tiles side by side', () => {
    SKYLINE.forEach((column, index) => {
      if (index > 0 && column.coloured) expect(SKYLINE[index - 1]?.coloured).toBe(false);
    });
  });

  test('moves each column at its own pace and from its own start', () => {
    expect(new Set(SKYLINE.map((column) => column.phase)).size).toBe(SKYLINE.length);
    for (const column of SKYLINE) {
      expect(column.pace).toBeGreaterThan(0);
    }
  });

  test('keeps every column inside the band, from none of it to all of it', () => {
    for (const column of SKYLINE) {
      for (let step = 0; step <= 20; step += 1) {
        const lift = liftAt(column, step / 20);
        expect(lift).toBeGreaterThanOrEqual(0);
        expect(lift).toBeLessThanOrEqual(1);
      }
    }
  });

  test('is drawn by the stylesheet with the same rule the model gives', () => {
    expect(css).toContain(
      'calc(0.5 + 0.5 * sin(var(--day) * var(--pace) * 6.2832 + var(--phase)))',
    );
  });

  test('rides the same band as the dots and the ground', () => {
    expect(css).toContain(`--soft: ${HORIZON_SOFTNESS};`);
  });
});

/** The stylesheet before the screens where the scroll plays the change. */
const choreographyAt = css.indexOf('(min-width: 64rem) and (min-height: 40rem)');
const resting = css.slice(0, choreographyAt);

describe('where the scroll does not play the change', () => {
  test('the columns still stand at the edge of night and paper', () => {
    expect(choreographyAt).toBeGreaterThan(0);
    expect(resting).not.toMatch(/\[data-skyline\] \{\s*display: none;/);
    expect(resting).toMatch(/\[data-skyline\] \{[^}]*display: grid;/);
  });

  test('the night fades into the paper across their band, with no line at their feet', () => {
    expect(resting).toMatch(
      /\[data-opening-intro\] \{[^}]*rgb\(14 14 16\) calc\(100% - var\(--band\) \* 0\.6\),\s*rgb\(var\(--surface\)\)/,
    );
    expect(resting).toMatch(/\[data-skyline\] \{[^}]*height: var\(--band\);/);
  });

  test('they sway as the edge scrolls past, unless motion is reduced', () => {
    expect(resting).toMatch(
      /@keyframes skyline-sway \{\s*from \{\s*--day: 0;\s*\}\s*to \{\s*--day: 1;/,
    );
    const sway = css.indexOf('animation: skyline-sway');
    expect(sway).toBeGreaterThan(0);
    expect(css.slice(sway, sway + 200)).toContain('animation-timeline: view()');
    const gate = css.lastIndexOf('@media', sway);
    expect(css.slice(gate, sway)).toContain('prefers-reduced-motion: no-preference');
  });

  test('only where the stage is not pinned, which takes its day from the scroll itself', () => {
    const sway = css.indexOf('animation: skyline-sway');
    const gate = css.lastIndexOf('@media', sway);
    expect(css.slice(gate, sway)).toContain('((width < 64rem) or (height < 40rem))');
  });
});
