import type { MetadataRoute } from 'next';
import { CHANGELOG } from '../features/landing/changelog.ts';
import { siteOrigin } from '../lib/site-origin.ts';

/**
 * The public pages, for search engines: the ones robots.txt lets them read,
 * and none whose address is a secret someone shared (a reset link, release
 * notes by token). What's new is dated by its newest entry, so a crawler
 * knows when it changed; the rest change with the site itself.
 */
const PAGES: readonly { path: string; priority: number }[] = [
  { path: '/', priority: 1 },
  { path: '/how-it-works', priority: 0.8 },
  { path: '/whats-new', priority: 0.8 },
  { path: '/download', priority: 0.7 },
  { path: '/try', priority: 0.7 },
  { path: '/start', priority: 0.6 },
  { path: '/signup', priority: 0.5 },
  { path: '/login', priority: 0.3 },
  { path: '/status', priority: 0.3 },
  { path: '/privacy', priority: 0.2 },
  { path: '/terms', priority: 0.2 },
];

/**
 * Made on each request, not once at build time: the address it names comes
 * from the server it runs on (WEB_ORIGIN), which a build does not know.
 */
export const dynamic = 'force-dynamic';

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteOrigin().origin;
  const newest = CHANGELOG[0]?.date;
  return PAGES.map(({ path, priority }) => ({
    url: `${origin}${path}`,
    priority,
    ...(path === '/whats-new' && newest ? { lastModified: newest } : {}),
  }));
}
