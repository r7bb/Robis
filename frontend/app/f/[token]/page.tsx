import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { IdeasBusyPage } from '../../../features/ideas/ideas-busy.tsx';
import { PublicIdeasPage } from '../../../features/ideas/public-ideas.tsx';
import { widgetCache } from '../../../features/release-notes/widget-cache.ts';
import { IDEAS_BUSY, type PublicIdeas, publicIdeas } from '../../../lib/server-api.ts';

/**
 * A board's feedback page, at the link its admins shared: people without an
 * account read the ideas the team chose to show, vote, and post their own.
 * Rendered on the server on every request; what the API said is kept here
 * for a few seconds, so a busy page rarely reaches the API's budget for it,
 * and turning the page off or taking a new link ends this one within that
 * time (votes and ideas sent to it are refused at once). Any address that
 * is not a page that is on is not found; an API asking for patience shows
 * a calm note, not an error.
 */
export const dynamic = 'force-dynamic';

/** How long a page's ideas are kept here: votes shown may be this far behind. */
const CACHE_MS = 20_000;
const CACHED_MAX = 500;
const recent = widgetCache<PublicIdeas>(CACHE_MS, CACHED_MAX);

export const metadata: Metadata = {
  title: 'Ideas',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
  formatDetection: { telephone: false, email: false, address: false },
};

/** The page's ideas, from the last few seconds or from the API. Only a page found is kept. */
async function ideasOf(token: string): Promise<PublicIdeas | null | typeof IDEAS_BUSY> {
  const now = Date.now();
  const kept = recent.get(token, now);
  if (kept) return kept;
  const page = await publicIdeas(token, (await headers()).get('x-forwarded-for'));
  if (page && page !== IDEAS_BUSY) recent.set(token, page, now);
  return page;
}

export default async function IdeasPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = await ideasOf(token);
  if (page === IDEAS_BUSY) return <IdeasBusyPage />;
  if (!page) notFound();
  // The server's clock, the one the API reads the time taken against.
  return <PublicIdeasPage page={page} token={token} startedAt={Date.now()} />;
}
