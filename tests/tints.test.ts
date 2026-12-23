import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { markLetter, TINT_CLASSES, TINTS, tintAt, tintOf } from '@robis/web/lib/tints.ts';

const CSS = readFileSync(join(import.meta.dir, '../frontend/app/globals.css'), 'utf8');

/** The declarations inside the first rule whose selector starts with `selector`. */
function block(selector: string): Map<string, string> {
  const start = CSS.indexOf(`${selector}`);
  const open = CSS.indexOf('{', start);
  const close = CSS.indexOf('}', open);
  const body = CSS.slice(open + 1, close);
  return new Map(
    [...body.matchAll(/--(tint-[a-z-]+):\s*([\d ]+);/g)].map((match) => [match[1]!, match[2]!]),
  );
}

const SCHEMES = {
  dark: block(':root {\n  --danger-soft'),
  light: block(':root[data-scheme="light"],\n[data-paper],\n[data-tints="bright"] {'),
};

describe('the colour family', () => {
  for (const [scheme, values] of Object.entries(SCHEMES)) {
    test(`every tint has a block and an ink in the ${scheme} scheme`, () => {
      for (const tint of TINTS) {
        expect(values.get(`tint-${tint}`), `${scheme} ${tint}`).toMatch(/^\d+ \d+ \d+$/);
        expect(values.get(`tint-${tint}-ink`), `${scheme} ${tint} ink`).toMatch(/^\d+ \d+ \d+$/);
      }
    });

    test(`ink on every block is over 7:1 in the ${scheme} scheme`, () => {
      for (const tint of TINTS) {
        const ratio = contrastRatio(values.get(`tint-${tint}`)!, values.get(`tint-${tint}-ink`)!);
        expect(ratio, `${scheme} ${tint}`).toBeGreaterThanOrEqual(7);
      }
    });
  }

  test('the bright set is shared by light schemes, the public paper and data-tints="bright"', () => {
    expect(CSS).toContain(':root[data-scheme="light"],\n[data-paper],\n[data-tints="bright"] {');
  });
});

describe('tintOf', () => {
  test('gives the same thing the same tint every time', () => {
    expect(tintOf('3f1c9a7e-person')).toBe(tintOf('3f1c9a7e-person'));
  });

  test('always names a tint in the family', () => {
    for (const key of ['', 'a', 'Mia', '🙂', 'x'.repeat(500)]) {
      expect(TINTS).toContain(tintOf(key));
    }
  });

  test('spreads different keys across more than one tint', () => {
    const seen = new Set(['Ana', 'Ben', 'Cai', 'Dev', 'Eli', 'Fay', 'Gus', 'Hal'].map(tintOf));
    expect(seen.size).toBeGreaterThan(2);
  });
});

describe('tintAt', () => {
  test('cycles through the family in order, negatives included', () => {
    expect(tintAt(0)).toBe('lime');
    expect(tintAt(1)).toBe('coral');
    expect(tintAt(TINTS.length)).toBe('lime');
    expect(tintAt(-1)).toBe('lilac');
  });
});

describe('markLetter', () => {
  test('is the first letter or digit, in capitals', () => {
    expect(markLetter('design system')).toBe('D');
    expect(markLetter('  2027 plan')).toBe('2');
    expect(markLetter('#launch')).toBe('L');
    expect(markLetter('élan')).toBe('É');
  });

  test('is never blank', () => {
    expect(markLetter('🚀')).toBe('🚀');
    expect(markLetter('   ')).toBe('·');
    expect(markLetter('')).toBe('·');
  });
});

test('every tint has written-out class names Tailwind can find', () => {
  for (const tint of TINTS) {
    expect(TINT_CLASSES[tint]).toEqual({
      block: `bg-tint-${tint}`,
      ink: `text-tint-${tint}-ink`,
      name: `text-tint-${tint}-name`,
    });
  }
});

/** WCAG relative luminance and contrast ratio. */
function relativeLuminance(rgb: string): number {
  const [r, g, b] = rgb.split(' ').map((channel) => {
    const value = Number(channel) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(a: string, b: string): number {
  const [lighter, darker] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (lighter! + 0.05) / (darker! + 0.05);
}
