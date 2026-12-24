import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { LOST_PATH_MAX, LOST_WAYS, lostPath } from '@robis/web/features/landing/lost-path.ts';

const APP = join(import.meta.dir, '..', 'frontend', 'app');

/** A visitor who followed a dead link sees the address they asked for. */
describe('the address on the not-found page', () => {
  test('is shown as it was asked for when short', () => {
    expect(lostPath('/pricing')).toBe('/pricing');
  });

  test('is the root when there is nothing to show', () => {
    expect(lostPath('')).toBe('/');
    expect(lostPath(null)).toBe('/');
    expect(lostPath(undefined)).toBe('/');
  });

  test('keeps both ends of a long one, cut in the middle', () => {
    const long = `/docs/${'a'.repeat(80)}/the-end`;
    const shown = lostPath(long);
    expect(shown.length).toBe(LOST_PATH_MAX);
    expect(shown.startsWith('/docs/')).toBe(true);
    expect(shown.endsWith('/the-end')).toBe(true);
    expect(shown).toContain('…');
  });
});

describe('the ways back', () => {
  test('each lead to a page that exists', () => {
    for (const way of LOST_WAYS) {
      const page =
        way.href === '/' ? join(APP, 'page.tsx') : join(APP, way.href.slice(1), 'page.tsx');
      expect(existsSync(page)).toBe(true);
    }
  });

  test('the app has a page for a missing address', () => {
    expect(existsSync(join(APP, 'not-found.tsx'))).toBe(true);
  });
});
