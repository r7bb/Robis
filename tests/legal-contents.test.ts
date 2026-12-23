import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { headingSlug, sectionIds } from '@robis/web/components/legal/legal-contents.ts';

const ROOT = resolve(import.meta.dir, '..');

/** An en or an em dash, written by code point so this file holds neither. */
const DASHES = new RegExp(`[${String.fromCodePoint(0x2013, 0x2014)}]`);

describe('a heading as an anchor', () => {
  test('is lower case, with words joined by single dashes', () => {
    expect(headingSlug('Who sees what')).toBe('who-sees-what');
    expect(headingSlug('Trying it without an account')).toBe('trying-it-without-an-account');
  });

  test('drops marks and punctuation and trims the ends', () => {
    expect(headingSlug("  What you've posted, café!  ")).toBe('what-you-ve-posted-cafe');
    expect(headingSlug('---')).toBe('');
  });
});

describe('the contents of a legal page', () => {
  test('names an anchor for every heading, in order, with its words as written', () => {
    expect(sectionIds([{ title: 'Your account' }, { title: 'Sent elsewhere' }])).toEqual([
      { id: 'your-account', title: 'Your account' },
      { id: 'sent-elsewhere', title: 'Sent elsewhere' },
    ]);
  });

  test('keeps an id a heading already has, and makes repeated words unique', () => {
    const ids = sectionIds([
      { title: 'Data', id: 'kept' },
      { title: 'Notes' },
      { title: 'Notes' },
      { title: 'Notes' },
    ]).map((section) => section.id);
    expect(ids).toEqual(['kept', 'notes', 'notes-2', 'notes-3']);
  });

  test('gives a heading with no letters or digits an anchor all the same', () => {
    expect(sectionIds([{ title: '...' }, { title: '!!' }]).map((s) => s.id)).toEqual([
      'section',
      'section-2',
    ]);
    expect(sectionIds([])).toEqual([]);
  });

  test('anchors every heading on the privacy and terms pages, each one different', () => {
    for (const page of ['frontend/app/privacy/page.tsx', 'frontend/app/terms/page.tsx']) {
      const source = readFileSync(join(ROOT, page), 'utf8');
      const titles = [...source.matchAll(/<h2>([^<]+)<\/h2>/g)].map((match) => match[1]!.trim());
      const ids = sectionIds(titles.map((title) => ({ title }))).map((section) => section.id);
      expect(titles.length).toBeGreaterThan(1);
      expect(new Set(ids).size).toBe(titles.length);
      expect(ids.every((id) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))).toBe(true);
    }
  });
});

describe('the legal pages', () => {
  test('use no em or en dashes in their setting', () => {
    const files = [
      'frontend/components/legal/draft-page.tsx',
      'frontend/components/legal/legal-contents.ts',
      'frontend/components/legal/legal.css',
    ];
    const found = files.filter((file) => DASHES.test(readFileSync(join(ROOT, file), 'utf8')));
    expect(found).toEqual([]);
  });
});
