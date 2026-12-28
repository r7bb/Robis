import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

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
  // The app's own focus outline (`:where([data-app]) :focus-visible`) is as
  // specific as `outline-none` and comes later, so it wins over it. The
  // palette's field sits flush with the dialog's rounded edge, which cut the
  // outline off along the top; it opts out with the stronger
  // `focus-visible:outline-none`, its caret showing where typing goes.
  test('the command palette’s field draws no outline for the dialog to clip', () => {
    const palette = read('frontend/features/command/command-palette.tsx');
    expect(palette).toContain('placeholder:text-faint focus-visible:outline-none');
  });
});
