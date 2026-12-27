import { describe, expect, test } from 'bun:test';
import { widgetCache } from '@robis/web/features/release-notes/widget-cache.ts';
import {
  escapeHtml,
  summaryOf,
  WIDGET_RELEASES,
  widgetHtml,
  widgetMessageHtml,
  widgetOptions,
  widgetSnippet,
} from '@robis/web/features/release-notes/widget-html.ts';
import {
  EMBEDDABLE_SOURCE,
  embeddableContentSecurityPolicy,
  embeddableSecurityHeaders,
  isEmbeddablePath,
  NOT_EMBEDDABLE_SOURCE,
  staticSecurityHeaders,
} from '@robis/web/lib/security-headers.ts';

/**
 * The What’s new widget other sites frame: its HTML holds only escaped text
 * and links to the full changelog, it runs no script and sets no cookie,
 * and only its own path may be framed. The rest of the site still refuses.
 */

const TOKEN = 'k'.repeat(43);
const release = (title: string, notes = '', shippedOn = '2026-12-20') => ({
  title,
  notes,
  shippedOn,
});

describe('the widget’s HTML', () => {
  test('escapes every word the workspace wrote, so none of it is markup', () => {
    const html = widgetHtml({
      releases: [release('<script>alert(1)</script>', '- <img src=x onerror=alert(1)> & "more"')],
      changelogPath: `/changelog/${TOKEN}`,
      locale: 'en',
      theme: 'auto',
    });
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;more&quot;');
  });

  test('every link opens the full changelog in a new tab, without passing anything on', () => {
    const html = widgetHtml({
      releases: [release('One'), release('Two')],
      changelogPath: `/changelog/${TOKEN}`,
      locale: 'en',
      theme: 'auto',
    });
    const links = [...html.matchAll(/<a [^>]*>/g)].map((match) => match[0]);
    expect(links).toHaveLength(3);
    for (const link of links) {
      expect(link).toContain(`href="/changelog/${TOKEN}"`);
      expect(link).toContain('target="_blank"');
      expect(link).toContain('rel="noopener noreferrer"');
    }
    expect(html).toContain('See all updates');
  });

  test('lists the latest few, with the day each shipped and the first thing its notes say', () => {
    const html = widgetHtml({
      releases: [
        release('Newest', '- Faster boards\n- Dark mode'),
        release('Second'),
        release('Third'),
        release('Fourth'),
      ],
      changelogPath: `/changelog/${TOKEN}`,
      locale: 'en',
      theme: 'auto',
    });
    expect(WIDGET_RELEASES).toBe(3);
    expect(html).toContain('Third');
    expect(html).not.toContain('Fourth');
    expect(html).toContain('Faster boards');
    expect(html).toContain('Shipped 20 Dec 2026');
  });

  test('says when nothing is published, and speaks Spanish when asked', () => {
    const empty = widgetHtml({
      releases: [],
      changelogPath: `/changelog/${TOKEN}`,
      locale: 'es',
      theme: 'dark',
    });
    expect(empty).toContain('lang="es"');
    expect(empty).toContain('Novedades');
    expect(empty).toContain('Aún no hay nada publicado.');
    const gone = widgetMessageHtml({ locale: 'en', theme: 'light', key: 'widget.gone' });
    expect(gone).toContain('This isn’t available any more.');
  });

  test('a long first line is cut to fit', () => {
    expect(summaryOf('')).toBe('');
    expect(summaryOf('Short line\nsecond line')).toBe('Short line second line');
    const cut = summaryOf('word '.repeat(60));
    expect(cut.length).toBeLessThanOrEqual(140);
    expect(cut.endsWith('…')).toBe(true);
  });

  test('takes its language and colours from its address, and nothing else', () => {
    expect(widgetOptions(new URLSearchParams('lang=es&theme=dark'))).toEqual({
      locale: 'es',
      theme: 'dark',
    });
    expect(widgetOptions(new URLSearchParams('lang=xx&theme=<b>'))).toEqual({
      locale: 'en',
      theme: 'auto',
    });
  });

  test('escaping covers the five characters HTML reads', () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
  });
});

