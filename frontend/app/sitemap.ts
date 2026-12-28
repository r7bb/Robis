import type { MetadataRoute } from 'next';
import { NEWER_PARTS } from '../features/how-it-works/newer-copy.ts';
import { CHANGELOG } from '../features/landing/changelog.ts';
import { siteOrigin } from '../lib/site-origin.ts';

/**
 * The public pages, for search engines: the ones robots.txt lets them read,
 * and none whose address is a secret someone shared (a reset link, release
 * notes by token). What's new is dated by its newest entry, and How it
 * works by the newest entry among the parts it lists, so a crawler knows
 * when each changed; the rest change with the site itself.
 */
const PAGES: readonly { path: string; priority: number }[] = [
  { path: '/', priority: 1 },
  { path: '/how-it-works', priority: 0.8 },
  { path: '/for-courses', priority: 0.7 },
  { path: '/whats-new', priority: 0.8 },
  { path: '/download', priority: 0.7 },
  { path: '/try', priority: 0.7 },
  { path: '/start', priority: 0.6 },
  { path: '/signup', priority: 0.5 },
  { path: '/login', priority: 0.3 },
  { path: '/status', priority: 0.3 },
  { path: '/accessibility', priority: 0.3 },
  { path: '/privacy', priority: 0.2 },
  { path: '/terms', priority: 0.2 },
];

/**
 * Made on each request, not once at build time: the address it names comes
 * from the server it runs on (WEB_ORIGIN), which a build does not know.
 */
export const dynamic = 'force-dynamic';

/** The newest date among the entries How it works names, or none. Dates are ISO days, so they sort as text. */
function howItWorksDate(): string | undefined {
  const named = new Set(NEWER_PARTS.map((part) => part.entry));
  return CHANGELOG.filter((entry) => named.has(entry.title))
    .map((entry) => entry.date)
    .sort()
    .at(-1);
}

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteOrigin().origin;
  const dated: Record<string, string | undefined> = {
    '/whats-new': CHANGELOG[0]?.date,
    '/how-it-works': howItWorksDate(),
  };
  return PAGES.map(({ path, priority }) => {
    const lastModified = dated[path];
    return { url: `${origin}${path}`, priority, ...(lastModified ? { lastModified } : {}) };
  });
}
