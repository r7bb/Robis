import { GeistSans } from 'geist/font/sans';
import type { Metadata } from 'next';
import { CHAPTER_BG, CHAPTER_FRAME } from '../../features/landing/chapter-frame.ts';
import { SiteFooter } from '../../features/landing/footer.tsx';
import { Reveal } from '../../features/landing/motion.tsx';
import { PublicHeader } from '../../features/landing/public-header.tsx';
import { WhatsNew } from '../../features/landing/whats-new.tsx';

/** Feed readers find the feed from the page itself. */
export const metadata: Metadata = {
  alternates: { types: { 'application/atom+xml': '/whats-new/feed.xml' } },
};

/**
 * The full changelog, on its own page.
 *
 * The landing page shows only what can be used end to end; this is the
 * rest as well -- measurements, hardening, and the experiments that were
 * tried and not adopted -- each with how it was checked. Same data as the
 * README's "What's new", kept in step by `tests/changelog.test.ts`.
 */
export default function WhatsNewPage() {
  return (
    <div className={`min-h-[100dvh] bg-surface ${GeistSans.className}`}>
      <PublicHeader current="/whats-new" />

      <main>
        {/* The chapter's own background and frame, so the title and the list
            read as one surface rather than two bands. */}
        <section className={CHAPTER_BG}>
          <div className={`${CHAPTER_FRAME} -mb-[clamp(2rem,6vh,5rem)] pt-[clamp(4rem,10vh,7rem)]`}>
            <Reveal>
              <h1 className="text-[clamp(2.75rem,6vw,5.5rem)] font-semibold leading-[1.02] tracking-[-0.045em] text-content">
                What's new
              </h1>
            </Reveal>
          </div>
        </section>
        <WhatsNew standalone />
      </main>

      <SiteFooter />
    </div>
  );
}
