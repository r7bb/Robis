import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MARK_TILES } from '@robis/web/components/brand/mark.ts';
import {
  DAY,
  DOT_GAP,
  HORIZON_SOFTNESS,
  horizonAt,
  lattice,
  NIGHT,
} from '@robis/web/features/landing/dot-field-model.ts';
import { PIECES, SPARKS } from '@robis/web/features/landing/opening-pieces.ts';

const ROOT = join(import.meta.dir, '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

/*
 * The landing's opening: the name alone at night, its mark in loose tiles,
 * over a field of falling dots; on scroll the tiles gather, the name docks
 * into the header and the page turns to day (`opening.tsx`, `hero.css`,
 * `dot-field.tsx`).
 */
describe('one field of dots', () => {
  const css = read('frontend/features/landing/hero.css');

  test('the moving dots sit on the CSS grid, so the two are one surface', () => {
    const grid = css.slice(css.indexOf('[data-dots] {'));
    const rule = grid.slice(0, grid.indexOf('}'));
    expect(rule).toContain(`background-size: ${DOT_GAP}px ${DOT_GAP}px`);
    expect(rule).toContain(`background-position: ${DOT_GAP / 2}px ${DOT_GAP / 2}px`);

    const points = lattice(100, 50);
    for (const value of points) expect(Math.abs(value % DOT_GAP)).toBe(0);
  });

  test('the lattice runs one ring past every edge, so no border is left bare', () => {
    const points = lattice(100, 50);
    const xs = points.filter((_, index) => index % 2 === 0);
    const ys = points.filter((_, index) => index % 2 === 1);
    expect(Math.min(...xs)).toBeLessThan(0);
    expect(Math.max(...xs)).toBeGreaterThan(100);
    expect(Math.min(...ys)).toBeLessThan(0);
    expect(Math.max(...ys)).toBeGreaterThan(50);
  });

  test('once the field draws, the CSS dots under it step aside', () => {
    expect(css).toMatch(
      /\[data-field-live\] \[data-opening-stage\]\[data-dots\] \{\s*background-image: none;/,
    );
  });

  test("its dots are light at night and the grid's own ink by day", () => {
    expect(NIGHT.ink.every((channel) => channel > 0.8)).toBe(true);
    expect(DAY.ink.every((channel) => channel < 0.1)).toBe(true);
    expect(DAY.rest).toBe(0.13);
  });

  test('day rises from below the stage to above it, with a soft edge between', () => {
    expect(horizonAt(0).high).toBe(0);
    expect(horizonAt(1).low).toBeCloseTo(1, 10);
    expect(horizonAt(0.5).high - horizonAt(0.5).low).toBeCloseTo(HORIZON_SOFTNESS, 10);
    expect(horizonAt(-1)).toEqual(horizonAt(0));
    expect(horizonAt(2)).toEqual(horizonAt(1));
  });

  test('the ground fades to day across the foot of the same band the dots blend across', () => {
    const softness = 1 + HORIZON_SOFTNESS;
    const foot = `calc((var(--day) * ${softness} - ${HORIZON_SOFTNESS}) * 100%)`;
    // Paper at the foot, night by 60% up the band: no line at the columns' feet.
    const fade = `calc((var(--day) * ${softness} - ${+(HORIZON_SOFTNESS * 0.4).toFixed(2)}) * 100%)`;
    expect(css).toContain(`rgb(var(--surface)) ${foot}`);
    expect(css).toContain(`rgb(14 14 16) ${fade}`);
    expect(css).not.toContain(`rgb(14 14 16) ${foot}`);
  });

  test('it reads the day from the same animation the stylesheet plays', () => {
    const field = read('frontend/features/landing/dot-field.tsx');
    expect(field).toContain("animationName === 'stage-dusk'");
    expect(css).toContain('@keyframes stage-dusk');
    expect(css).toMatch(/\[data-opening-stage\] \{[^}]*stage-dusk linear both/);
  });
});

describe('the opening on scroll', () => {
  const css = read('frontend/features/landing/hero.css');
  const gated = css.slice(css.indexOf('@supports (animation-timeline: view())'));

  test('the stage, the tiles, the name and the promise all run on the one timeline', () => {
    for (const part of ['opening-stage', 'opening-intro', 'piece', 'dock-big', 'opening-hero']) {
      const rule = new RegExp(`\\[data-${part}\\][^{]*\\{[^}]*animation-timeline: --opening`);
      expect(gated).toMatch(rule);
    }
  });

  test("the header's logo takes over from the giant name on the same timeline", () => {
    expect(gated).toMatch(/\[data-landing\] \[data-dock\] \{[^}]*animation-timeline: --opening;/);
    expect(read('frontend/features/landing/site-frame.tsx')).toMatch(
      /timelineScope: '--opening[,']/,
    );
    expect(read('frontend/features/landing/public-header.tsx')).toMatch(/<Logo[^>]*\bdock\b/);
  });

  test('the promise cannot be pressed while it is still too faint to see', () => {
    const keyframes = css.slice(css.indexOf('@keyframes promise-in'));
    expect(keyframes.slice(0, keyframes.indexOf('to {'))).toContain('pointer-events: none');
  });

  test('the promise stays readable and comes up at once when tabbed to', () => {
    const keyframes = css.slice(css.indexOf('@keyframes promise-in'));
    expect(keyframes.slice(0, keyframes.indexOf('@keyframes', 10))).not.toContain('visibility');
    expect(css).toMatch(/\[data-opening-hero\]:focus-within[^{]*\{\s*animation: none;/);
  });

  test('the endless drifts rest once the opening is gone', () => {
    expect(css).toContain('[data-landing][data-opening-gone] [data-spark]');
    expect(css).toContain('[data-landing][data-opening-gone] [data-spark-shape]');
    expect(css).toContain('[data-landing][data-opening-gone] [data-piece-drift]');
    expect(read('frontend/features/landing/landing-page.tsx')).toContain("'data-opening-gone':");
  });

  test('each small tile wanders and turns through all four shapes of the mark', () => {
    for (const spark of SPARKS) {
      expect([...spark.shapes].sort()).toEqual([0, 1, 2, 3]);
      expect(spark.shapes[0]).toBe(spark.tile);
      for (const name of ['--wx', '--wy', '--mt']) expect(spark.style[name]).toBeDefined();
    }
    const gate = css.indexOf('@media (prefers-reduced-motion: no-preference) {\n  [data-spark]');
    expect(gate).toBeGreaterThan(-1);
    expect(css).toContain('@keyframes spark-wander');
    expect(css).toContain('@keyframes spark-shape');
    // Still, each shows its own shape only.
    expect(css).toMatch(/\[data-spark-shape\]:first-child \{\s*opacity: 1;/);
  });

  test('the opening is hidden once gone, so nothing left there can be read out', () => {
    const keyframes = css.slice(css.indexOf('@keyframes opening-away'));
    expect(keyframes.slice(0, keyframes.indexOf('}'))).toContain('visibility: hidden');
  });

  test('the tiles gather on arrival only where motion is wanted', () => {
    const gather = css.indexOf('animation: gather');
    const gate = css.lastIndexOf('@media (prefers-reduced-motion: no-preference)', gather);
    expect(gate).toBeGreaterThan(-1);
    expect(css.slice(gate, gather)).not.toContain('}\n}');
  });
});

describe('the loose tiles', () => {
  test('there is one per tile of the mark, each with every value the stylesheet reads', () => {
    expect(PIECES).toHaveLength(MARK_TILES.length);
    const css = read('frontend/features/landing/hero.css');
    for (const piece of PIECES) {
      for (const name of Object.keys(piece.style)) expect(css).toContain(`var(${name})`);
    }
  });

  test('they frame the name, above the mark or below and right of the line, never on words', () => {
    for (const piece of PIECES) {
      const [x, y] = piece.at;
      const above = x <= 40 && y <= 36;
      // The line and the ways in under the name reach about 40% across a laptop.
      const belowRight = x >= 44 && y >= 70;
      expect(above || belowRight).toBe(true);
      // Measured from the gutter the name stands in, not the screen's middle.
      expect(piece.style['--sx']).toContain('var(--gutter)');
    }
    expect(PIECES.filter((piece) => piece.at[1] <= 36)).toHaveLength(2);
  });

  test('they stay near the size they are in the mark, so the eye lands on the name', () => {
    for (const piece of PIECES) expect(piece.grow).toBeLessThanOrEqual(1.4);
  });
});

describe('the name at the left', () => {
  const opening = read('frontend/features/landing/opening.tsx');
  const css = read('frontend/features/landing/hero.css');

  test('stands in the gutter at the start of the line, not the middle', () => {
    expect(opening).toContain('justify-items-start');
    expect(opening).toContain('[--gutter:');
    expect(opening).not.toContain('place-items-center');
  });

  test('is a letter at a time, and each wakes under the pointer', () => {
    expect(opening).toContain('data-letter');
    expect(css).toMatch(/\[data-letter\] \{[^}]*font-weight: calc\(700 \+ var\(--lift\)/);
    // Settled again before it travels into the header.
    expect(css).toMatch(/@keyframes dock \{[^}]*--awake: 0;/);
  });

  test('a finger scrolling or reduced motion leaves it still', () => {
    expect(opening).toContain("event.pointerType === 'touch'");
    expect(opening).toContain("matchMedia('(prefers-reduced-motion: reduce)')");
  });

  test('the small tiles are few and faint, kept to the right and off the name', () => {
    expect(SPARKS.length).toBeLessThanOrEqual(6);
    expect(css).toContain('opacity: calc(0.55 *');
    for (const spark of SPARKS) {
      const [x, y] = spark.at;
      expect(x).toBeGreaterThanOrEqual(50);
      // Past the name's end, or clear above or below its line.
      expect(x >= 76 || Math.abs(y - 50) >= 17).toBe(true);
    }
  });
});

describe('the giant name', () => {
  test('is set in the same face as the logo', () => {
    expect(read('frontend/features/landing/opening.tsx')).toContain('wordmarkFont.className');
  });
});

/*
 * The first screen is never the logo alone (second UI review, finding B):
 * under the giant name, what Robis is in one line and the ways in, Try
 * filled while signing up needs an invite; they step back before the name
 * travels, and the header's own button waits while they show.
 */
describe('the ways in under the name', () => {
  const opening = read('frontend/features/landing/opening.tsx');
  const hero = read('frontend/features/landing/hero.tsx');
  const css = read('frontend/features/landing/hero.css');
  const page = read('frontend/features/landing/landing-page.tsx');

  test('the opening is handed the same ways in as the task screen', () => {
    expect(hero).toContain('<Opening nameRef={nameRef} ways={ways} />');
  });

  test('come after the name, the line first and then the buttons, the main one filled', () => {
    const name = opening.indexOf('data-dock-big');
    const ways = opening.indexOf('<OpeningWays');
    expect(name).toBeGreaterThan(-1);
    expect(ways).toBeGreaterThan(name);
    const body = opening.slice(opening.indexOf('function OpeningWays'));
    const line = body.indexOf('{OPENING_LINE}');
    const main = body.indexOf('{ways.main.label}');
    const second = body.indexOf('{ways.second.label}');
    expect(line).toBeGreaterThan(-1);
    expect(main).toBeGreaterThan(line);
    expect(second).toBeGreaterThan(main);
    expect(body.slice(0, main)).toContain('bg-[rgb(250_250_248)]');
  });

  test('the line is plain and short, with no dashes', async () => {
    const { OPENING_LINE } = await import('@robis/web/features/landing/opening-line.ts');
    expect(OPENING_LINE.split(/\s+/).length).toBeLessThanOrEqual(20);
    expect(OPENING_LINE).not.toMatch(/[\u2013\u2014]/);
    expect(OPENING_LINE.toLowerCase()).toContain('decision');
  });

  test('they step back before the name travels, and come back at once when tabbed to', () => {
    expect(css).toMatch(
      /\[data-opening-ways\] \{\s*animation: ways-out linear both;\s*animation-timeline: --opening;\s*animation-range: contain 0% contain 12%;/,
    );
    expect(css).toMatch(/\[data-opening-ways\]:focus-within \{\s*animation: none;/);
    expect(css).toMatch(/@keyframes ways-out \{[^}]*visibility: hidden;/);
  });

  test("the header's button waits while they show, so one way in is on screen at a time", () => {
    expect(page).toContain('openingWaysShown ||');
    expect(hero).toContain('data-opening-ways-span');
  });
});
