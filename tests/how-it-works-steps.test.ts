import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * On How it works, the steps beside the travelling token wait quieter than
 * the one being read. Faded with opacity, their words fell to 1.8:1 on the
 * light page; now a waiting step only moves its title and body one shade
 * down the page's own text colours, each of which reads on its own.
 */

const css = readFileSync(
  join(import.meta.dir, '../frontend/features/how-it-works/how-it-works.css'),
  'utf8',
);
const globals = readFileSync(join(import.meta.dir, '../frontend/app/globals.css'), 'utf8');

function waitingRules(): string {
  return [...css.matchAll(/\[data-step\]\[data-active="false"\][^{]*\{([^}]*)\}/g)]
    .map((found) => found[1] ?? '')
    .join('\n');
}

function paperToken(name: string): number[] {
  const paper = /\[data-paper\]\s*\{([^}]*)\}/.exec(globals)?.[1] ?? '';
  const value = new RegExp(`--${name}:\\s*([\\d ]+);`).exec(paper)?.[1];
  if (!value) throw new Error(`--${name} was not found in [data-paper]`);
  return value.trim().split(/\s+/).map(Number);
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

describe('a waiting step on How it works', () => {
  test('is not faded with opacity', () => {
    expect(waitingRules()).not.toMatch(/opacity/);
  });

  test('quietens its title and body with the page text colours', () => {
    expect(waitingRules()).toMatch(/rgb\(var\(--muted\)\)/);
    expect(waitingRules()).toMatch(/rgb\(var\(--faint\)\)/);
  });

  test('keeps every one of those colours at 4.5:1 or better on the light page', () => {
    const surface = paperToken('surface');
    for (const name of ['muted', 'faint']) {
      expect(contrast(paperToken(name), surface)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
