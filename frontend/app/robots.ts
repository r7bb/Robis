import type { MetadataRoute } from 'next';
import { siteOrigin } from '../lib/site-origin.ts';

/**
 * The landing and the public pages may be indexed; a workspace, the API and
 * the account pages are for the people signed in. Made per request, so the
 * sitemap it points to is on whichever address serves the site.
 */
/**
 * Made on each request, not once at build time: the address it names comes
 * from the server it runs on (WEB_ORIGIN), which a build does not know.
 */
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', disallow: ['/api/', '/workspaces/', '/account', '/go/'] },
    sitemap: `${siteOrigin().origin}/sitemap.xml`,
  };
}
