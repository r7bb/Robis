import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RECORD_ANCHOR, RECORD_TILES } from '@robis/web/features/how-it-works/record-copy.ts';
import { CHANGELOG } from '@robis/web/features/landing/changelog.ts';
import { SITE_ITEMS } from '@robis/web/features/landing/site-search.ts';

/**
 * Decisions, check ins and organization mode on How it works
 * (`record.tsx`): each part says what it keeps and who sees it, points at
 * the What's new entry that shipped it, and makes no promise. How it looks
 * is checked in a browser.
 */

const FOLDER = join(import.meta.dir, '../frontend/features/how-it-works');
const view = readFileSync(join(FOLDER, 'record.tsx'), 'utf8');
const page = readFileSync(join(import.meta.dir, '../frontend/app/how-it-works/page.tsx'), 'utf8');
const opening = readFileSync(join(FOLDER, 'opening.tsx'), 'utf8');

/** Words the copy must not use: promises it cannot keep, and dashes standing in for punctuation. */
const PROMISE = /\b(secure|compliant|compliance|guarantee[ds]?|private by design|anonymous)\b/i;

const words = RECORD_TILES.flatMap((tile) => [
  tile.title,
  tile.lead,
  tile.where,
  ...tile.points.flatMap((point) => [point.label, point.line]),
]);

describe('decisions and organization mode on How it works', () => {
  test('covers decisions, contribution records, check ins with the charter, and organization mode', () => {
    expect(RECORD_TILES.map((tile) => tile.title)).toEqual([
      'Decisions',
      'Contribution records',
      'Check ins and the charter',
      'Organization mode',
    ]);
  });

  test('each tile says who sees it and points at a What’s new entry that exists', () => {
    const titles = new Set(CHANGELOG.map((entry) => entry.title));
    for (const tile of RECORD_TILES) {
      expect(titles.has(tile.entry)).toBe(true);
      expect(tile.points.length).toBeGreaterThanOrEqual(3);
    }
    const said = (title: string) =>
      RECORD_TILES.find((tile) => tile.title === title)?.points.map((point) => point.line) ?? [];
    expect(said('Decisions').join(' ')).toContain('Never a direct message');
    expect(said('Contribution records').join(' ')).toContain('never added up, weighed or ranked');
  });

  test('the words are plain, with no dashes, straight apostrophes or promises', () => {
    for (const text of words) {
      expect(text).not.toMatch(/[–—]/);
      expect(text).not.toContain("'");
      expect(text).not.toMatch(PROMISE);
    }
  });

  test('sits after the newer parts, with a way to it from the contents and the site search', () => {
    expect(page.indexOf('<OnTheRecord />')).toBeGreaterThan(page.indexOf('<Newer />'));
    expect(opening).toContain(`href: '#${RECORD_ANCHOR}'`);
    expect(view).toContain('id={RECORD_ANCHOR}');
    expect(SITE_ITEMS.some((item) => item.href === `/how-it-works#${RECORD_ANCHOR}`)).toBe(true);
  });
});
