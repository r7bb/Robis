import { GeistSans } from 'geist/font/sans';
import type { Metadata } from 'next';
import Image from 'next/image';
import { EveryDevice, InstallPanel } from '../../features/download/install-panel.tsx';
import { CHAPTER_BG, CHAPTER_FRAME } from '../../features/landing/chapter-frame.ts';
import { SiteFooter } from '../../features/landing/footer.tsx';
import { PublicHeader } from '../../features/landing/public-header.tsx';

export const metadata: Metadata = {
  title: 'Download Robis',
  description:
    'Install Robis on your phone, tablet or computer from your browser, without an app store. It updates itself when Robis does.',
};

/**
 * Where to get Robis as an app. It is a web app, so it installs from the
 * browser in a few seconds; this page finds the way for the device in hand
 * and lists the rest.
 */
export default function DownloadPage() {
  return (
    <div data-paper="" className={`min-h-[100dvh] bg-surface ${GeistSans.className}`}>
      <PublicHeader current="/download" />
      <main className={CHAPTER_BG}>
        <div className={`${CHAPTER_FRAME} max-w-3xl pb-20 pt-[clamp(4rem,10vh,7rem)]`}>
          <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
            <Image
              src="/icons/icon-192.png"
              alt=""
              width={72}
              height={72}
              priority
              className="rounded-2xl shadow-[0_12px_40px_rgb(var(--surface-deep)/0.6)]"
            />
            <div>
              <h1 className="text-[clamp(2.25rem,5vw,3.5rem)] font-semibold leading-[1.05] tracking-[-0.04em] text-content">
                Download Robis
              </h1>
              <p className="mt-2 text-lg text-muted">
                Install it from your browser, without an app store. It updates itself when Robis
                does.
              </p>
            </div>
          </div>
          <div className="mt-10">
            <InstallPanel />
          </div>
          <EveryDevice />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