describe('the snippet an admin copies', () => {
  test('a sandboxed frame that may only open new tabs, sending no referrer', () => {
    const snippet = widgetSnippet(
      'https://robis.example',
      `/changelog/${TOKEN}/widget`,
      'What’s new',
    );
    expect(snippet).toContain(`src="https://robis.example/changelog/${TOKEN}/widget"`);
    expect(snippet).toContain('sandbox="allow-popups allow-popups-to-escape-sandbox"');
    expect(snippet).not.toContain('allow-scripts');
    expect(snippet).not.toContain('allow-same-origin');
    expect(snippet).toContain('referrerpolicy="no-referrer"');
    expect(snippet).toContain('title="What’s new"');
    expect(widgetSnippet('', '/w', '"><script>')).not.toContain('<script>');
  });
});

describe('the widget’s memory', () => {
  test('keeps what was found for a minute, then asks again', () => {
    const cache = widgetCache<string>(60_000, 10);
    cache.set('a', 'releases', 0);
    expect(cache.get('a', 59_999)).toBe('releases');
    expect(cache.get('a', 60_000)).toBeNull();
    expect(cache.get('b', 0)).toBeNull();
  });

  test('forgets the oldest once full', () => {
    const cache = widgetCache<number>(60_000, 2);
    cache.set('a', 1, 0);
    cache.set('b', 2, 0);
    cache.set('c', 3, 0);
    expect(cache.get('a', 1)).toBeNull();
    expect(cache.get('b', 1)).toBe(2);
    expect(cache.get('c', 1)).toBe(3);
  });
});

describe('which pages other sites may frame', () => {
  test('only the widget’s own path', () => {
    expect(isEmbeddablePath(`/changelog/${TOKEN}/widget`)).toBe(true);
    for (const path of [
      `/changelog/${TOKEN}`,
      `/changelog/${TOKEN}/widget/`,
      `/changelog/${TOKEN}/widget/x`,
      '/changelog/short/widget',
      `/f/${TOKEN}`,
      '/',
      '/workspaces',
    ]) {
      expect(isEmbeddablePath(path)).toBe(false);
    }
  });

  test('every other path keeps the site’s headers, framing refused', () => {
    // The pattern inside Next's `/:path(...)` source, as a plain expression.
    const inner = NOT_EMBEDDABLE_SOURCE.slice('/:path('.length, -1);
    const elsewhere = new RegExp(`^/${inner}$`);
    expect(elsewhere.test('/')).toBe(true);
    expect(elsewhere.test('/workspaces/1')).toBe(true);
    expect(elsewhere.test(`/changelog/${TOKEN}`)).toBe(true);
    expect(elsewhere.test(`/f/${TOKEN}`)).toBe(true);
    expect(elsewhere.test(`/changelog/${TOKEN}/widget`)).toBe(false);
    // A widget path with any other token is not the widget: framing refused.
    expect(elsewhere.test('/changelog/short/widget')).toBe(true);
    expect(elsewhere.test(`/changelog/${TOKEN}x/widget`)).toBe(true);
  });

  test('the widget’s source takes only a whole token, as the middleware does', () => {
    // Next's `:token(pattern)` as a plain expression.
    const widget = new RegExp(`^${EMBEDDABLE_SOURCE.replace(':token(', '(')}$`);
    expect(widget.test(`/changelog/${TOKEN}/widget`)).toBe(true);
    for (const path of [
      '/changelog/short/widget',
      `/changelog/${TOKEN}x/widget`,
      `/changelog/${TOKEN.slice(1)}/widget`,
      `/changelog/${TOKEN.slice(1)}!/widget`,
      `/f/${TOKEN}`,
    ]) {
      expect(widget.test(path)).toBe(false);
      expect(isEmbeddablePath(path)).toBe(false);
    }
  });

  test('the widget’s policy allows no scripts or requests, and any site to frame it', () => {
    const policy = embeddableContentSecurityPolicy();
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("style-src 'unsafe-inline'");
    expect(policy).toContain('frame-ancestors *');
    expect(policy).not.toContain('script-src');
    expect(policy).toContain("form-action 'none'");
  });

  test('the widget drops only the refusal to be framed, and may load inside another site', () => {
    const widget = embeddableSecurityHeaders(true);
    const site = staticSecurityHeaders(true);
    const value = (headers: { key: string; value: string }[], key: string) =>
      headers.find((header) => header.key === key)?.value;
    expect(value(widget, 'X-Frame-Options')).toBeUndefined();
    expect(value(site, 'X-Frame-Options')).toBe('DENY');
    expect(value(widget, 'Cross-Origin-Resource-Policy')).toBe('cross-origin');
    expect(value(site, 'Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(value(widget, 'X-Content-Type-Options')).toBe('nosniff');
    expect(value(widget, 'Strict-Transport-Security')).toBe(
      value(site, 'Strict-Transport-Security'),
    );
  });
});
