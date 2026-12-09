import { CHANGELOG } from '../../../features/landing/changelog.ts';
import { whatsNewFeed } from '../../../features/landing/whats-new-feed.ts';
import { siteOrigin } from '../../../lib/site-origin.ts';

/** What's new as an Atom feed, for a feed reader (whats-new-feed.ts). */
export function GET(): Response {
  return new Response(whatsNewFeed(CHANGELOG, siteOrigin()), {
    headers: {
      'content-type': 'application/atom+xml; charset=utf-8',
      // A reader looks every so often; the changelog changes with a deploy.
      'cache-control': 'public, max-age=3600',
    },
  });
}
