import { afterEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sitemap from '@robis/web/app/sitemap.ts';
import * as copy from '@robis/web/features/accessibility/accessibility-copy.ts';
import { CHANGELOG } from '@robis/web/features/landing/changelog.ts';
import { footerGroups } from '@robis/web/features/landing/footer-links.ts';
import { isSitePage } from '@robis/web/features/landing/site-pages.ts';
import { SITE_ITEMS, searchSite } from '@robis/web/features/landing/site-search.ts';

/**
 * The accessibility page (`/accessibility`): reachable from the footer for
 * visitors and the signed in alike, held to What's new for each group of
 * claims, honest about what is missing, and never claiming conformance.
 */

const ROOT = join(import.meta.dir, '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

const before = process.env.WEB_ORIGIN;
afterEach(() => {
  process.env.WEB_ORIGIN = before;
});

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

describe('the accessibility page', () => {
  test('is one of the site’s pages, in the footer for everyone and in the sitemap', () => {
    expect(isSitePage(copy.ACCESSIBILITY_PATH)).toBe(true);
    for (const signedIn of [false, true]) {
      const hrefs = footerGroups(signedIn).flatMap((group) => group.links.map((link) => link.href));
      expect(hrefs).toContain(copy.ACCESSIBILITY_PATH);
    }
    process.env.WEB_ORIGIN = 'https://robis.example';
    expect(sitemap().map((entry) => entry.url)).toContain('https://robis.example/accessibility');
  });

  test('the site search finds it by the words someone would type', () => {
    for (const query of ['accessibility', 'screen reader', 'contrast', 'a11y']) {
      const hrefs = searchSite(SITE_ITEMS, query).flatMap((section) =>
        section.items.map((item) => item.href),
      );
      expect(hrefs).toContain(copy.ACCESSIBILITY_PATH);
    }
  });

  test('names its tab', () => {
    expect(read('frontend/app/accessibility/page.tsx')).toContain('title: ACCESSIBILITY_TITLE');
  });

  test('each group of claims names a What’s new entry that exists', () => {
    const titles = new Set(CHANGELOG.map((entry) => entry.title));
    for (const group of copy.GROUPS) expect(titles.has(group.entry)).toBe(true);
  });

  test('says what is missing, including live captions and testing with disabled people', () => {
    const gaps = copy.GAPS.join(' ');
    expect(gaps).toContain('captions');
    expect(gaps).toContain('disabled people');
    expect(copy.INTRO.lead).toContain('not a claim of conformance');
  });

  test('the checks it names are the ones the browser check runs', () => {
    const journey = read('scripts/journeys/a11y.ts');
    for (const tag of ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']) expect(journey).toContain(tag);
    expect(copy.CHECKS.join(' ')).toContain('WCAG 2.0, 2.1 and 2.2');
  });

  test('claims no conformance and uses no dashes as punctuation', () => {
    for (const words of allWords()) {
      expect(words).not.toMatch(/[\u2013\u2014]/);
      expect(words).not.toMatch(/\b(compliant|conforms|certified|guarantee[ds]?|secure)\b/i);
      expect(words).not.toContain("'");
    }
  });
});
