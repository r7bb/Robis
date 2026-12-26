import { GeistSans } from 'geist/font/sans';
import type { Metadata } from 'next';
import Image from 'next/image';
import { HomeScreen } from '../../features/download/home-screen.tsx';
import { EveryDevice, InstallPanel } from '../../features/download/install-panel.tsx';
import { CHAPTER_BG, CHAPTER_FRAME } from '../../features/landing/chapter-frame.ts';
import { SiteFooter } from '../../features/landing/footer.tsx';
import { PublicHeader } from '../../features/landing/public-header.tsx';
import '../../features/download/download.css';
import { canonical } from '../../lib/seo.ts';

export const metadata: Metadata = {
  title: 'Download Robis',
  description:
    'Install Robis on your phone, tablet or computer from your browser, without an app store. It updates itself when Robis does.',

  ...canonical('/download'),
};

/**
 * Where to get Robis as an app. It is a web app, so it installs from the
 * browser in a few seconds; this page finds the way for the device in hand
 * and lists the rest.
 *
 * Device first: the way for this device leads, beside a phone with Robis on
 * its Home Screen, and every other device follows as a card of its own.
 */
export default function DownloadPage() {
  return (
    <div data-paper="" className={`min-h-[100dvh] bg-surface ${GeistSans.className}`}>
      <PublicHeader current="/download" />
      <main className={`relative overflow-hidden ${CHAPTER_BG}`}>
        <div aria-hidden="true" data-download-rings="" />
        <div
          className={`${CHAPTER_FRAME} relative grid gap-12 pb-[clamp(3rem,8vh,5rem)] pt-[clamp(3.5rem,9vh,6.5rem)] lg:grid-cols-12 lg:items-center`}
        >
          <div className="lg:col-span-7">
            <Image
              src="/icons/icon-192.png"
              alt=""
              width={64}
              height={64}
              priority
              className="mb-6 rounded-2xl shadow-[0_12px_40px_rgb(var(--surface-deep)/0.35)] lg:hidden"
            />
            <h1 className="text-[clamp(2.5rem,6vw,4.75rem)] font-semibold leading-[1] tracking-[-0.05em] text-content">
              Download Robis
            </h1>
            <p className="mt-4 max-w-[44ch] text-pretty text-[clamp(1.05rem,1.4vw,1.25rem)] leading-relaxed text-muted">
              Install it from your browser, without an app store. It updates itself when Robis does.
            </p>
            <div className="mt-10 max-w-2xl">
              <InstallPanel />
            </div>
          </div>
          <div className="hidden justify-center lg:col-span-5 lg:flex">
            <HomeScreen />
          </div>
        </div>
        <div className={`${CHAPTER_FRAME} relative pb-24`}>
          <EveryDevice />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
