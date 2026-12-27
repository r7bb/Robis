import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { NEWER_PARTS } from '../../features/how-it-works/newer-copy.ts';
import { PARTS } from '../../features/landing/everything-copy.ts';
import { canonical, HOW_IT_WORKS_DESCRIPTION, howItWorksStructuredData } from '../../lib/seo.ts';
import { siteOrigin } from '../../lib/site-origin.ts';
import { HOW_IT_WORKS_TITLE } from '../../lib/tab-title.ts';

/** The page itself runs in the browser, so its title, description and schema.org data are set here. */
export const metadata: Metadata = {
  title: HOW_IT_WORKS_TITLE,
  description: HOW_IT_WORKS_DESCRIPTION,

  ...canonical('/how-it-works'),
};

/** Every part the page lists, the long-standing ones first. */
const FEATURES = [...PARTS, ...NEWER_PARTS].map((part) => part.title);

export default function HowItWorksLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: our own JSON, with < escaped.
        dangerouslySetInnerHTML={{ __html: howItWorksStructuredData(siteOrigin(), FEATURES) }}
      />
      {children}
    </>
  );
}
