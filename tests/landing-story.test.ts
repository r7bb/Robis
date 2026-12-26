import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ANSWERS, CARD_PARTS } from '@robis/web/features/landing/answer-copy.ts';
import { FEATURES, QUESTIONS } from '@robis/web/features/landing/story-copy.ts';
import {
  type Board,
  boardOf,
  DONE_KEEP,
  LANE_KEEP,
  LANES,
  laneOf,
  moveTile,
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

  describe('a tile moved by hand', () => {
    test('goes to the end of the lane it is dropped on, leaving the board given alone', () => {
      // Arrange
      const before = boardOf(20261223);
      const snapshot: Board = structuredClone(before);
      const tile = laneOf(before, 0)[0];
      if (!tile) throw new Error('the first board has a tile to do');

      // Act
      const after = moveTile(before, tile.id, 1, seeded(1));

      // Assert
      expect(before).toEqual(snapshot);
      expect(laneOf(after, 1).at(-1)?.id).toBe(tile.id);
      expect(after.tiles).toHaveLength(TILE_COUNT);
    });

    test('never fills a lane past its share', () => {
      let board = boardOf(20261223);
      const random = seeded(3);
      // Move every Todo tile into In progress, one by one.
      for (const tile of laneOf(board, 0)) board = moveTile(board, tile.id, 1, random);
      expect(laneOf(board, 1).length).toBeLessThanOrEqual(LANE_KEEP);
    });

    test('dropped on Done past what it keeps, the oldest ships and new work arrives', () => {
      // Arrange: fill Done to what it keeps
      let board = boardOf(20261223);
      const random = seeded(5);
      while (laneOf(board, DONE).length < DONE_KEEP) {
        const open = board.tiles.find((tile) => tile.lane < DONE);
        if (!open) break;
        board = moveTile(board, open.id, DONE, random);
      }
      const oldest = laneOf(board, DONE)[0];
      const dropped = board.tiles.find((tile) => tile.lane < DONE);
      if (!oldest || !dropped) throw new Error('a board with work left and Done full');

      // Act
      const after = moveTile(board, dropped.id, DONE, random);

      // Assert
      expect(after.tiles.some((tile) => tile.id === oldest.id)).toBe(false);
      expect(laneOf(after, DONE).at(-1)?.id).toBe(dropped.id);
      expect(laneOf(after, DONE).length).toBe(DONE_KEEP);
      expect(after.tiles).toHaveLength(TILE_COUNT);
      expect(laneOf(after, 0).at(-1)?.id).toBe(board.next);
    });

    test('a drop that means nothing leaves the board as it was', () => {
      const board = boardOf(20261223);
      const tile = board.tiles[0];
      if (!tile) throw new Error('the first board has tiles');
      const random = seeded(2);
      expect(moveTile(board, tile.id, tile.lane, random)).toBe(board);
      expect(moveTile(board, 999, 1, random)).toBe(board);
      expect(moveTile(board, tile.id, -1, random)).toBe(board);
      expect(moveTile(board, tile.id, LANES.length, random)).toBe(board);
    });

    test('a drop on a full Done waits while Todo has no room for new work', () => {
      const tile = (id: number, lane: number) => ({ id, lane, shape: 'square' as const, tint: 0 });
      const board: Board = {
        tiles: [
          tile(0, 0),
          tile(1, 0),
          tile(2, 0),
          tile(3, 1),
          tile(4, 1),
          tile(5, DONE),
          tile(6, DONE),
          tile(7, DONE),
        ],
        next: 8,
      };
      expect(moveTile(board, 3, DONE, seeded(1))).toBe(board);
      // From Todo itself it makes its own room.
      expect(moveTile(board, 0, DONE, seeded(1)).tiles).toHaveLength(TILE_COUNT);
    });

    test('the board moves on by itself afterwards, lanes still within their share', () => {
      let board = boardOf(20261223);
      const random = seeded(9);
      for (let step = 0; step < 500; step += 1) {
        const tile = board.tiles[Math.floor(random() * board.tiles.length)];
        board =
          step % 3 === 0 && tile
            ? moveTile(board, tile.id, Math.floor(random() * LANES.length), random)
            : stepBoard(board, random);
        for (let lane = 0; lane < LANES.length; lane += 1) {
          expect(laneOf(board, lane).length).toBeLessThanOrEqual(LANE_KEEP);
        }
        expect(board.tiles).toHaveLength(TILE_COUNT);
      }
    });
  });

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
    ...ANSWERS.flatMap((item) => [item.question, item.answer]),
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

describe('the answers on the card', () => {
  const view = readFileSync(join(LANDING, 'answers.tsx'), 'utf8');

  test('every question lights a part the card really draws, and each part answers one question', () => {
    for (const part of CARD_PARTS) expect(view).toContain(`name="${part}"`);
    expect(new Set(ANSWERS.map((item) => item.part)).size).toBe(ANSWERS.length);
    for (const item of ANSWERS) expect(item.question.endsWith('?')).toBe(true);
  });

  test('the questions are buttons that say which one is lit, and point at the card', () => {
    expect(view).toContain('aria-pressed={on}');
    expect(view).toContain('aria-controls={cardId}');
    // A finger scrolling past does not light a question; a tap does.
    expect(view).toContain("event.pointerType !== 'touch'");
  });

  test('the dark chapter opens a hole onto the lime one, whose heading rises inside it', () => {
    const pulled = css('pulled.css');
    const answers = css('answers.css');
    expect(pulled).toContain('@keyframes pulled-hole');
    expect(pulled).toMatch(
      /@keyframes pulled-hole \{\s*to \{\s*--hole: [^;]+;\s*visibility: hidden;/,
    );
    expect(pulled).toContain('pointer-events: none;');
    const gate = answers.indexOf(
      '@media (prefers-reduced-motion: no-preference) and (min-width: 64rem)',
    );
    expect(gate).toBeGreaterThan(-1);
    expect(answers.indexOf('margin-top: -131svh')).toBeGreaterThan(gate);
    expect(answers).toMatch(
      /\[data-answers-lead\] \{\s*animation: answers-lead linear both;\s*animation-timeline: --pulled;/,
    );
    // On the site's shared frame, which holds the header as well as the page.
    expect(readFileSync(join(LANDING, 'site-frame.tsx'), 'utf8')).toContain(
      "timelineScope: '--opening, --pulled'",
    );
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

  test('the answers move on by themselves, quickly, with no button to stop them', () => {
    const component = readFileSync(join(LANDING, 'answers.tsx'), 'utf8');
    expect(component).toContain('useAutoAdvance');
    expect(component).not.toContain('AutoToggle');
    const dwell = Number(component.match(/const DWELL_MS = (\d+);/)?.[1]);
    expect(dwell).toBeLessThanOrEqual(3500);
  });
});

describe('the questions chapter, played like a clip', () => {
  const style = css('pulled.css');

  test('the questions play in by time once on screen, not by scroll', () => {
    expect(readFileSync(join(LANDING, 'pulled.tsx'), 'utf8')).toContain('usePlayOnce');
    expect(style).toMatch(
      /\[data-pulled-body\]\[data-playing\] \[data-question\] \{\s*animation: pulled-drop \d+ms/,
    );
    expect(style).not.toMatch(
      /\[data-question\] \{\s*animation: pulled-drop cubic-bezier[^}]*animation-timeline/,
    );
  });

  test('the glow plays across the questions by itself, like a clip, not by scroll', () => {
    expect(style).toContain('@keyframes question-glow');
    expect(style).toMatch(
      /\[data-pulled-body\]\[data-playing\] \[data-question-pill\] \{\s*animation: question-glow \d+ms[^}]*animation-delay: calc\(\d+ms \+ var\(--q\) \* \d+ms\)/,
    );
    expect(style).not.toMatch(/\[data-question-pill\] \{[^}]*animation-timeline/);
  });

  test('it plays once, never round and round', () => {
    const glow = style.slice(
      style.indexOf('[data-pulled-body][data-playing] [data-question-pill]'),
    );
    expect(glow.slice(0, glow.indexOf('}'))).not.toContain('infinite');
  });

  test('the first half of the sentence plays in with the clip, by time, not by scroll', () => {
    const first = style.slice(
      style.indexOf('[data-pulled-body][data-playing] [data-pulled-first] {'),
    );
    const block = first.slice(0, first.indexOf('}'));
    expect(block).toMatch(/pulled-rise \d+ms/);
    expect(block).toMatch(/animation-timeline: auto, --pulled;/);
  });

  test('the clip starts as the sheet comes up: the cue sits a third of a screen in', () => {
    const view = readFileSync(join(LANDING, 'pulled.tsx'), 'utf8');
    expect(view).toContain('usePlayOnce<HTMLDivElement>(cue)');
    expect(view).toMatch(/<span ref=\{cue\} data-pulled-cue="" aria-hidden="true" \/>/);
    const top = style.match(/\[data-pulled-cue\] \{\s*top: (\d+)svh;/);
    expect(Number(top?.[1])).toBeLessThanOrEqual(50);
  });

  test('a cue already scrolled past still plays the clip', () => {
    const hook = readFileSync(join(LANDING, 'use-scroll.ts'), 'utf8');
    expect(hook).toContain('entry.boundingClientRect.bottom < 0');
  });

  test('the end of the sentence comes in once the questions have landed, not by scroll', () => {
    const last = style.slice(
      style.indexOf('[data-pulled-body][data-playing] [data-pulled-last] {'),
    );
    const block = last.slice(0, last.indexOf('}'));
    const wait = Number(block.match(/pulled-rise \d+ms cubic-bezier\([^)]*\) (\d+)ms both/)?.[1]);
    const drop = style.match(
      /\[data-question\] \{\s*animation: pulled-drop (\d+)ms[^;]*;\s*animation-delay: calc\((\d+)ms \+ var\(--q\) \* (\d+)ms\)/,
    );
    const landed = Number(drop?.[2]) + 9 * Number(drop?.[3]) + Number(drop?.[1]);
    expect(wait).toBeGreaterThan(landed * 0.9);
    expect(wait).toBeLessThan(landed + 600);
    expect(block).toMatch(/animation-timeline: auto, --pulled;/);
  });

  test('the sentence is sized by the screen height too, so it fits a short laptop', () => {
    expect(style).toContain('font-size: clamp(2rem, min(4.6vw, 7.5svh), 4.25rem);');
  });

  test('the dark chapter is a short scroll: a screen and a half, not two', () => {
    expect(style).toContain('height: 150svh;');
    expect(style).not.toContain('height: 200svh;');
  });

  test('the questions can be played with: lit and leaning on hover, dragged by mouse', () => {
    const view = readFileSync(join(LANDING, 'pulled.tsx'), 'utf8');
    expect(view).toContain('useBubbles(questions)');
    const hook = readFileSync(join(LANDING, 'use-bubbles.ts'), 'utf8');
    // Only a mouse picks one up: a finger or a pen scrolls the page.
    expect(hook).toContain("event.pointerType === 'mouse'");
    expect(hook).toContain("'lostpointercapture'");
    expect(hook).toContain('setPointerCapture');
    expect(hook).toContain("matchMedia('(prefers-reduced-motion: reduce)')");
    expect(style).toMatch(
      /@media \(hover: hover\) and \(pointer: fine\) \{\s*\[data-question-pill\]:hover/,
    );
    // The pinned section lets the pointer through; the questions take it back.
    expect(style).toMatch(
      /\[data-pulled-body\]\[data-playing\] \[data-question\] \{\s*pointer-events: auto;/,
    );
  });
});

describe('the answers to questions', () => {
  test('slide open and shut, where motion is wanted', () => {
    const style = css('faq.css');
    expect(style).toContain('[data-faq-tab]::details-content');
    expect(style).toContain('interpolate-size: allow-keywords');
    expect(style.indexOf('prefers-reduced-motion: no-preference')).toBeLessThan(
      style.indexOf('[data-faq-tab]::details-content'),
    );
  });
});
