import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCREENS, screenAt } from '@robis/web/features/landing/screens.ts';
import { FEATURES, QUESTIONS } from '@robis/web/features/landing/story-copy.ts';
import {
  type Board,
  boardOf,
  DONE_KEEP,
  LANE_KEEP,
  LANES,
  laneOf,
  seeded,
  shippedBetween,
  stepBoard,
  TILE_COUNT,
} from '@robis/web/features/landing/tile-board-model.ts';

/**
 * The landing page's story: the tile board under the promise, the questions in the
 * dark chapter, the real screens and the feature cards. The parts that are
 * data or arithmetic are checked here; how they look is checked in a browser.
 */

const LANDING = join(import.meta.dir, '../frontend/features/landing');
const css = (name: string) => readFileSync(join(LANDING, name), 'utf8');

describe('the tile board', () => {
  const DONE = LANES.length - 1;

  test('lanes stay balanced: none holds more than its share, and Todo never runs dry', () => {
    // Arrange
    let board: Board = boardOf(20261223);
    const random = seeded(7);
    // Act and assert, over a long run
    for (let step = 0; step < 2000; step += 1) {
      board = stepBoard(board, random);
      for (let lane = 0; lane < LANES.length; lane += 1) {
        expect(laneOf(board, lane).length).toBeLessThanOrEqual(LANE_KEEP);
      }
      expect(laneOf(board, 0).length).toBeGreaterThan(0);
    }
  });

  test('the same seed draws the same first board, so server and client agree', () => {
    expect(boardOf(20261223)).toEqual(boardOf(20261223));
    expect(boardOf(20261223).tiles).toHaveLength(TILE_COUNT);
  });

  test('a step moves one tile exactly one lane on and leaves the board given alone', () => {
    // Arrange
    const before = boardOf(4);
    const snapshot: Board = structuredClone(before);

    // Act
    const after = stepBoard(before, seeded(8));

    // Assert
    expect(before).toEqual(snapshot);
    const lanesBefore = new Map(before.tiles.map((tile) => [tile.id, tile.lane]));
    const moved = after.tiles.filter((tile) => lanesBefore.get(tile.id) !== tile.lane);
    expect(moved.length).toBeGreaterThanOrEqual(1);
    const [mover] = moved.filter((tile) => lanesBefore.has(tile.id));
    expect(mover?.lane).toBe((lanesBefore.get(mover?.id ?? -1) ?? 0) + 1);
  });

  test('the board never empties, never overflows Done, and new work starts in Todo', () => {
    let board = boardOf(11);
    const random = seeded(3);
    for (let step = 0; step < 500; step++) {
      const next = stepBoard(board, random);
      const fresh = next.tiles.filter((tile) => tile.id >= board.next);
      for (const tile of fresh) expect(tile.lane).toBe(0);
      expect(shippedBetween(board, next)).toHaveLength(fresh.length);
      board = next;
      expect(board.tiles).toHaveLength(TILE_COUNT);
      expect(laneOf(board, DONE).length).toBeLessThanOrEqual(DONE_KEEP);
    }
  });

  test('a tile reaching a lane joins the end of it, and the oldest done tile ships first', () => {
    let board = boardOf(5);
    const random = seeded(21);
    for (let step = 0; step < 200; step++) {
      const next = stepBoard(board, random);
      const shipped = shippedBetween(board, next);
      if (shipped.length > 0) expect(shipped[0]).toBe(laneOf(board, DONE)[0]?.id);
      board = next;
    }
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
  test('an index past the end falls back to the home screen', () => {
    expect(screenAt(99).src).toBe('/screens/home.webp');
    expect(SCREENS.length).toBeGreaterThan(0);
  });
});

describe('the features as scenes, not screenshots', () => {
  const component = css('features.tsx');
  const scenes = css('feature-scenes.tsx');
  const motion = css('features.css');

  test('each feature has its own scene, and no screenshot is left in the section', () => {
    const named = component.match(/const SCENES[^;]*\[([^\]]*)\]/)?.[1] ?? '';
    expect(named.split(',').filter((name) => name.trim()).length).toBe(FEATURES.length);
    expect(component).not.toContain('next/image');
    expect(scenes).not.toContain('<Image');
  });

  test('the scenes are pictures, hidden from assistive technology', () => {
    expect(component).toMatch(/aria-hidden="true"\s+data-scene=""/);
  });

  test('every turn a part takes in a scene has its keyframes', () => {
    const turns = new Set([...scenes.matchAll(/\bn=\{(\d)\}/g)].map((match) => Number(match[1])));
    expect(turns.size).toBeGreaterThan(0);
    for (const turn of turns) {
      expect(motion).toContain(`@keyframes step-${turn}`);
      expect(motion).toContain(`@keyframes until-${turn}`);
    }
  });

  test('the scenes move only where motion is wanted, and only on screen', () => {
    const gate = motion.indexOf('@media (prefers-reduced-motion: no-preference)');
    expect(gate).toBeGreaterThan(-1);
    expect(motion.slice(0, gate)).not.toMatch(/animation-name/);
    expect(motion).toContain('[data-bento]:not([data-live]) [data-scene] *');
    expect(component).toContain("data-live={onScreen ? '' : undefined}");
  });
});

describe('scroll-told motion is opt-in', () => {
  /*
   * The resting styles are the whole page. Pinning and scroll-linked motion
   * only apply where the browser has scroll timelines, motion is wanted and
   * the screen is big enough to pin a stage; everywhere else the sections
   * read top to bottom with everything showing.
   */
  for (const name of ['hero.css', 'pulled.css']) {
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
    for (const name of ['hero.css', 'pulled.css', 'answers.css']) {
      const blocks = css(name).split('}');
      for (const block of blocks) {
        const shorthand = block.search(/\n\s*animation\s*:/);
        const timeline = block.search(/\n\s*animation-timeline\s*:/);
        if (shorthand > -1 && timeline > -1) expect(timeline).toBeGreaterThan(shorthand);
      }
    }
  });
});

describe('parts that move on by themselves', () => {
  const source = css('auto-advance.css');

  test('the line runs only where its host allows, and holds under the pointer or focus', () => {
    expect(source).toMatch(/animation: progress-fill var\(--dwell\) linear forwards paused;/);
    expect(source).toMatch(
      /\[data-auto\] \[data-progress-line\] > span \{\s*animation-play-state: running;/,
    );
    // Hover only where a pointer can hover: a tap leaves :hover stuck.
    expect(source).toMatch(
      /@media \(hover: hover\) \{\s*\[data-auto\]:hover \[data-progress-line\] > span/,
    );
    // Keyboard focus, not a click, so pressing a tab does not freeze it.
    expect(source).toContain('[data-auto]:has(:focus-visible) [data-progress-line] > span');
  });

  test('the screens move on by themselves, quickly, with no button to stop them', () => {
    const component = readFileSync(join(LANDING, 'answers.tsx'), 'utf8');
    expect(component).toContain('useAutoAdvance');
    expect(component).not.toContain('AutoToggle');
    const dwell = Number(component.match(/const DWELL_MS = (\d+);/)?.[1]);
    expect(dwell).toBeLessThanOrEqual(3500);
  });
});
