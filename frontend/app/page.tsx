import type { Metadata } from 'next';
import { LandingPage } from '../features/landing/landing-page.tsx';
import { canonical, SITE_DESCRIPTION, SITE_TITLE, structuredData } from '../lib/seo.ts';
import { siteOrigin } from '../lib/site-origin.ts';

/**
 * The home page: the landing itself runs in the browser
 * (features/landing/landing-page.tsx); this server part gives it a title,
 * its one address and the schema.org data a search result reads.
 */
export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  description: SITE_DESCRIPTION,
  ...canonical('/'),
};

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: our own JSON, with < escaped.
        dangerouslySetInnerHTML={{ __html: structuredData(siteOrigin()) }}
      />
      <LandingPage />
    </>
  );
}
