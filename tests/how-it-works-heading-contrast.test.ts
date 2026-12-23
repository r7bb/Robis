import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The How it works heading prints its later lines in a quieter ink: the page
 * text colour at some opacity. Those lines are large text, so each theme must
 * keep them at 3:1 or better against its page colour (WCAG AA, large text).
 */

const THEMES = {
  dark: { content: [231, 229, 226], surface: [15, 15, 17] },
  paper: { content: [14, 14, 14], surface: [233, 233, 228] },
  onDark: { content: [246, 246, 242], surface: [14, 14, 16] },
} as const;

const source = readFileSync(
  join(import.meta.dir, '../frontend/features/how-it-works/opening.tsx'),
  'utf8',
);

function quietAlpha(): number {
  const found = /index === 0 \? '' : 'text-content\/(\d+)'/.exec(source);
  if (!found?.[1]) throw new Error('the quieter heading ink was not found');
  return Number(found[1]) / 100;
}

function over(ink: readonly number[], alpha: number, back: readonly number[]): number[] {
  return ink.map((c, i) => c * alpha + (back[i] ?? 0) * (1 - alpha));
}

function luminance(rgb: readonly number[]): number {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(a: readonly number[], b: readonly number[]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

describe('the quieter lines of the How it works heading', () => {
  for (const [name, theme] of Object.entries(THEMES)) {
    test(`read at 3:1 or better on the ${name} page`, () => {
      const ink = over(theme.content, quietAlpha(), theme.surface);
      expect(contrast(ink, theme.surface)).toBeGreaterThanOrEqual(3);
    });
  }
});
