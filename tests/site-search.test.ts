import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NEWER_ANCHOR, NEWER_PARTS } from '@robis/web/features/how-it-works/newer-copy.ts';
import { PARTS } from '@robis/web/features/landing/everything-copy.ts';
import { ENGINEERING_FAQ, FAQ } from '@robis/web/features/landing/faq-copy.ts';
import LATEST from '@robis/web/features/landing/latest-shipped.json';
import { REPO } from '@robis/web/features/landing/repo.ts';
import {
  anchorIndex,
  opensSitePalette,
  PART_ANCHOR,
  QUESTION_ANCHOR,
  routeFor,
  SITE_GROUPS,
  SITE_ITEMS,
  searchSite,
} from '@robis/web/features/landing/site-search.ts';
import { entrySlug } from '@robis/web/features/landing/whats-new-search.ts';

/**
 * The public pages' palette (`site-palette.tsx`): what it finds and where
 * each result goes. All static, so checked here without a browser.
 */

const titles = (query: string) =>
  searchSite(SITE_ITEMS, query).flatMap((section) => section.items.map((item) => item.title));
const groupOf = (query: string, group: string) =>
  searchSite(SITE_ITEMS, query).find((section) => section.group === group)?.items ?? [];

describe('what the site palette holds', () => {
  test('with nothing typed, every group in order and everything in it', () => {
    const sections = searchSite(SITE_ITEMS, '   ');
    expect(sections.map((section) => section.group)).toEqual([...SITE_GROUPS]);
    const count = sections.reduce((sum, section) => sum + section.items.length, 0);
    expect(count).toBe(SITE_ITEMS.length);
    expect(groupOf('', 'Parts of Robis')).toHaveLength(PARTS.length + NEWER_PARTS.length);
    expect(groupOf('', 'Questions')).toHaveLength(FAQ.length + ENGINEERING_FAQ.length);
    expect(groupOf('', 'Shipped lately')).toHaveLength(LATEST.length);
  });

  test('the pages are the public ones, with Source opening the repository', () => {
    const pages = groupOf('', 'Pages');
    const hrefs = pages.map((page) => page.href);
    for (const href of [
      '/',
      '/how-it-works',
      '/how-it-works#cut-the-wire',
      '/whats-new',
      '/try',
      '/start',
    ]) {
      expect(hrefs).toContain(href);
    }
    const source = pages.find((page) => page.title === 'Source');
    expect(source?.href).toBe(REPO);
    expect(source?.external).toBe(true);
    expect(pages.filter((page) => page.external)).toHaveLength(1);
  });

  test('the try-it sections on How it works are found, each by an anchor the page draws before it loads', () => {
    const page = readFileSync(
      join(import.meta.dir, '../frontend/app/how-it-works/page.tsx'),
      'utf8',
    );
    for (const [query, anchor] of [
      ['make a rule', 'make-a-rule'],
      ['duplicate', 'catch-the-duplicate'],
      ['planner', 'plan-a-project'],
    ] as const) {
      const pages = groupOf(query, 'Pages');
      expect(pages.map((item) => item.href)).toContain(`/how-it-works#${anchor}`);
      expect(page).toContain(`<WhenNear\n          id="${anchor}"`);
    }
  });

  test('a part goes to its place on How it works, a question to its tab on its page', () => {
    const parts = groupOf('', 'Parts of Robis');
    expect(parts.map((part) => part.href)).toEqual([
      ...PARTS.map((part) => `/how-it-works#${PART_ANCHOR}${entrySlug(part.title)}`),
      ...NEWER_PARTS.map((part) => `/how-it-works#${NEWER_ANCHOR}${entrySlug(part.title)}`),
    ]);
    const questions = groupOf('', 'Questions');
    expect(questions.map((question) => question.href)).toEqual([
      ...FAQ.map((question) => `/#${QUESTION_ANCHOR}${entrySlug(question.q)}`),
      ...ENGINEERING_FAQ.map(
        (question) => `/how-it-works#${QUESTION_ANCHOR}${entrySlug(question.q)}`,
      ),
    ]);
  });

  test('a shipped entry opens its own entry on What’s new', () => {
    const shipped = groupOf('', 'Shipped lately');
    expect(shipped.map((entry) => entry.href)).toEqual(
      LATEST.map((entry) => `/whats-new#${entrySlug(entry.title)}`),
    );
  });

  test('every result has its own id, and no title or hint uses a long dash', () => {
    expect(new Set(SITE_ITEMS.map((item) => item.id)).size).toBe(SITE_ITEMS.length);
    for (const item of SITE_ITEMS) {
      expect(item.title).not.toMatch(/[–—]/);
      expect(item.hint ?? '').not.toMatch(/[–—]/);
    }
  });
});

