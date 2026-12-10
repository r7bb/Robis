import type { MetadataRoute } from 'next';
import { siteOrigin } from '../lib/site-origin.ts';

/**
 * The landing and the public pages may be indexed; a workspace, the API and
 * the account pages are for the people signed in. Made per request, so the
 * sitemap it points to is on whichever address serves the site.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', disallow: ['/api/', '/workspaces/', '/account'] },
    sitemap: `${siteOrigin().origin}/sitemap.xml`,
  };
}
