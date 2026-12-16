import { afterEach, describe, expect, test } from 'bun:test';
import robots from '@robis/web/app/robots.ts';
import sitemap from '@robis/web/app/sitemap.ts';
import { CHANGELOG } from '@robis/web/features/landing/changelog.ts';

/**
 * The sitemap search engines read: the public pages, whole addresses on the
 * site's own origin, What's new dated by its newest entry, and never a
 * workspace, the API, an account page, or a page whose address is a secret.
 */

const before = process.env.WEB_ORIGIN;
afterEach(() => {
  process.env.WEB_ORIGIN = before;
});

describe('the sitemap', () => {
  test('lists the public pages as whole addresses on the site', () => {
    process.env.WEB_ORIGIN = 'https://robis.example';
    const urls = sitemap().map((entry) => entry.url);
    expect(urls).toContain('https://robis.example/');
    expect(urls).toContain('https://robis.example/whats-new');
    expect(urls).toContain('https://robis.example/how-it-works');
    expect(urls.every((url) => url.startsWith('https://robis.example/'))).toBe(true);
  });

  test('What’s new is dated by its newest entry', () => {
    process.env.WEB_ORIGIN = 'https://robis.example';
    const whatsNew = sitemap().find((entry) => entry.url.endsWith('/whats-new'));
    expect(whatsNew?.lastModified).toBe(CHANGELOG[0]!.date);
  });

  test('never a private page, nor one whose address is a secret', () => {
    process.env.WEB_ORIGIN = 'https://robis.example';
    const paths = sitemap().map((entry) => new URL(entry.url).pathname);
    for (const hidden of [
      '/workspaces',
      '/api',
      '/account',
      '/reset-password',
      '/verify-email',
      '/release-notes',
      '/changelog',
    ]) {
      expect(paths.some((path) => path.startsWith(hidden))).toBe(false);
    }
  });
});

describe('robots.txt', () => {
  test('keeps the private parts out and points to the sitemap on the site’s own address', () => {
    process.env.WEB_ORIGIN = 'https://robis.example';
    const made = robots();
    expect(made.rules).toEqual({
      userAgent: '*',
      disallow: ['/api/', '/workspaces/', '/account', '/go/'],
    });
    expect(made.sitemap).toBe('https://robis.example/sitemap.xml');
  });
});
