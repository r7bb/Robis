import { describe, expect, test } from 'bun:test';
import {
  canonical,
  HOW_IT_WORKS_DESCRIPTION,
  howItWorksStructuredData,
  SITE_DESCRIPTION,
  SITE_TITLE,
  searchVerification,
  structuredData,
} from '@robis/web/lib/seo.ts';

/** What search engines are told about the public site, and the consoles' ownership codes. */

describe('the search consoles’ ownership codes', () => {
  test('become Google’s and Bing’s meta tags when set', () => {
    expect(
      searchVerification({
        GOOGLE_SITE_VERIFICATION: 'abcDEF123_-xyz',
        BING_SITE_VERIFICATION: ' 0123456789ABCDEF ',
      }),
    ).toEqual({ google: 'abcDEF123_-xyz', other: { 'msvalidate.01': '0123456789ABCDEF' } });
    expect(searchVerification({ GOOGLE_SITE_VERIFICATION: 'abcDEF123_-xyz' })).toEqual({
      google: 'abcDEF123_-xyz',
    });
  });

  test('add nothing when unset, empty or not a plain code', () => {
    expect(searchVerification({})).toBeUndefined();
    expect(searchVerification({ GOOGLE_SITE_VERIFICATION: '' })).toBeUndefined();
    expect(searchVerification({ GOOGLE_SITE_VERIFICATION: '"><script>' })).toBeUndefined();
    expect(searchVerification({ BING_SITE_VERIFICATION: 'short' })).toBeUndefined();
  });
});

describe('a public page’s one address', () => {
  test('is its canonical link and its share card’s url', () => {
    expect(canonical('/try')).toEqual({
      alternates: { canonical: '/try' },
      openGraph: { siteName: 'Robis', type: 'website', url: '/try' },
    });
  });
});

describe('the home page’s schema.org data', () => {
  test('names the site and the app at the site’s own address, and claims no price or rating', () => {
    const data = JSON.parse(structuredData(new URL('https://robis.me')));
    expect(data['@graph'].map((node: { '@type': string }) => node['@type'])).toEqual([
      'WebSite',
      'WebApplication',
    ]);
    expect(data['@graph'][0].url).toBe('https://robis.me/');
    const text = JSON.stringify(data);
    expect(text).not.toContain('offers');
    expect(text).not.toContain('aggregateRating');
  });

  test('cannot close its script tag early', () => {
    expect(structuredData(new URL('https://robis.me'))).not.toContain('<');
  });
});

describe('How it works’ schema.org data', () => {
  test('names the page and lists the app’s parts under the home page’s app', () => {
    const data = JSON.parse(
      howItWorksStructuredData(new URL('https://robis.me'), ['Board fields', 'Signals']),
    );
    const [page, app] = data['@graph'];
    expect(page['@type']).toBe('WebPage');
    expect(page.url).toBe('https://robis.me/how-it-works');
    expect(page.about['@id']).toBe('https://robis.me/#app');
    expect(app['@id']).toBe('https://robis.me/#app');
    expect(app.featureList).toEqual(['Board fields', 'Signals']);
    const text = JSON.stringify(data);
    expect(text).not.toContain('offers');
    expect(text).not.toContain('aggregateRating');
  });

  test('cannot close its script tag early', () => {
    expect(howItWorksStructuredData(new URL('https://robis.me'), ['</script>'])).not.toContain('<');
  });
});

describe('the words a search result shows', () => {
  test('stay within what a result shows without cutting them', () => {
    expect(SITE_TITLE.length).toBeLessThanOrEqual(60);
    expect(SITE_DESCRIPTION.length).toBeLessThanOrEqual(160);
    expect(HOW_IT_WORKS_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });
});
