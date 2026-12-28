import { afterEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sitemap from '@robis/web/app/sitemap.ts';
import * as copy from '@robis/web/features/for-courses/for-courses-copy.ts';
import { CHANGELOG } from '@robis/web/features/landing/changelog.ts';
import { footerGroups } from '@robis/web/features/landing/footer-links.ts';
import { NEAR_PAGES } from '@robis/web/features/landing/lost-path.ts';
import { isSitePage } from '@robis/web/features/landing/site-pages.ts';
import { SITE_ITEMS, searchSite } from '@robis/web/features/landing/site-search.ts';

/**
 * The page for course teams (`/for-courses`): reachable from the header,
 * the footer, the sitemap and the site search; each moment of the term
 * held to the What's new entry that shipped it; and copy that keeps the
 * house rules (no dashes as punctuation, no promises Robis cannot keep).
 */

const ROOT = join(import.meta.dir, '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

/** Every visible string the copy module exports. */
function allWords(): string[] {
  const words: string[] = [];
  const walk = (value: unknown) => {
    if (typeof value === 'string') words.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(Object.values(copy));
  return words.filter((word) => !word.startsWith('http') && !word.startsWith('/'));
}

const before = process.env.WEB_ORIGIN;
afterEach(() => {
  process.env.WEB_ORIGIN = before;
});

describe('the page for course teams', () => {
  test('is one of the site’s pages, in the header, the footer and the sitemap', () => {
    expect(isSitePage(copy.FOR_COURSES_PATH)).toBe(true);
    expect(read('frontend/features/landing/public-header.tsx')).toContain("href: '/for-courses'");
    const footer = footerGroups(false).flatMap((group) => group.links.map((link) => link.href));
    expect(footer).toContain(copy.FOR_COURSES_PATH);
    process.env.WEB_ORIGIN = 'https://robis.example';
    expect(sitemap().map((entry) => entry.url)).toContain('https://robis.example/for-courses');
    expect(NEAR_PAGES.map((page) => page.href)).toContain(copy.FOR_COURSES_PATH);
  });

  test('the site search finds it by the words an instructor would type', () => {
    for (const query of ['instructor', 'course', 'roster', 'class']) {
      const hrefs = searchSite(SITE_ITEMS, query).flatMap((section) =>
        section.items.map((item) => item.href),
      );
      expect(hrefs).toContain(copy.FOR_COURSES_PATH);
    }
  });

  test('names its tab', () => {
    expect(read('frontend/app/for-courses/layout.tsx')).toContain('title: FOR_COURSES_TITLE');
  });

  test('each moment of the term, and the proof, names a What’s new entry that exists', () => {
    const titles = new Set(CHANGELOG.map((entry) => entry.title));
    for (const moment of copy.TERM) expect(titles.has(moment.entry)).toBe(true);
    expect(titles.has(copy.PROOF_ENTRY)).toBe(true);
  });

  test('says as much about what an instructor never sees as what they do', () => {
    expect(copy.YOU_NEVER_SEE.length).toBeGreaterThanOrEqual(copy.YOU_SEE.length);
  });

  test('the hero keeps to a title, one line under it and two buttons', () => {
    expect(copy.HERO.lead.split(/\s+/).length).toBeLessThanOrEqual(20);
    expect(copy.HERO.title.split(/\s+/).length).toBeLessThanOrEqual(8);
  });

  test('the copy uses no dashes as punctuation and promises nothing it cannot keep', () => {
    for (const words of allWords()) {
      expect(words).not.toMatch(/[\u2013\u2014]/);
      expect(words).not.toMatch(/\b(secure|compliant|guarantee[ds]?|certified)\b/i);
      expect(words).not.toContain("'");
    }
  });
});
