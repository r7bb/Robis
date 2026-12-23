import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The small labels on the landing's example issue card ("Owner", "Due" and
 * so on) are near-black at some opacity, read on white and, when a question
 * lights that part, on lime. Both must clear 4.5:1 (WCAG AA for small text).
 */

const INK = [20, 20, 20] as const;
const WHITE = [255, 255, 255] as const;
const LIME = [200, 242, 74] as const;

const source = readFileSync(
  join(import.meta.dir, '../frontend/features/landing/answers.tsx'),
  'utf8',
);

function labelAlpha(): number {
  const found =
    /<span className="text-xs font-medium text-\[rgb\(20_20_20\/([\d.]+)\)\]">\{label\}/.exec(
      source,
    );
  if (!found?.[1]) throw new Error('the card label colour was not found');
  return Number(found[1]);
}

function over(alpha: number, back: readonly number[]): number[] {
  return INK.map((ink, i) => ink * alpha + (back[i] ?? 0) * (1 - alpha));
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

describe('the labels on the example issue card', () => {
  test('read at 4.5:1 or better on the lime of a lit part', () => {
    expect(contrast(over(labelAlpha(), LIME), LIME)).toBeGreaterThanOrEqual(4.5);
  });

  test('read at 4.5:1 or better on the white of the card', () => {
    expect(contrast(over(labelAlpha(), WHITE), WHITE)).toBeGreaterThanOrEqual(4.5);
  });
});
