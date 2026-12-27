import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { THEME_IDS, THEMES } from '@robis/shared';

/**
 * The app's top bar is frosted glass and the page scrolls under it
 * (globals.css `.glass-bar`, workspace-frame.tsx, top-bar-height.ts).
 */

const FRONTEND = join(import.meta.dir, '..', 'frontend');
const read = (path: string) => readFileSync(join(FRONTEND, path), 'utf8');
const css = read('app/globals.css');

/** The CSS rule for a selector, written once at the top level of globals.css. */
function rule(css: string, selector: string): string {
  const start = css.indexOf(`\n${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start) + 1);
}

/** The body of an at-rule, up to its closing brace at the start of a line. */
function block(css: string, opening: string): string {
  const start = css.indexOf(opening);
  expect(start, opening).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('\n}', start) + 2);
}

describe('the top bar is frosted glass', () => {
  const bar = read('features/workspace/top-bar.tsx');
  const header = bar.slice(bar.indexOf('<header'), bar.indexOf('>', bar.indexOf('<header')));

  test('the bar wears the glass and is marked to be measured, with no solid fill of its own', () => {
    expect(header).toContain('glass-bar');
    expect(header).toContain('data-top-bar=""');
    expect(header).not.toMatch(/\bbg-surface\b/);
  });

  test('where the blur is supported, the glass is see-through and blurred', () => {
    const glass = block(css, '@supports (backdrop-filter: blur(1px))');
    expect(glass).toContain('or (-webkit-backdrop-filter: blur(1px))');
    expect(glass).toContain('background-color: rgb(var(--surface) / 0.7);');
    expect(glass).toMatch(/backdrop-filter: blur\(\d+px\) saturate\([\d.]+\);/);
  });

  test('without the blur, and when less see-through is asked for, it is solid', () => {
    expect(rule(css, '.glass-bar::before')).toContain('background-color: rgb(var(--surface));');
    const reduced = block(css, '@media (prefers-reduced-transparency: reduce)');
    expect(reduced).toContain('background-color: rgb(var(--surface));');
    expect(reduced).toContain('backdrop-filter: none;');
  });

  test('the blur sits on a layer behind the bar, so its fixed panels still open on the window', () => {
    const own = rule(css, '.glass-bar');
    expect(own).not.toContain('backdrop-filter');
    expect(own).toContain('position: relative;');
    // Above the page's own raised parts (z-10), under every sheet's backdrop (z-20).
    expect(own).toContain('z-index: 15;');
    expect(rule(css, '.glass-bar::before')).toContain('z-index: -1;');
  });
});

describe('the page runs under the bar', () => {
  const frame = read('features/workspace/workspace-frame.tsx');
  const measure = read('features/workspace/top-bar-height.ts');
  const main = frame.slice(frame.indexOf('<main'), frame.indexOf('>', frame.indexOf('<main')));

  test('the frame measures the bar into --top-bar-h, with a ResizeObserver and no scroll listener', () => {
    expect(frame).toMatch(/<div\s+ref=\{measureTopBar\}\s+data-app-frame=""/);
    expect(measure).toContain("'--top-bar-h'");
    expect(measure).toContain('new ResizeObserver(');
    expect(measure).toContain('[data-top-bar]');
    expect(measure).not.toMatch(/addEventListener|onscroll|requestAnimationFrame/);
  });

  test('the main column is pulled up by the bar and padded down by as much, scroll padding too', () => {
    expect(main).toContain('-mt-[var(--top-bar-h,0px)]');
    expect(main).toContain(' pt-[var(--top-bar-h,0px)]');
    expect(main).toContain('scroll-pt-[var(--top-bar-h,0px)]');
    expect(main).toContain('[--sticky-top:var(--top-bar-h,0px)]');
  });

  test('on paper the page does not reach for a bar that is not printed', () => {
    const print = block(css, '@media print {');
    expect(print).toMatch(/\[data-app-frame\] main \{\s+margin-top: 0;\s+padding-top: 0;/);
  });
});

/**
 * Files whose sticky parts stop at a bare top on purpose: outside the app's
 * frame (the public pages), or in a scroller of their own inside it.
 */
const OWN_TOP: Record<string, string> = {
  'features/chat/message-list.tsx':
    'the day stuck to the top of the message list, its own scroller',
  'features/how-it-works': 'a public page, outside the app',
  'features/landing': 'a public page, outside the app',
  'components/front-door': 'the sign-in pages, outside the app',
  'components/legal': 'a public page, outside the app',
};

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

const STICKY = /(^|[\s'"`:])sticky(?=[\s'"`])/;
const TOP = /(^|[\s'"`:])top-/;

describe('sticky parts of the page stop below the bar', () => {
  test('none in the main scroller sticks at a bare top', () => {
    const roots = ['features', 'components', 'app/workspaces'].map((dir) => join(FRONTEND, dir));
    const stuck = roots.flatMap(sources).flatMap((path) => {
      const file = relative(FRONTEND, path);
      if (Object.keys(OWN_TOP).some((own) => file.startsWith(own))) return [];
      return readFileSync(path, 'utf8')
        .split('\n')
        .map((line, index) => ({ line, at: `${file}:${index + 1}` }))
        .filter(({ line }) => STICKY.test(line) && TOP.test(line) && !line.includes('--sticky-top'))
        .map(({ at }) => at);
    });
    expect(stuck).toEqual([]);
  });

  test('the issue rail stops below the bar on its page and at the peek’s top in the peek', () => {
    expect(read('features/issues/issue-detail.tsx')).toContain(
      "rail: 'sticky top-[calc(var(--sticky-top,0px)+1.5rem)]",
    );
  });
});

/** The bar's own z-index (globals.css `.glass-bar`). */
const BAR_Z = 15;

/** Pages outside the app's frame, where there is no bar to go over. */
const PUBLIC = [
  'features/how-it-works',
  'features/landing',
  'components/front-door',
  'components/legal',
];

/**
 * Parts above the bar's z-index on purpose: menus, pickers and pop-ups
 * that open over whatever is near, the contents of a dialog (the top
 * layer), and the frame's own parts beside the main column. Anything
 * `fixed` is laid on the window as an overlay and needs no entry here.
 * A CSS rule is named by its file and selector.
 */
const ABOVE_BAR: Record<string, string> = {
  'components/catch-up-deck.tsx': 'cards inside the catch-up dialog',
  'components/reactions.tsx': 'the reaction picker, a pop-up',
  'features/board/board-filters.tsx': 'the filters panel, a pop-up',
  'features/calendar/week-picker.tsx': 'the week picker, a pop-up',
  'features/chat/also-send.tsx': 'the also send to menu',
  'features/chat/message-menu.tsx': 'a notice floating over the foot of the chat, a toast',
  'features/search/search-filter-help.tsx': 'the search filters list, a pop-up from the search box',
  'features/search/use-filter-suggest.tsx':
    'the search filter suggestions, a pop-up from the search box',
  'features/chat/people-stack.tsx': 'the people in a room, a pop-up',
  'features/chat/room-tab-tools.tsx': 'a room tab’s menu',
  'features/chat/scheduled.tsx': 'the scheduled messages menu',
  'features/feed/mention-suggest.tsx': 'the mention suggestions under the cursor',
  'features/issues/issue-peek.tsx': 'the peek, a sheet beside the main column, not in it',
  'features/reminders/no-answer.tsx': 'the no answer menus',
  'features/reminders/remind-me.tsx': 'the remind me menu',
  'features/replies/reply-picker.tsx': 'the saved replies menu',
  'features/stories': 'parts of the story viewer, a dialog',
  'features/whiteboard/shape-view.tsx':
    'shapes inside the board’s moved layer, its own stacking context',
  'features/workspace/pull-to-refresh.tsx': 'beside the main column, below the bar',
  'features/year-review/year-review.tsx': 'parts of the year in review, a dialog',
  'lib/emoji/use-emoji-suggest.tsx': 'the emoji suggestions under the cursor',
  'app/globals.css .touch-ghost': 'the dragged card’s copy, fixed on the body',
};

/** A z-index class (z-20, md:z-30, z-[16]) or a style's zIndex, with its value where written. */
const Z_CLASS = /(?:^|[\s'"`:])z-(\d+|\[\d+\])(?=[\s'"`]|$)/g;
const Z_STYLE = /\bzIndex:/;
const Z_CSS = /^\s*z-index:\s*(\d+)/;
const FIXED = /(^|[\s'"`:])fixed(?=[\s'"`])/;

/** The selector a CSS line sits under: the last line before it that opens a rule. */
function selectorAbove(lines: readonly string[], index: number): string {
  for (let i = index; i >= 0; i -= 1) {
    const opening = lines[i]?.trim() ?? '';
    if (opening.endsWith('{') && !opening.startsWith('@')) return opening.slice(0, -1).trim();
  }
  return '';
}

/** Each part of the app above the bar's z-index, named as ABOVE_BAR names it. */
function partsAboveBar(): { key: string; at: string }[] {
  const roots = ['features', 'components', 'app', 'lib'].map((dir) => join(FRONTEND, dir));
  return roots.flatMap(sources).flatMap((path) => {
    const file = relative(FRONTEND, path);
    if (PUBLIC.some((dir) => file.startsWith(dir))) return [];
    const lines = readFileSync(path, 'utf8').split('\n');
    return lines.flatMap((line, index) => {
      const at = `${file}:${index + 1}`;
      if (file.endsWith('.css')) {
        const value = Number(Z_CSS.exec(line)?.[1] ?? 0);
        return value > BAR_Z ? [{ key: `${file} ${selectorAbove(lines, index)}`, at }] : [];
      }
      if (FIXED.test(line)) return [];
      const values = [...line.matchAll(Z_CLASS)].map((match) =>
        Number((match[1] ?? '0').replace(/[[\]]/g, '')),
      );
      const raised = values.some((value) => value > BAR_Z) || Z_STYLE.test(line);
      return raised ? [{ key: file, at }] : [];
    });
  });
}

describe('the page’s own parts scroll under the bar', () => {
  const allowed = (key: string) => Object.keys(ABOVE_BAR).some((own) => key.startsWith(own));
  const found = partsAboveBar();

  test('the bar sits at the z-index these checks measure against', () => {
    expect(rule(css, '.glass-bar')).toContain(`z-index: ${BAR_Z};`);
  });

  test('nothing in the page is raised over the bar unless it is an overlay', () => {
    expect(found.filter(({ key }) => !allowed(key)).map(({ at }) => at)).toEqual([]);
  });

  test('every overlay let over the bar is still there, so the list does not go stale', () => {
    const stale = Object.keys(ABOVE_BAR).filter(
      (own) => !found.some(({ key }) => key.startsWith(own)),
    );
    expect(stale).toEqual([]);
  });

  test('the calendar’s and the plan’s now lines are drawn under the bar', () => {
    for (const file of [
      'features/calendar/week-parts.tsx',
      'features/time-blocks/plan-column.tsx',
    ]) {
      const line = read(file)
        .split('\n')
        .find((text) => text.includes('border-t-2 border-rose-500'));
      expect(line, file).toContain('z-[11]');
    }
  });
});

/** WCAG relative luminance and contrast ratio. */
const channels = (rgb: string) => rgb.split(' ').map(Number);
const linear = (value: number) => {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r = 0, g = 0, b = 0]: number[]) =>
  0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
const contrast = (a: number[], b: number[]) => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const over = (top: number[], under: number[], alpha: number) =>
  top.map((value, i) => value * alpha + (under[i] ?? 0) * (1 - alpha));

/** The glass's own share of the colour (globals.css). */
const GLASS = 0.7;
/** How much of a bright part survives the blur under the bar, at most: half. */
const THROUGH_BLUR = 0.5;

describe('the words on the glass stay readable', () => {
  test('content and muted words clear 4.5:1 over a blurred page in every theme', () => {
    for (const id of THEME_IDS) {
      const tokens = THEMES[id].tokens as Record<string, string>;
      const surface = channels(tokens.surface ?? '');
      for (const behind of ['surface', 'raised', 'content', 'accent']) {
        const blurred = over(surface, channels(tokens[behind] ?? ''), 1 - THROUGH_BLUR);
        const glass = over(surface, blurred, GLASS);
        for (const words of ['content', 'muted']) {
          const ratio = contrast(channels(tokens[words] ?? ''), glass);
          expect(ratio, `${id}: ${words} over ${behind}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  test('the bar’s own words are never the faint colour, which the glass would dim too far', () => {
    const faint = read('features/workspace/top-bar.tsx')
      .split('\n')
      .filter((line) => line.includes('text-faint') && !line.includes('aria-hidden="true"'));
    expect(faint).toEqual([]);
    expect(read('features/account/push-paused-mark.tsx')).not.toContain('text-faint');
  });
});
