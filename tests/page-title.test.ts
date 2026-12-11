import { describe, expect, test } from 'bun:test';
import { APP_TITLE, pageTitle } from '@robis/web/lib/page-title.ts';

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
