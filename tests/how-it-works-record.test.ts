import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RECORD_ANCHOR, RECORD_TILES } from '@robis/web/features/how-it-works/record-copy.ts';
import { CHANGELOG } from '@robis/web/features/landing/changelog.ts';
import { SITE_ITEMS } from '@robis/web/features/landing/site-search.ts';
import { FEATURES } from '@robis/web/features/landing/story-copy.ts';

/**
 * Decisions and course mode, on the landing (one tile) and on How it works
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

describe('decisions and course mode on How it works', () => {
  test('covers decisions, contribution records, check ins with the charter, and course mode', () => {
    expect(RECORD_TILES.map((tile) => tile.title)).toEqual([
      'Decisions',
      'Contribution records',
      'Check ins and the charter',
      'Course mode and the observer',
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

  test('says what the observer sees, that a member not agreed is hidden, and that every look is logged', () => {
    const course = RECORD_TILES.find((tile) => tile.title === 'Course mode and the observer');
    const text = course?.points.map((point) => point.line).join(' ') ?? '';
    expect(text).toContain('Never a rating, a note, or who rated whom');
    expect(text).toContain('not yet agreed');
    expect(text).toContain('written to the activity trail');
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

describe('the landing tile for a course or a team project', () => {
  const tile = FEATURES.find((feature) => feature.title === 'For a course or a team project');

  test('is one tile, last, saying counts not scores and that the instructor is asked about', () => {
    expect(tile).toBeDefined();
    expect(FEATURES.at(-1)).toBe(tile);
    expect(tile?.body).toContain('counts');
    expect(tile?.body).toContain('say yes');
    expect(tile?.points).toContain('Counts, never a score');
  });

  test('makes no promise and uses no technical words', () => {
    const text = [tile?.title, tile?.body, ...(tile?.points ?? [])].join(' ');
    expect(text).not.toMatch(PROMISE);
    expect(text).not.toMatch(/\b(audit|observer|consent|API|hash|MCP)\b/i);
  });
});
