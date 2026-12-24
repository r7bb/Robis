import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  expected,
  LANDING_LATEST,
  README_LATEST,
  withList,
} from '@robis/scripts/docs/whats-new.ts';
import { CHANGELOG, type Entry } from '@robis/web/features/landing/changelog.ts';
import LATEST_SHIPPED from '@robis/web/features/landing/latest-shipped.json';
import { entrySlug } from '@robis/web/features/landing/whats-new-search.ts';

/*
 * The landing page, docs/WHATS_NEW.md and the README all list what has
 * shipped. They are kept in step by this test rather than by memory: an
 * entry added to the site's changelog fails here until What's new lists it,
 * and the README shows the newest few. Both lists are written from the
 * changelog by `bun run docs:whats-new` (stage 4, item 36).
 */

const ROOT = join(import.meta.dir, '..');
// The lists wrap at 76 columns, so a long title can span lines: compare
// with every run of whitespace read as one space.
const flat = (text: string) => text.replace(/\s+/g, ' ');
const README = flat(readFileSync(join(ROOT, 'README.md'), 'utf8'));
const WHATS_NEW = flat(readFileSync(join(ROOT, 'docs', 'WHATS_NEW.md'), 'utf8'));

describe('the changelog', () => {
  test.each(CHANGELOG.map((entry) => [entry.title]))('What\'s new lists "%s"', (title) => {
    expect(WHATS_NEW).toContain(title);
  });

  test.each(CHANGELOG.slice(0, README_LATEST).map((entry) => [entry.title]))(
    'the README shows the latest, "%s"',
    (title) => {
      expect(README).toContain(title);
    },
  );

  test('is newest first', () => {
    const dates = CHANGELOG.map((entry) => entry.date);

    expect([...dates].sort().reverse()).toEqual(dates);
  });

  test("the README and What's new read exactly as the changelog writes them", () => {
    for (const { file, text } of expected()) {
      expect({ file, current: readFileSync(file, 'utf8') === text }).toEqual({
        file,
        current: true,
      });
    }
  });

  test('a new entry leaves both lists out of date until they are rewritten', () => {
    const added: Entry = { ...CHANGELOG[0]!, title: 'Something not yet listed' };
    for (const { file, text } of expected([added, ...CHANGELOG])) {
      expect({ file, current: readFileSync(file, 'utf8') === text }).toEqual({
        file,
        current: false,
      });
    }
  });

  test('the landing shows the newest few, each linking to its own entry on What is new', () => {
    expect(LATEST_SHIPPED).toHaveLength(LANDING_LATEST);
    LATEST_SHIPPED.forEach((shown, index) => {
      const entry = CHANGELOG[index]!;
      expect(shown).toEqual({
        date: entry.date,
        area: entry.area,
        title: entry.title,
        brief: entry.brief,
        slug: entrySlug(entry.title),
      });
    });
  });

  test('refuses a document without the markers to write between', () => {
    expect(() => withList('# No markers here', 'latest', '- item')).toThrow(/markers/);
  });

  test('every entry has a brief for the lists', () => {
    for (const entry of CHANGELOG) expect(entry.brief.length).toBeGreaterThan(20);
  });

  test('names no email address, which the site’s CDN rewrites and so breaks the page', () => {
    // Cloudflare swaps an address in served HTML for a link of its own, so the
    // page React wakes up no longer matches what it drew (hydration error 418).
    const address = /[\w.+-]+@[\w-]+\.[\w.]+/;
    const named = CHANGELOG.filter((entry) =>
      [entry.title, entry.brief, entry.summary, entry.checked].some((text) => address.test(text)),
    );
    expect(named.map((entry) => entry.title)).toEqual([]);
  });

  test('says how every entry was checked', () => {
    for (const entry of CHANGELOG) expect(entry.checked.length).toBeGreaterThan(20);
  });

  test('every feature says where to find it and what each layer does', () => {
    const features = CHANGELOG.flatMap((entry) => (entry.feature ? [entry.feature] : []));
    expect(features.length).toBeGreaterThan(0);

    for (const feature of features) {
      expect(feature.where.length).toBeGreaterThan(10);
      expect(feature.layers.length).toBeGreaterThanOrEqual(2);
      // The What's new page splits each layer on its first ": " into label and text.
      for (const layer of feature.layers) expect(layer).toMatch(/^[A-Z][\w ]+: \S/);
    }
  });
});
