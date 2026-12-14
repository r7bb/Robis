import { describe, expect, test } from 'bun:test';
import { Glob } from 'bun';

/*
 * The Tailwind config adds a `fit` screen written as a raw media query.
 * With any raw screen, Tailwind v3 makes no `max-*` variants at all, so a
 * `max-md:hidden` is silently dropped. Phone styles are written first and
 * undone with `md:` instead.
 */
const MAX_VARIANT = /(?<![\w-])max-(sm|md|lg|xl|2xl|fit):/;

describe('screen variants', () => {
  test('no max-* screen variants in the web app, which Tailwind would not make', async () => {
    const found: string[] = [];
    for await (const file of new Glob('frontend/{app,components,features,lib}/**/*.{ts,tsx}').scan(
      '.',
    )) {
      const text = await Bun.file(file).text();
      if (MAX_VARIANT.test(text)) found.push(file);
    }
    expect(found).toEqual([]);
  });
});
