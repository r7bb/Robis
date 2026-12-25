import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (path: string) =>
  readFileSync(join(import.meta.dir, '..', path), 'utf8').replace(/\s+/g, ' ');

/** The heading and lead classes of the shared frame every sidebar page uses. */
const frame = read('frontend/features/workspace/page-frame.tsx');
const spaces = read('frontend/features/spaces/spaces-home.tsx');

describe('the Spaces page heading', () => {
  test('matches the size of every other page in the sidebar', () => {
    const heading = 'text-balance text-xl font-semibold tracking-tight text-content';
    expect(frame).toContain(`<h1 className="${heading}">`);
    expect(spaces).toContain(`<h1 className="${heading}">`);
  });

  test('sets its lead in the same type as the shared frame', () => {
    expect(spaces).toContain('mt-1.5 max-w-[60ch] text-pretty text-sm leading-relaxed text-muted');
  });
});
