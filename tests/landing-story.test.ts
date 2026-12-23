import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  changeSome,
  MARK_INDEX,
  MOSAIC_COLUMNS,
  MOSAIC_ROWS,
  mosaicOf,
  SHAPES,
  seeded,
  TILES_PER_STEP,
  type Tile,
  tileFrom,
} from '@robis/web/features/landing/mosaic-model.ts';
import { SCREENS, screenAt } from '@robis/web/features/landing/screens.ts';
import { FEATURES, QUESTIONS } from '@robis/web/features/landing/story-copy.ts';
import { TINTS } from '@robis/web/lib/tints.ts';

/**
 * The landing page's story: the mosaic under the hero, the questions in the
 * dark chapter, the real screens and the feature cards. The parts that are
 * data or arithmetic are checked here; how they look is checked in a browser.
 */

const LANDING = join(import.meta.dir, '../frontend/features/landing');
const css = (name: string) => readFileSync(join(LANDING, name), 'utf8');

/** The screenshots are 16:10 and each feature's window onto one is 4:3. */
const IMAGE_ASPECT = 16 / 10;
const WINDOW_ASPECT = 4 / 3;

describe('the hero mosaic', () => {
  test('the same seed draws the same mosaic, so server and client agree', () => {
    // Arrange
    const seed = 20261223;

    // Act
    const first = mosaicOf(seed);
    const second = mosaicOf(seed);

    // Assert
    expect(first).toEqual(second);
    expect(first).toHaveLength(MOSAIC_COLUMNS * MOSAIC_ROWS);
  });

  test('every tile is a known shape, a family colour and a quarter turn', () => {
    for (const tile of mosaicOf(7)) {
      expect(SHAPES).toContain(tile.shape);
      expect(TINTS).toContain(tile.tint);
      expect([0, 1, 2, 3]).toContain(tile.turn);
    }
  });

  test('about one tile in seven is left blank, so the strip breathes', () => {
    const random = seeded(42);
    const draws = Array.from({ length: 2000 }, () => tileFrom(random));
    const blanks = draws.filter((tile) => tile.shape === 'blank').length / draws.length;

    expect(blanks).toBeGreaterThan(0.09);
    expect(blanks).toBeLessThan(0.2);
  });

  test('a step changes a few visible tiles and leaves the input alone', () => {
    // Arrange
    const before = mosaicOf(3);
    const snapshot: Tile[] = structuredClone(before);

    // Act
    const after = changeSome(before, seeded(9));

    // Assert
    expect(before).toEqual(snapshot);
    const changed = after.flatMap((tile, index) => (tile === before[index] ? [] : [index]));
    expect(changed).toHaveLength(TILES_PER_STEP);
    for (const index of changed) {
      const was = before[index] as Tile;
      const now = after[index] as Tile;
      const differs = now.shape !== was.shape || (now.shape !== 'blank' && now.tint !== was.tint);
      expect(differs).toBe(true);
    }
  });

  test('the mark keeps its tile through any number of steps', () => {
    let tiles = mosaicOf(11);
    const random = seeded(5);
    const mark = tiles[MARK_INDEX];

    for (let step = 0; step < 200; step++) tiles = changeSome(tiles, random);

    expect(tiles[MARK_INDEX]).toBe(mark);
  });
});

describe('the words on the landing', () => {
  const strings = [
    ...QUESTIONS,
    ...FEATURES.flatMap((feature) => [feature.title, feature.body, ...feature.points]),
    ...SCREENS.flatMap((screen) => [screen.tab, screen.alt]),
  ];

  test('no dashes stand in for punctuation', () => {
    expect(strings.filter((text) => /[–—]/.test(text))).toEqual([]);
  });

  test('every question is one short question', () => {
    for (const question of QUESTIONS) {
      expect(question.endsWith('?')).toBe(true);
      expect(question.split(' ').length).toBeLessThanOrEqual(7);
    }
  });

  test('every feature has four points and a colour of its own', () => {
    for (const feature of FEATURES) expect(feature.points).toHaveLength(4);
    expect(new Set(FEATURES.map((feature) => feature.tint)).size).toBe(FEATURES.length);
  });
});

describe('the real screens', () => {
  test('each feature points at a screen that exists', () => {
    for (const feature of FEATURES) {
      expect(feature.screen).toBeLessThan(SCREENS.length);
      expect(screenAt(feature.screen)).toEqual(
        SCREENS[feature.screen] ?? SCREENS[0] ?? screenAt(0),
      );
    }
  });

  test("each feature's window stays inside its screenshot", () => {
    // The window shows 1/zoom of the image's width, and a share of its
    // height that is larger by the ratio of the two aspects.
    const heightShare = IMAGE_ASPECT / WINDOW_ASPECT;
    for (const feature of FEATURES) {
      expect(feature.zoom).toBeGreaterThan(1);
      expect(feature.x + 1 / feature.zoom).toBeLessThanOrEqual(1);
      expect(feature.y + heightShare / feature.zoom).toBeLessThanOrEqual(1);
    }
  });

  test('an index past the end falls back to the home screen', () => {
    expect(screenAt(99).src).toBe('/screens/home.webp');
  });
});

describe('scroll-told motion is opt-in', () => {
  /*
   * The resting styles are the whole page. Pinning and scroll-linked motion
   * only apply where the browser has scroll timelines, motion is wanted and
   * the screen is big enough to pin a stage; everywhere else the sections
   * read top to bottom with everything showing.
   */
  for (const name of ['pulled.css', 'features.css']) {
    test(`${name} pins only with room, motion and scroll timelines`, () => {
      const source = css(name);
      const gate = source.indexOf(
        '@media (prefers-reduced-motion: no-preference) and (min-width: 64rem) and (min-height: 40rem)',
      );
      expect(gate).toBeGreaterThan(-1);
      expect(source.indexOf('@supports (animation-timeline: view())')).toBeGreaterThan(gate);
      expect(source.search(/\n\s*animation-timeline\s*:/)).toBeGreaterThan(gate);
      expect(source.slice(0, gate)).not.toMatch(/position:\s*sticky/);
    });
  }

  test('a timeline is always set after the animation shorthand, which would reset it', () => {
    for (const name of ['pulled.css', 'features.css', 'answers.css']) {
      const blocks = css(name).split('}');
      for (const block of blocks) {
        const shorthand = block.search(/\n\s*animation\s*:/);
        const timeline = block.search(/\n\s*animation-timeline\s*:/);
        if (shorthand > -1 && timeline > -1) expect(timeline).toBeGreaterThan(shorthand);
      }
    }
  });
});
