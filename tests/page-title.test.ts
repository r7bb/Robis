import { describe, expect, test } from 'bun:test';
import { topTitle } from '@robis/web/lib/page-title.ts';
import { APP_TITLE, pageTitle } from '@robis/web/lib/tab-title.ts';

describe('a tab’s title', () => {
  test('what the page is about first, then Robis', () => {
    expect(pageTitle('REL-4 Fix the login')).toBe('REL-4 Fix the login · Robis');
    expect(pageTitle('Calendar', 'Acme')).toBe('Calendar · Acme · Robis');
  });

  test('blank parts left out; nothing named is Robis alone', () => {
    expect(pageTitle('  ', null, undefined, 'Feed')).toBe('Feed · Robis');
    expect(pageTitle()).toBe(APP_TITLE);
  });

  test('line breaks and runs of spaces flatten; a long part is cut with an ellipsis', () => {
    expect(pageTitle('Two\n  lines')).toBe('Two lines · Robis');
    const long = pageTitle('x'.repeat(100));
    expect(long).toBe(`${'x'.repeat(59)}… · Robis`);
  });
});

describe('which title the tab shows', () => {
  test('the newest open page or panel: an issue peeked over its board', () => {
    expect(
      topTitle([
        { title: 'Web App · Robis', order: 1 },
        { title: 'REL-4 Fix the login · Robis', order: 2 },
      ]),
    ).toBe('REL-4 Fix the login · Robis');
  });

  test('the one beneath once the newest goes, and plain Robis with none', () => {
    expect(topTitle([{ title: 'Web App · Robis', order: 1 }])).toBe('Web App · Robis');
    expect(topTitle([])).toBe(APP_TITLE);
  });
});
