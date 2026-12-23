import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHAPTERS } from '@robis/web/features/landing/one-issue-chapters.ts';
import { TINTS } from '@robis/web/lib/tints.ts';

/**
 * The landing page's one-issue story: the chapters in one-issue-chapters.ts
 * and the scroll-driven CSS that plays them have to agree, or a chapter's
 * words show over the wrong colour, or a chapter never shows at all.
 */

const CSS = readFileSync(
  join(import.meta.dir, '../frontend/features/landing/one-issue.css'),
  'utf8',
);

/** The `@keyframes name { ... }` block, up to the next top-level keyframes. */
function keyframes(name: string): string {
  const start = CSS.indexOf(`@keyframes ${name} {`);
  expect(start, `@keyframes ${name}`).toBeGreaterThanOrEqual(0);
  const next = CSS.indexOf('@keyframes', start + 1);
  return CSS.slice(start, next === -1 ? undefined : next);
}

describe('one issue, start to finish', () => {
  test('five chapters, each in a different tint from the colour family', () => {
    expect(CHAPTERS).toHaveLength(5);
    for (const chapter of CHAPTERS) expect(TINTS).toContain(chapter.tint);
    expect(new Set(CHAPTERS.map((chapter) => chapter.tint)).size).toBe(CHAPTERS.length);
  });

  test('each chapter gets an equal share of the scroll', () => {
    const share = 100 / CHAPTERS.length;
    expect(CSS).toContain(
      `animation-range: contain calc(var(--i) * ${share}%) contain calc(var(--i) * ${share}% + ${share}%);`,
    );
  });

  test('the slab takes the chapters’ tints in the chapters’ order', () => {
    const slab = keyframes('journey-slab');
    const order = [...slab.matchAll(/--tint-([a-z]+)\)/g)].map((match) => match[1]);
    expect(order).toEqual(CHAPTERS.map((chapter) => chapter.tint));
  });

  test('at rest the slab is the last chapter’s tint, matching how the card ends', () => {
    const rest = CSS.slice(CSS.indexOf('[data-journey-slab] {'));
    const last = CHAPTERS.at(-1);
    expect(rest.slice(0, rest.indexOf('}'))).toContain(`--tint-${last?.tint})`);
  });

  test('motion only where it can be seen whole, with support, and never under reduced motion', () => {
    expect(CSS).toContain(
      '@media (prefers-reduced-motion: no-preference) and (min-width: 64rem) and (min-height: 40rem)',
    );
    expect(CSS).toContain('@supports (animation-timeline: view())');
    // Every animation sits inside the gated block, so the resting styles are
    // the whole story everywhere else.
    const gate = CSS.indexOf('@media (prefers-reduced-motion');
    const firstAnimation = CSS.indexOf('animation:');
    expect(firstAnimation).toBeGreaterThan(gate);
  });

  test('chapters say what the app does, in plain words with no dashes', () => {
    for (const chapter of CHAPTERS) {
      expect(`${chapter.title} ${chapter.body}`).not.toMatch(/[–—]/);
      expect(chapter.body.length).toBeLessThanOrEqual(120);
    }
  });
});
