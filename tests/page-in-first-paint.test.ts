import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Every page arrives inside `.page-in`, a short fade. Chrome does not count
 * anything painted at opacity 0 as content, and the fade itself runs off the
 * main thread, so a still page faded from exactly 0 never reports a first
 * contentful paint (Lighthouse gave up at 30 seconds on /privacy). Starting
 * a hair above 0 looks the same and lets the first paint count.
 */

const css = readFileSync(join(import.meta.dir, '../frontend/app/globals.css'), 'utf8');

function startingOpacity(keyframes: string): number {
  const block = new RegExp(`@keyframes ${keyframes} \\{\\s*from \\{([^}]*)\\}`).exec(css);
  if (!block?.[1]) throw new Error(`@keyframes ${keyframes} was not found`);
  const opacity = /opacity:\s*([\d.]+)/.exec(block[1]);
  if (!opacity?.[1]) throw new Error(`@keyframes ${keyframes} does not start from an opacity`);
  return Number(opacity[1]);
}

describe('the fade every page arrives with', () => {
  test('starts above opacity 0, so the first paint counts as content', () => {
    expect(startingOpacity('page-in')).toBeGreaterThan(0);
  });

  test('still starts all but invisible', () => {
    expect(startingOpacity('page-in')).toBeLessThanOrEqual(0.02);
  });
});
