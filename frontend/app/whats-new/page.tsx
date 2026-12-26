import { GeistSans } from 'geist/font/sans';
import type { Metadata } from 'next';
import { SiteFooter } from '../../features/landing/footer.tsx';
import { PublicHeader } from '../../features/landing/public-header.tsx';
import { WhatsNew } from '../../features/landing/whats-new.tsx';
import { canonical } from '../../lib/seo.ts';
import { WHATS_NEW_TITLE } from '../../lib/tab-title.ts';

/** Feed readers find the feed from the page itself. */
export const metadata: Metadata = {
  title: WHATS_NEW_TITLE,
  description: 'Everything shipped in Robis, newest first, each with how it was checked.',
  ...canonical('/whats-new'),
  alternates: { canonical: '/whats-new', types: { 'application/atom+xml': '/whats-new/feed.xml' } },
};

/**
 * The full changelog, on its own page.
 *
 * The landing page shows only what can be used end to end; this is the
 * rest as well -- measurements, hardening, and the experiments that were
 * tried and not adopted -- each with how it was checked. Same data as the
 * README's "What's new", kept in step by `tests/changelog.test.ts`. The
 * title, the newest entry and the shipping grid open it (`whats-new.tsx`).
 */
export default function WhatsNewPage() {
  return (
    <div data-paper="" className={`min-h-[100dvh] bg-surface ${GeistSans.className}`}>
      <PublicHeader current="/whats-new" />

      <main>
        <WhatsNew />
      </main>

      <SiteFooter />
    </div>
  );
}
