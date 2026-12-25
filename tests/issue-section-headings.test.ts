import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (path: string) =>
  readFileSync(join(import.meta.dir, '..', path), 'utf8').replace(/\s+/g, ' ');

/** The heading every section of an issue uses, as Comments and Description do. */
const HEADING = 'text-sm font-semibold text-content';

/** Each section of an issue's page and peek, by the file that draws its heading. */
const SECTIONS = {
  'Sub-issues': 'frontend/features/issues/issue-tree.tsx',
  Attachments: 'frontend/features/issues/attachments.tsx',
  'Pull requests': 'frontend/features/issues/pull-requests.tsx',
  'In chat': 'frontend/features/issues/issue-in-chat.tsx',
  Comments: 'frontend/components/comment-thread.tsx',
};

describe('the sections of an issue', () => {
  for (const [name, path] of Object.entries(SECTIONS)) {
    test(`${name} has a heading the same size and colour as the others`, () => {
      const h2 = read(path).match(/<h2[^>]*className="([^"]+)"[^>]*>/);
      expect(h2?.[1]).toContain(HEADING);
    });
  }

  test('a count beside a heading is quieter than the name', () => {
    for (const path of Object.values(SECTIONS)) {
      const source = read(path);
      const heading = source.slice(source.indexOf('<h2'), source.indexOf('</h2>'));
      if (!heading.includes('<span')) continue;
      expect(heading).toContain('font-normal tabular-nums text-faint');
    }
  });
});
