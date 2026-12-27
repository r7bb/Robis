import { afterEach, describe, expect, test } from 'bun:test';
import robots from '@robis/web/app/robots.ts';
import sitemap from '@robis/web/app/sitemap.ts';
import { NEWER_PARTS } from '@robis/web/features/how-it-works/newer-copy.ts';
import { CHANGELOG } from '@robis/web/features/landing/changelog.ts';
import config from '@robis/web/next.config.ts';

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

  test('How it works is dated by the newest entry among the parts it lists', () => {
    process.env.WEB_ORIGIN = 'https://robis.example';
    const named = new Set(NEWER_PARTS.map((part) => part.entry));
    const newest = CHANGELOG.filter((entry) => named.has(entry.title))
      .map((entry) => entry.date)
      .sort()
      .at(-1);
    const page = sitemap().find((entry) => entry.url.endsWith('/how-it-works'));
    expect(newest).toBeDefined();
    expect(page?.lastModified).toBe(newest);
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
      disallow: ['/api/', '/workspaces/', '/account', '/go/', '/guide/'],
    });
    expect(made.sitemap).toBe('https://robis.example/sitemap.xml');
  });
});

describe('addresses a browser or a search engine asks for unprompted', () => {
  test('the old-style icons are served from the real ones', async () => {
    const rewrites = await config.rewrites?.();
    const list = Array.isArray(rewrites) ? rewrites : (rewrites?.beforeFiles ?? []);
    const to = (source: string) => list.find((rule) => rule.source === source)?.destination;
    expect(to('/favicon.ico')).toBe('/icons/icon-192.png');
    expect(to('/apple-touch-icon.png')).toBe('/icons/apple-touch-icon.png');
    expect(to('/apple-touch-icon-precomposed.png')).toBe('/icons/apple-touch-icon.png');
  });

  test('the pages people guess at lead to the page that has it', async () => {
    const redirects = (await config.redirects?.()) ?? [];
    const to = (source: string) => redirects.find((rule) => rule.source === source);
    expect(to('/changelog')).toMatchObject({ destination: '/whats-new', permanent: true });
    expect(to('/release-notes')).toMatchObject({ destination: '/whats-new', permanent: true });
    expect(to('/features')).toMatchObject({ destination: '/how-it-works', permanent: true });
    expect(to('/docs')).toMatchObject({ destination: '/how-it-works', permanent: true });
    expect(to('/about')).toMatchObject({ destination: '/how-it-works', permanent: true });
  });
});
