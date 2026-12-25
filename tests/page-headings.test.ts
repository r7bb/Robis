import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (path: string) =>
  readFileSync(join(import.meta.dir, '..', path), 'utf8').replace(/\s+/g, ' ');

/** The heading and lead of the shared frame most sidebar pages use. */
const HEADING = 'text-balance text-xl font-semibold tracking-tight text-content';

/** Sidebar pages with a layout of their own, which have to match it by hand. */
const OWN_LAYOUT = {
  Spaces: 'frontend/features/spaces/spaces-home.tsx',
  Feed: 'frontend/features/feed/feed-view.tsx',
};

describe('page headings across the sidebar', () => {
  test('the shared frame uses the heading these pages copy', () => {
    const frame = read('frontend/features/workspace/page-frame.tsx');
    expect(frame).toContain(`<h1 className="${HEADING}">`);
    expect(frame).toContain('sm:pt-8');
  });

  for (const [page, path] of Object.entries(OWN_LAYOUT)) {
    test(`${page} has the same title, lead and top space as the shared frame`, () => {
      const source = read(path);
      expect(source).toContain(`<h1 className="${HEADING}">`);
      expect(source).toMatch(
        /className="mt-1\.5 (max-w-\[\d+ch\] )?text-pretty text-sm leading-relaxed text-muted"/,
      );
      expect(source).toContain('sm:pt-8');
    });
  }
});
