import { GeistSans } from 'geist/font/sans';
import type { Metadata } from 'next';
import { CHAPTER_BG, CHAPTER_FRAME } from '../features/landing/chapter-frame.ts';
import { SiteFooter } from '../features/landing/footer.tsx';
import { Lost } from '../features/landing/lost.tsx';
import { PublicHeader } from '../features/landing/public-header.tsx';

export const metadata: Metadata = {
  title: 'Not found · Robis',
  description: 'There is no page at this address.',
};

/** Any address with nothing at it, set like the other public pages. */
export default function NotFound() {
  return (
    <div data-paper="" className={`flex min-h-[100dvh] flex-col bg-surface ${GeistSans.className}`}>
      <PublicHeader />
      <main className={`flex flex-1 items-center ${CHAPTER_BG}`}>
        <div className={`${CHAPTER_FRAME} w-full py-[clamp(3rem,10vh,7rem)]`}>
          <Lost />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