describe('searching the site', () => {
  test('every word typed has to match, in any case', () => {
    expect(titles('PASSKEY')).toContain('Passkeys');
    expect(titles('sign passkey')).toContain('Passkeys');
    expect(titles('passkey zebra')).toEqual([]);
  });

  test('nothing matching leaves no groups at all', () => {
    expect(searchSite(SITE_ITEMS, 'qqqzzz')).toEqual([]);
  });

  test('a group with nothing matching is left out', () => {
    const groups = searchSite(SITE_ITEMS, 'passkeys').map((section) => section.group);
    expect(groups).toContain('Parts of Robis');
    expect(groups).not.toContain('Pages');
    expect(groups).not.toContain('Questions');
  });

  test('what lies under a title is searched too: an answer, a part’s line', () => {
    expect(titles('argon2id')).toContain('Is my data secure?');
    expect(titles('snooze')).toContain('Inbox');
  });

  test('a page is found by the words a visitor would use for it', () => {
    expect(titles('changelog')).toContain('What’s new');
    expect(titles('github')).toContain('Source');
    expect(titles('sign up')).toContain('Get started');
  });

  test('a curly apostrophe and a straight one are the same, and accents fold away', () => {
    expect(titles("what's new")).toContain('What’s new');
    expect(titles('what’s new')).toContain('What’s new');
    expect(titles('passkéys')).toContain('Passkeys');
  });

  test('a title that starts with the words comes before one that only holds them', () => {
    const parts = groupOf('time', 'Parts of Robis').map((part) => part.title);
    expect(parts.indexOf('Time tracking')).toBeLessThan(parts.indexOf('Workload and time off'));
  });

  test('a title match comes before a match only in what lies under it', () => {
    const parts = groupOf('offline', 'Parts of Robis').map((part) => part.title);
    expect(parts[0]).toBe('Works offline');
  });
});

describe('finding a part or a question from the address', () => {
  const partTitles = PARTS.map((part) => part.title);

  test('the anchor of a part names it', () => {
    const index = partTitles.indexOf('Passkeys');
    expect(anchorIndex(`#${PART_ANCHOR}passkeys`, PART_ANCHOR, partTitles)).toBe(index);
    expect(anchorIndex(`${PART_ANCHOR}passkeys`, PART_ANCHOR, partTitles)).toBe(index);
  });

  test('any other anchor names nothing', () => {
    expect(anchorIndex('', PART_ANCHOR, partTitles)).toBeNull();
    expect(anchorIndex('#everything', PART_ANCHOR, partTitles)).toBeNull();
    expect(anchorIndex(`#${PART_ANCHOR}no-such-part`, PART_ANCHOR, partTitles)).toBeNull();
    expect(anchorIndex(`#${QUESTION_ANCHOR}passkeys`, PART_ANCHOR, partTitles)).toBeNull();
  });

  test('an anchor arriving percent-encoded still names its part', () => {
    const index = partTitles.indexOf('Passkeys');
    expect(anchorIndex(`#${PART_ANCHOR}pass%6beys`, PART_ANCHOR, partTitles)).toBe(index);
    expect(anchorIndex('#%E0%A4%A', PART_ANCHOR, partTitles)).toBeNull();
  });
});

describe('where choosing a result goes', () => {
  const here = { pathname: '/', hash: '' };

  test('outside the site, a new tab', () => {
    expect(routeFor(REPO, here)).toEqual({ kind: 'external', href: REPO });
  });

  test('another page, by the router', () => {
    expect(routeFor('/whats-new#x', here)).toEqual({ kind: 'push', href: '/whats-new#x' });
    expect(routeFor('/how-it-works', here)).toEqual({ kind: 'push', href: '/how-it-works' });
  });

  test('a place on this page, by its anchor; the same anchor again is told again', () => {
    expect(routeFor('/#questions', here)).toEqual({ kind: 'hash', hash: '#questions' });
    expect(routeFor('/#questions', { pathname: '/', hash: '#questions' })).toEqual({
      kind: 'rehash',
      hash: '#questions',
    });
  });

  test('this page with no anchor, back to its top', () => {
    expect(routeFor('/', { pathname: '/', hash: '#questions' })).toEqual({ kind: 'top' });
  });
});

describe('the keys that open it', () => {
  const key = (
    pressed: string,
    held: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {},
    editable = false,
  ) =>
    opensSitePalette(
      { key: pressed, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...held },
      editable,
    );

  test('Cmd K or Ctrl K, even while typing', () => {
    expect(key('k', { metaKey: true })).toBe(true);
    expect(key('K', { ctrlKey: true })).toBe(true);
    expect(key('k', { ctrlKey: true }, true)).toBe(true);
    expect(key('k', { metaKey: true, shiftKey: true })).toBe(false);
    expect(key('k')).toBe(false);
  });

  test('a slash, only while not typing and with nothing held', () => {
    expect(key('/')).toBe(true);
    expect(key('/', {}, true)).toBe(false);
    expect(key('/', { ctrlKey: true })).toBe(false);
    expect(key('/', { metaKey: true })).toBe(false);
    expect(key('/', { altKey: true })).toBe(false);
  });
});
