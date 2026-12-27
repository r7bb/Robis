import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MARK_GROUND, MARK_TILES, markPaths } from '@robis/web/components/brand/mark.ts';
import { FAQ } from '@robis/web/features/landing/faq-copy.ts';
import { cardFor, HERO_CARDS } from '@robis/web/features/landing/hero-cards.ts';
import { figure, OPEN_FIGURES } from '@robis/web/features/landing/open-figures.ts';
import {
  boardOf,
  seeded,
  stepBoard,
  TILE_COUNT,
} from '@robis/web/features/landing/tile-board-model.ts';
import {
  OPEN_WORKSPACES,
  SIGN_IN,
  TRY_IT,
  waysIn,
} from '@robis/web/features/landing/ways-in.ts';

const ROOT = join(import.meta.dir, '..');
const LANDING = 'frontend/features/landing';
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

/*
 * The landing's task screen (`hero.tsx`), the day half of the opening's
 * stage: the headline, the line under it and both buttons, with a board of
 * small issue cards under them. Whether they really fit a 1440 by 900
 * laptop and a 390 by 844 phone once the night has passed is checked in a
 * browser; what decides it is held here. The night itself is
 * tests/landing-opening.test.ts.
 */

/** WCAG relative luminance contrast of two sRGB colours. */
function contrast(a: readonly number[], b: readonly number[]): number {
  const lum = (rgb: readonly number[]) => {
    const [r = 0, g = 0, bl = 0] = rgb.map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

describe('the first screen', () => {
  const hero = read(`${LANDING}/hero.tsx`);
  const css = read(`${LANDING}/hero.css`);

  test('holds the headline, the line under it, both buttons and the board, in that order', () => {
    const order = ['<h1', 'data-hero-line', 'data-hero-cta', '<TileBoard'].map((part) =>
      hero.indexOf(part),
    );
    for (const at of order) expect(at).toBeGreaterThan(-1);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  test('says what is different in one plain line, short enough for two lines on a laptop', () => {
    const headline = hero.match(/<h1[^>]*>\s*([^<]+?)\s*<\/h1>/)?.[1] ?? '';
    expect(headline).toContain('one card');
    expect(headline.length).toBeLessThanOrEqual(52);
    const line = hero.match(/data-hero-line=""[^>]*>\s*([^<]+?)\s*<\/p>/)?.[1] ?? '';
    expect(line).toContain('offline');
    expect(line.split(/\s+/).length).toBeLessThanOrEqual(20);
  });

  test('comes after the black name screen, as the day half of the same stage', () => {
    const night = hero.indexOf('<Opening');
    const day = hero.indexOf('data-opening-hero');
    expect(night).toBeGreaterThan(-1);
    expect(day).toBeGreaterThan(night);
    expect(hero.indexOf('<h1')).toBeGreaterThan(day);
  });

  test('is pinned and played by the scroll only with room, motion and scroll timelines', () => {
    const gate = css.indexOf(
      '@media (prefers-reduced-motion: no-preference) and (min-width: 64rem) and (min-height: 40rem)',
    );
    expect(gate).toBeGreaterThan(-1);
    expect(css.indexOf('position: sticky')).toBeGreaterThan(gate);
    expect(css.indexOf('animation: promise-in')).toBeGreaterThan(gate);
    // Held for 70svh of scroll, not 130, so the questions are not far.
    expect(css).toMatch(/\[data-opening\] \{\s*height: 170svh;/);
  });
});

describe('the ways in', () => {
  test('a visitor is offered Try it first, then Sign in; signed in, the workspaces', () => {
    expect(waysIn(false)).toEqual({ main: TRY_IT, second: SIGN_IN });
    expect(waysIn(true)).toEqual({ main: OPEN_WORKSPACES, second: null });
    expect(TRY_IT.href).toBe('/try');
    expect(SIGN_IN).toEqual({ href: '/login', label: 'Sign in' });
  });

  test('the main way in is the filled button in the hero, the header and the closing band', () => {
    const hero = read(`${LANDING}/hero.tsx`);
    const main = hero.slice(hero.indexOf('href={ways.main.href}'));
    expect(main.slice(0, main.indexOf('</Link>'))).toContain('bg-accent');
    const second = hero.slice(hero.indexOf('href={ways.second.href}'));
    expect(second.slice(0, second.indexOf('</Link>'))).not.toContain('bg-accent');

    expect(read(`${LANDING}/public-header.tsx`)).toContain('cta = TRY_IT');
    const closing = read(`${LANDING}/sections.tsx`);
    const closingMain = closing.slice(closing.indexOf('href={ways.main.href}'));
    expect(closingMain.slice(0, closingMain.indexOf('</Link>'))).toContain('bg-tint-lime');
  });
});

describe('the header’s logo', () => {
  test('waits only while the giant name shows, and only on the landing', () => {
    const css = read(`${LANDING}/hero.css`);
    expect(css).toMatch(/\[data-landing\]\[data-name-showing\] \[data-dock\] \{\s*opacity: 0;/);
    expect(css).not.toMatch(/^\[data-dock\]/m);
    // Beyond that only a hover may dim it, as any link dims.
    const header = read(`${LANDING}/public-header.tsx`);
    const logo = header.slice(header.indexOf('<Link\n          href="/"'));
    expect(logo.slice(0, logo.indexOf('</Link>'))).not.toMatch(/(?<![:\w-])opacity-\d/);
  });

  test('its focus ring is the bright lime over the dark chapters, plain against the dark glass', () => {
    const header = read(`${LANDING}/public-header.tsx`);
    const lime = header.match(/\[--accent-soft:(\d+)_(\d+)_(\d+)\]/);
    expect(lime).not.toBeNull();
    const ring = lime!.slice(1, 4).map(Number);
    const night = [20, 20, 20];
    // A focus ring needs 3:1 against what it sits on; the day's olive has not.
    expect(contrast(ring, night)).toBeGreaterThanOrEqual(3);
    expect(contrast([50, 84, 10], night)).toBeLessThan(3);
  });
});

describe('the cards on the board', () => {
  test('each has a key, a short title, an owner and a due mark', () => {
    for (const card of HERO_CARDS) {
      expect(card.key).toMatch(/^RB-\d+$/);
      expect(card.title.length).toBeGreaterThan(0);
      expect(card.title.length).toBeLessThanOrEqual(30);
      expect(card.owner).toMatch(/^\p{Lu}\p{Ll}+$/u);
      expect(card.due.length).toBeGreaterThan(0);
    }
    expect(new Set(HERO_CARDS.map((card) => card.key)).size).toBe(HERO_CARDS.length);
  });

  test('never show the same card twice at once, however long the board runs', () => {
    expect(HERO_CARDS.length).toBeGreaterThanOrEqual(TILE_COUNT * 2);
    let board = boardOf(20261223);
    const random = seeded(17);
    for (let step = 0; step < 3000; step += 1) {
      const keys = board.tiles.map((tile) => cardFor(tile.card).key);
      expect(new Set(keys).size).toBe(keys.length);
      board = stepBoard(board, random);
    }
  });

  test('wear no dashes standing in for punctuation', () => {
    const words = HERO_CARDS.flatMap((card) => [card.title, card.owner, card.due]);
    expect(words.filter((text) => /[–—]/.test(text))).toEqual([]);
  });
});

describe('built in the open', () => {
  test('claims no more tests than the roadmap counts', () => {
    const roadmap = read('docs/ROADMAP.md');
    const counted = Number(roadmap.match(/(\d+) TypeScript tests/)?.[1]);
    expect(counted).toBeGreaterThanOrEqual(OPEN_FIGURES.testsAtLeast);
    expect(figure(OPEN_FIGURES.testsAtLeast)).toBe('5,000');
  });

  test('counts the failure drills How it works lists', () => {
    const doc = read('docs/HOW_IT_WORKS.md');
    const section = doc.slice(doc.indexOf('### Failure drills'));
    const table = section.slice(0, section.indexOf('\n### ', 5));
    const rows = table.split('\n').filter((line) => line.startsWith('| '));
    // The header and the rule under it are not drills.
    expect(rows.length - 2).toBe(OPEN_FIGURES.drills);
  });

  test('gives the measured time to list issues, from How it works', () => {
    const doc = read('docs/HOW_IT_WORKS.md');
    expect(doc).toContain(`| Read (list 25 issues) | ${OPEN_FIGURES.readMs.toFixed(1)} ms`);
  });

  test('links to the repository, and only from the landing', () => {
    expect(read(`${LANDING}/sections.tsx`)).toContain('href={REPO}');
    expect(read(`${LANDING}/landing-page.tsx`)).toMatch(/<Closing[^>]*builtInTheOpen/);
    expect(read('frontend/app/how-it-works/page.tsx')).not.toContain('builtInTheOpen');
  });
});

describe('is my data safe?', () => {
  const answer = FAQ.find((item) => item.q === 'Is my data safe?')?.a ?? '';

  test('says first what is done, then the caveat', () => {
    expect(answer.startsWith('Here is what is done.')).toBe(true);
    for (const done of ['signed record', 'backed up every day', 'members of a workspace']) {
      expect(answer).toContain(done);
    }
    expect(answer.indexOf('no promise')).toBeGreaterThan(answer.indexOf('backed up'));
  });

  test('makes no claim of security or a guarantee', () => {
    expect(answer).not.toMatch(/\b(secure|guarantee[ds]?|compliant|certified)\b/i);
  });
});

describe('the wordmark', () => {
  test('the logo is set in its own face, which ships with its licence', () => {
    expect(read('frontend/components/brand/logo.tsx')).toContain('wordmarkFont.className');
    expect(read('THIRD_PARTY_NOTICES.md')).toContain('Unbounded');
    expect(read('frontend/components/brand/fonts/OFL-Unbounded.txt')).toContain(
      'SIL OPEN FONT LICENSE',
    );
  });
});

describe('the mark', () => {
  test('is four tiles, each its own colour', () => {
    expect(MARK_TILES).toHaveLength(4);
    expect(new Set(MARK_TILES.map((tile) => tile.fill)).size).toBe(4);
  });

  test('the favicon draws every tile, on the dark ground', () => {
    const icon = read('frontend/app/icon.svg');
    for (const tile of MARK_TILES) expect(icon).toContain(tile.d);
    expect(icon.toLowerCase()).toContain(MARK_GROUND.toLowerCase());
  });

  test('the logo draws the same tiles', () => {
    expect(read('frontend/components/brand/logo.tsx')).toContain('MARK_TILES.map');
    expect(markPaths()).toContain(MARK_TILES[0]!.d);
  });
});

describe('the header’s glass', () => {
  const header = read(`${LANDING}/public-header.tsx`);

  test('is see-through and blurred, by day and at night', () => {
    expect(header).toContain('backdrop-blur-xl');
    expect(header).toContain('bg-surface/55');
    expect(header).toContain('bg-[rgb(20_20_20/0.55)]');
  });

  test('turns solid for those who ask for less transparency', () => {
    expect(header).toContain('[@media(prefers-reduced-transparency:reduce)]:bg-surface');
    expect(header).toContain('[@media(prefers-reduced-transparency:reduce)]:bg-[rgb(20_20_20)]');
  });
});
