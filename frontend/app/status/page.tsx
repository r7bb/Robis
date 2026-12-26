import { GeistSans } from 'geist/font/sans';
import type { Metadata } from 'next';
import { CHAPTER_BG, CHAPTER_FRAME } from '../../features/landing/chapter-frame.ts';
import { SiteFooter } from '../../features/landing/footer.tsx';
import { PublicHeader } from '../../features/landing/public-header.tsx';
import { StatusBoard } from '../../features/status/status-board.tsx';
import '../../features/status/status.css';
import { canonical } from '../../lib/seo.ts';

export const metadata: Metadata = {
  title: 'Status · Robis',
  description: 'Whether Robis is working now, part by part, and how it has held up over 90 days.',

  ...canonical('/status'),
};

/**
 * Whether Robis is working: open to anyone, before signing in, because the
 * moment someone needs it is the moment they cannot sign in.
 *
 * Set as an instrument panel: the title over a faint graticule, and the
 * board as one panel of channels, each with its lamp, its figure and its
 * 90 days on a scale.
 */
export default function StatusPage() {
  return (
    <div data-paper="" className={`min-h-[100dvh] bg-surface ${GeistSans.className}`}>
      <PublicHeader />
      <main className={`relative ${CHAPTER_BG}`}>
        <div aria-hidden="true" data-status-graticule="" />
        <div
          className={`${CHAPTER_FRAME} relative pb-[clamp(3rem,8vh,6rem)] pt-[clamp(3rem,8vh,6rem)]`}
        >
          <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
            <h1 className="text-[clamp(2.5rem,5vw,4.5rem)] font-semibold leading-[1.02] tracking-[-0.045em] text-content lg:col-span-5">
              Status
            </h1>
            <p className="max-w-[60ch] text-pretty text-muted lg:col-span-7 lg:justify-self-end">
              robis.me runs on one computer behind Cloudflare. Each part below writes a note every
              minute while it runs; a minute without one counts as down, so a sleeping computer
              shows here as the outage it is. Days are in UTC.
            </p>
          </div>
          <div className="mt-10">
            <StatusBoard />
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
