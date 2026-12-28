import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { THEME_IDS, THEMES } from '@robis/shared';

/**
 * The workspace rail sits a shade back from the page (globals.css): the
 * page's colour mixed with black, 4% on a light theme and 30% on a dark
 * one. Its words must still read at 4.5:1 there, the faintest included.
 */
const DIM = { light: 0.04, dark: 0.3 } as const;

const channels = (rgb: string) => rgb.split(' ').map(Number);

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

describe('the rail sits a shade back from the page', () => {
  test('its words, the faintest included, read at 4.5:1 there in every theme', () => {
    for (const id of THEME_IDS) {
      const theme = THEMES[id];
      const rail = channels(theme.tokens.surface).map((v) => v * (1 - DIM[theme.colorScheme]));
      for (const ink of ['content', 'muted', 'faint'] as const) {
        expect(contrast(channels(theme.tokens[ink]), rail), `${id} ${ink}`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    }
  });

  test('the stylesheet mixes the page with black by those amounts, more on a dark theme', () => {
    const css = readFileSync('frontend/app/globals.css', 'utf8');
    expect(css).toContain(
      `[data-rail] {\n  background-color: color-mix(in srgb, rgb(var(--surface)) ${100 - DIM.light * 100}%, black);`,
    );
    expect(css).toContain(
      `[data-scheme="dark"] [data-rail] {\n  background-color: color-mix(in srgb, rgb(var(--surface)) ${100 - DIM.dark * 100}%, black);`,
    );
  });

  test('the workspace rail is the one marked, with no background of its own to fight it', () => {
    const sidebar = readFileSync('frontend/features/workspace/sidebar.tsx', 'utf8');
    expect(sidebar).toContain('data-rail=""');
    expect(sidebar).not.toContain('overflow-y-auto bg-surface px-3 py-4');
  });

  test('its marks sit back but for the page you are on, the row pointed at or focused', () => {
    const link = readFileSync('frontend/features/workspace/rail-link.tsx', 'utf8');
    expect(link).toContain("'opacity-70 group-hover:opacity-100 group-focus-visible:opacity-100'");
    expect(link).toContain("here ? '' : RAIL_MARK_REST");
  });
});
