import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { currentLink, isSitePage, SITE_PAGES } from '@robis/web/features/landing/site-pages.ts';

const FRONTEND = join(import.meta.dir, '..', 'frontend');
const read = (path: string) => readFileSync(join(FRONTEND, path), 'utf8');

describe('which pages share the site’s frame', () => {
  test('the site’s own pages do, with or without a trailing slash', () => {
    expect(isSitePage('/')).toBe(true);
    expect(isSitePage('/how-it-works')).toBe(true);
    expect(isSitePage('/whats-new/')).toBe(true);
    expect(isSitePage('/privacy')).toBe(true);
  });

  test('the app and the ways in do not', () => {
    expect(isSitePage('/login')).toBe(false);
    expect(isSitePage('/try')).toBe(false);
    expect(isSitePage('/workspaces/abc')).toBe(false);
    expect(isSitePage('/whats-new/feed.xml')).toBe(false);
    expect(isSitePage(null)).toBe(false);
  });

  test('the header lights the page you are on', () => {
    expect(currentLink('/download/')).toBe('/download');
    expect(currentLink('/')).toBe('/');
    expect(currentLink('/login')).toBeUndefined();
  });
});

describe('one header and one footer for the whole site', () => {
  test('the root layout draws the frame around every page', () => {
    expect(read('app/layout.tsx')).toContain('<SiteFrame>{children}</SiteFrame>');
    const frame = read('features/landing/site-frame.tsx');
    expect(frame).toContain('<PublicHeader');
    expect(frame).toContain('<SiteFooter pauseMotion={home} />');
  });

  test('no site page draws a header or footer of its own, so neither is drawn twice', () => {
    const pages = {
      '/': 'features/landing/landing-page.tsx',
      '/how-it-works': 'app/how-it-works/page.tsx',
      '/for-courses': 'app/for-courses/page.tsx',
      '/whats-new': 'app/whats-new/page.tsx',
      '/download': 'app/download/page.tsx',
      '/status': 'app/status/page.tsx',
      '/accessibility': 'app/accessibility/page.tsx',
      '/privacy': 'components/legal/draft-page.tsx',
      '/terms': 'components/legal/draft-page.tsx',
    };
    expect(Object.keys(pages).sort()).toEqual([...SITE_PAGES].sort());
    for (const file of Object.values(pages)) {
      const source = read(file);
      expect(source).not.toContain('<PublicHeader');
      expect(source).not.toContain('<SiteFooter');
    }
  });

  test('a page’s wishes reach the header before paint and are never wiped by the page before', () => {
    const frame = read('features/landing/site-frame.tsx');
    const hook = frame.slice(frame.indexOf('export function useSiteFrame'));
    const body = hook.slice(0, hook.indexOf('\n}\n'));
    // Both the push and the clearing run in the layout phase: a passive
    // cleanup would run after the next page's push and wipe it.
    expect(body.match(/useLayoutEffect\(/g)?.length).toBe(2);
    expect(body).not.toContain('useEffect(');
  });

  test('the wheel glides on the site’s pages only, and stands aside where it should', () => {
    const frame = read('features/landing/site-frame.tsx');
    expect(frame).toContain('<ReactLenis root options={LENIS_OPTIONS} />');
    // Anchor links still land, and a list scrolling inside the page keeps its own scroll.
    expect(frame).toMatch(/anchors: true/);
    expect(frame).toMatch(/allowNestedScroll: true/);
    // Reduced motion is honoured by Lenis itself; nothing here turns that off.
    expect(frame).not.toContain('respectReducedMotion: false');
    expect(frame).not.toContain('syncTouch: true');
    // Pinned exactly, like the other small packages.
    expect(read('package.json')).toContain('"lenis": "1.3.32"');
  });
});

describe('getting to the questions without a long scroll', () => {
  test('the opening holds for 70svh of scroll, not 130', () => {
    const hero = read('features/landing/hero.css');
    expect(hero).toMatch(/\[data-opening\] \{\s*height: 170svh;/);
    // Its last motion, the promise, ends with only a short hold after it.
    const promise = hero.match(
      /\[data-field-live\] \[data-opening-hero\] \{[^}]*animation-range: contain \d+% contain (\d+)%/,
    );
    expect(Number(promise?.[1])).toBeGreaterThanOrEqual(70);
  });
});
