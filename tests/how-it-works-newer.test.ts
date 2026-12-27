import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  NEWER_GROUP_LOOK,
  NEWER_GROUPS,
  NEWER_PARTS,
} from '@robis/web/features/how-it-works/newer-copy.ts';
import { CHANGELOG } from '@robis/web/features/landing/changelog.ts';
import { PARTS } from '@robis/web/features/landing/everything-copy.ts';

/**
 * The newer parts on How it works (`newer.tsx`): four groups by the job
 * they do, each part one short plain line that points at the What's new
 * entry that shipped it. How it looks is checked in a browser.
 */

const FOLDER = join(import.meta.dir, '../frontend/features/how-it-works');
const view = readFileSync(join(FOLDER, 'newer.tsx'), 'utf8');
const page = readFileSync(join(import.meta.dir, '../frontend/app/how-it-works/page.tsx'), 'utf8');
const opening = readFileSync(join(FOLDER, 'opening.tsx'), 'utf8');

describe('the newer parts on How it works', () => {
  test('every group has parts and a look, and every part names a group and an icon drawn for it', () => {
    for (const group of NEWER_GROUPS) {
      expect(NEWER_PARTS.some((part) => part.group === group)).toBe(true);
      expect(NEWER_GROUP_LOOK[group].line.length).toBeGreaterThan(0);
    }
    for (const part of NEWER_PARTS) expect(view).toContain(`  ${part.icon}: `);
  });

  test('each part points at a What’s new entry that exists', () => {
    const titles = new Set(CHANGELOG.map((entry) => entry.title));
    for (const part of NEWER_PARTS) expect(titles.has(part.entry)).toBe(true);
  });

  test('the words are short and plain, with no dashes and no promises', () => {
    for (const part of NEWER_PARTS) {
      expect(part.line.length).toBeLessThanOrEqual(80);
      for (const words of [part.title, part.line, part.where]) {
        expect(words).not.toMatch(/[–—]/);
        expect(words).not.toMatch(/\b(secure|compliant|guarantee[ds]?)\b/i);
        expect(words).not.toContain("'");
      }
    }
  });

  test('no part is listed twice, here or among the long-standing ones', () => {
    const titles = [...PARTS, ...NEWER_PARTS].map((part) => part.title.toLowerCase());
    expect(new Set(titles).size).toBe(titles.length);
  });

  test('sits on the page after the full list, with a way to it from the contents', () => {
    expect(page.indexOf('<Newer />')).toBeGreaterThan(page.indexOf('<Everything />'));
    expect(opening).toContain("href: '#newer'");
    expect(view).toContain('id="newer"');
  });

  test('each part links to its entry, and a setup link opens in a new tab and says so', () => {
    expect(view).toContain('/whats-new#');
    expect(view).toContain('entrySlug(part.entry)');
    expect(view).toContain('target="_blank" rel="noreferrer"');
    expect(view).toContain('(opens in a new tab)');
  });
});
