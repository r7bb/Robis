import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { FOCUS_CLIPPED } from '@robis/scripts/journeys/focus-clip.ts';
import { Glob } from 'bun';

const read = (path: string) => readFileSync(path, 'utf8');

describe('menus group their actions rather than nest them', () => {
  test('the action menu opens no menu of its own from a row', () => {
    const menu = read('frontend/components/action-menu.tsx');
    expect(menu).not.toContain('aria-haspopup');
    expect(menu).not.toMatch(/onPointerEnter|onMouseEnter/);
  });
});

describe('making an issue asks for the least', () => {
  test('quick capture is one line, the board, and keep going', () => {
    const capture = read('frontend/features/capture/quick-capture.tsx');
    expect(capture.match(/<input\b/g)?.length).toBe(2);
    expect(capture.match(/type="checkbox"/g)?.length).toBe(1);
    expect(capture.match(/<select\b/g)?.length).toBe(1);
    expect(capture).not.toMatch(/<textarea\b/);
  });

  test('a board’s own new issue is a title alone', () => {
    const form = read('frontend/features/board/new-issue-form.tsx');
    expect(form.match(/<input\b/g)?.length).toBe(1);
    expect(form).not.toMatch(/<select\b|<textarea\b/);
  });
});

describe('in the app, motion explains or it goes', () => {
  const css = read('frontend/app/globals.css');

  test('no curve overshoots: a thing that lands settles without a bounce', () => {
    const curves = [...css.matchAll(/cubic-bezier\(([^)]*)\)/g)].map((m) =>
      (m[1] ?? '').split(',').map(Number),
    );
    expect(curves.length).toBeGreaterThan(0);
    for (const [, y1 = 0, , y2 = 0] of curves) {
      expect(y1).toBeLessThanOrEqual(1);
      expect(y2).toBeLessThanOrEqual(1);
    }
  });

  test('nothing loops but the landing’s strip, which stops out of view and under reduced motion, and pull to refresh while it refreshes', () => {
    const loops = [...css.matchAll(/animation:[^;]*\binfinite\b[^;]*;/g)].map((m) => m[0]);
    expect(loops).toEqual([
      'animation: marquee 42s linear infinite;',
      'animation: pull-spin 0.8s linear infinite;',
    ]);
    expect(css).toContain('[data-offscreen] .animate-marquee');
    expect(read('frontend/features/landing/stack.tsx')).toContain('motion-reduce:animate-none');
  });

  test('a finished cycle turns its bar green instead of shimmering, and a phone tab no longer bounces', () => {
    expect(css).not.toMatch(/cycle-bar-shine|tab-icon-pop/);
    const bar = read('frontend/features/cycles/cycle-bar.tsx');
    expect(bar).not.toContain('cycle-bar-cheer');
    expect(bar).toContain("cheering ? 'bg-emerald-400' : 'bg-accent'");
  });
});

describe('focus marks are never cut off', () => {
  // The app's focus outline is wrapped whole in :where(), so it weighs
  // nothing and any utility on an element wins over it, `outline-none`
  // included. Until 2026-12-28 it was as specific as `outline-none` and
  // came later, so elements that draw their own ring got a second outline
  // too, which the palette's dialog and the chat panel's edge cut off.
  test('the app’s focus outline weighs nothing, so an element’s own utilities win', () => {
    const css = read('frontend/app/globals.css');
    expect(css).toContain(':where([data-app] :focus-visible) {');
    expect(css).not.toContain(':where([data-app]) :focus-visible {');
  });

  // Strips that scroll sideways, and words cut short with an ellipsis, clip
  // whatever leaves their box: a tab's outline lost its top and bottom on
  // Meetings, Insights and Search, and a space's title link lost three sides.
  test('inside a sideways strip or cut-short words the outline is drawn inward', () => {
    const css = read('frontend/app/globals.css');
    expect(css).toContain(
      ':where([data-app] :is(.overflow-x-auto, .truncate, .room-tabs) :focus-visible) {\n  outline-offset: -2px;\n}',
    );
  });

  // A ring is a shadow, which the strip clips just the same: the page tabs
  // (Meetings, Insights, Settings) draw theirs inside each tab.
  test('the page tabs, in a sideways strip, draw their ring inside each tab', () => {
    const tabs = read('frontend/features/workspace/page-tabs.tsx');
    expect(tabs).toContain('overflow-x-auto');
    expect(tabs).toContain('focus-visible:ring-2 focus-visible:ring-inset');
  });

  // The browser journey focuses every control on each page it checks and
  // fails on a mark its box cuts off (scripts/journeys/focus-clip.ts).
  test('the journey’s focus check is a script that parses, run on every page', () => {
    expect(() => new Function(`return ${FOCUS_CLIPPED}`)).not.toThrow();
    const journey = read('scripts/journeys/a11y.ts');
    expect(journey).toContain('page.eval<string[]>(FOCUS_CLIPPED)');
    expect(journey).toContain('keeps every focus mark whole');
  });

  test('the command palette’s field draws no outline for the dialog to clip', () => {
    const palette = read('frontend/features/command/command-palette.tsx');
    expect(palette).toContain('placeholder:text-faint focus-visible:outline-none');
  });

  // Now that `outline-none` really takes the outline away, whatever uses it
  // must show focus another way: a ring, border, fill or underline on focus,
  // or a mark on its group. These few show none on purpose.
  const OWN_MARK =
    /(focus(-visible|-within)?|group-focus(-visible|-within)?|peer-focus(-visible)?):((after|before):)?(ring|border|bg|outline|shadow|underline|text|opacity)/;
  const NO_MARK_ON_PURPOSE = [
    // the main area, focused only by the skip link
    'frontend/features/workspace/workspace-frame.tsx',
    // a shape's words while they are being typed, the caret showing
    'frontend/features/whiteboard/shape-view.tsx',
    // the public site's palette field, flush with its dialog, outside the app
    'frontend/features/landing/site-palette.tsx',
  ];
  test('anything with outline-none shows focus some other way', async () => {
    const found: string[] = [];
    for await (const file of new Glob('frontend/{app,components,features}/**/*.tsx').scan('.')) {
      if (NO_MARK_ON_PURPOSE.includes(file)) continue;
      const text = await Bun.file(file).text();
      for (const match of text.matchAll(
        /(["'`])([^"'`]*?(?:^|\s)outline-none(?:\s|$)[^"'`]*?)\1/g,
      )) {
        const classes = match[2] ?? '';
        // a group's mark is drawn on a part inside it (group-focus-visible:)
        if (OWN_MARK.test(classes) || /(^|\s)group(\/[\w-]+)?(\s|$)/.test(classes)) continue;
        found.push(`${file}: ${classes.slice(0, 80)}`);
      }
    }
    expect(found).toEqual([]);
  });
});
