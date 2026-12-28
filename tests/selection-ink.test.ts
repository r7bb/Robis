import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { THEME_IDS, THEMES } from '@robis/shared';
import { ON_TINT_FAINT } from '@robis/web/lib/selection-ink.ts';

/**
 * Words on a chosen row. A row the person has picked (an open
 * conversation, a version, the highlighted choice in a menu) sits on the
 * selection tint, the accent at 15% over the page. Worked out for every
 * theme on 2026-12-28: `faint` there falls under the 4.5:1 WCAG AA asks for
 * small text, `muted` does not. So faint words on such a row step up to
 * muted while it is the chosen one.
 */
const TINT = 0.15;

const channels = (rgb: string) => rgb.split(' ').map(Number);
const over = (top: number[], alpha: number, under: number[]) =>
  top.map((value, index) => value * alpha + (under[index] ?? 0) * (1 - alpha));

function luminance([r = 0, g = 0, b = 0]: number[]): number {
  const linear = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrast(a: number[], b: number[]): number {
  const [light = 0, dark = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const read = (path: string) => readFileSync(join(import.meta.dir, '../frontend', path), 'utf8');

describe('words on a chosen row', () => {
  test('muted reads at 4.5:1 on the selection tint in every theme, on the page and on a card', () => {
    for (const id of THEME_IDS) {
      const tokens = THEMES[id].tokens;
      for (const ground of [tokens.surface, tokens.raised]) {
        const tint = over(channels(tokens.accent), TINT, channels(ground));
        expect(contrast(channels(tokens.muted), tint), `${id} muted`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  test('faint does not, in at least one theme, which is why the chosen row steps up', () => {
    const short = THEME_IDS.filter((id) => {
      const tokens = THEMES[id].tokens;
      const tint = over(channels(tokens.accent), TINT, channels(tokens.surface));
      return contrast(channels(tokens.faint), tint) < 4.5;
    });
    expect(short.length).toBeGreaterThan(0);
  });

  test('the shared ink is faint, and muted on a row marked chosen in any of the three ways', () => {
    expect(ON_TINT_FAINT).toContain('text-faint');
    expect(ON_TINT_FAINT).toContain('group-aria-selected:text-muted');
    expect(ON_TINT_FAINT).toContain('group-aria-pressed:text-muted');
    expect(ON_TINT_FAINT).toContain('group-aria-[current=page]:text-muted');
  });

  test.each([
    ['features/direct/direct-view.tsx', 'aria-current='],
    ['features/documents/document-history.tsx', 'aria-pressed='],
    ['features/documents/editor/issue-picker.tsx', 'aria-selected='],
    ['features/documents/editor/slash-menu.tsx', 'aria-selected='],
  ])('%s marks its chosen row and uses the shared ink inside it', (path, state) => {
    const source = read(path);
    expect(source).toContain(state);
    expect(source).toContain('ON_TINT_FAINT');
    expect(source).toMatch(/className=\{`group /);
  });
});
