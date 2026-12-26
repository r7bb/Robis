import type { Metadata } from 'next';

/**
 * What search engines and share cards are told about the public site:
 * the name, a title and description in plain words, the one address each
 * public page answers to, and the codes that prove the site is ours to
 * Google Search Console and Bing Webmaster Tools. Pure, so it is tested
 * without a server.
 */

export const SITE_NAME = 'Robis';

/** The home page's title in a search result: what it is, in plain words. */
export const SITE_TITLE = 'Robis: issues, docs, chat and meetings for your team';

export const SITE_DESCRIPTION =
  'Issues, docs, chat and meetings in one place. Everything about a piece of work stays on it, even offline. Try it in your browser without signing up.';

/** A verification code is letters, digits, dashes and underscores; anything else is ignored. */
const CODE = /^[A-Za-z0-9_-]{8,128}$/;

const codeOf = (value: string | undefined) => {
  const code = value?.trim();
  return code && CODE.test(code) ? code : undefined;
};

/**
 * The search consoles' ownership codes, from the server's environment
 * (GOOGLE_SITE_VERIFICATION, BING_SITE_VERIFICATION): each becomes the meta
 * tag its console asks for. Nothing is added when neither is set.
 */
export function searchVerification(
  env: Readonly<Record<string, string | undefined>> = process.env,
): Metadata['verification'] | undefined {
  const google = codeOf(env.GOOGLE_SITE_VERIFICATION);
  const bing = codeOf(env.BING_SITE_VERIFICATION);
  if (!google && !bing) return undefined;
  return {
    ...(google ? { google } : {}),
    ...(bing ? { other: { 'msvalidate.01': bing } } : {}),
  };
}

/**
 * The one address a public page answers to, for search engines and share
 * cards alike, so a link with a query string or a trailing slash counts
 * as the same page. Relative: the layout's metadataBase makes it whole.
 */
export function canonical(path: string): Pick<Metadata, 'alternates' | 'openGraph'> {
  return {
    alternates: { canonical: path },
    openGraph: { siteName: SITE_NAME, type: 'website', url: path },
  };
}

/**
 * The site and the app, as schema.org data in the home page, so a search
 * result can name them. Only facts the site shows itself; nothing about
 * price or ratings.
 */
export function structuredData(origin: URL): string {
  const home = new URL('/', origin).toString();
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${home}#website`,
        url: home,
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
        inLanguage: 'en-GB',
      },
      {
        '@type': 'WebApplication',
        '@id': `${home}#app`,
        name: SITE_NAME,
        url: home,
        description: SITE_DESCRIPTION,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Any, in a web browser',
        browserRequirements: 'Requires JavaScript.',
      },
    ],
  };
  // Inside a <script>, a closing tag in the text would end it early.
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
