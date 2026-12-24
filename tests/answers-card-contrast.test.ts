import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The landing's answer card steps back the parts that are not lit. Doing it
// with opacity took their grey labels below 4.5:1 (an axe
// colour-contrast failure in the browser journeys), so they step back by
// size only and keep their full colour.
const css = readFileSync(join(import.meta.dir, '../frontend/features/landing/answers.css'), 'utf8');

describe('the parts of the answer card that are not lit', () => {
  const unlit = css.slice(css.indexOf('[data-card-part][data-lit="false"]'));
  const rule = unlit.slice(0, unlit.indexOf('}'));

  test('keep their full colour, so their text stays readable', () => {
    expect(css).toContain('[data-card-part][data-lit="false"]');
    expect(rule).not.toMatch(/opacity|filter|color/);
  });

  test('still step back, by size', () => {
    expect(rule).toMatch(/scale: 0\.9\d;/);
  });
});
