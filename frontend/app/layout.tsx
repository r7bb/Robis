import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import './globals.css';
import { DisplayApplier } from '../components/display-applier.tsx';
import { ServiceWorker } from '../components/service-worker.tsx';
import { TipLayer } from '../components/tip-layer.tsx';
import { UpdateReady } from '../components/update-ready.tsx';
import { SiteFrame } from '../features/landing/site-frame.tsx';
import { SITE_DESCRIPTION, SITE_NAME, searchVerification } from '../lib/seo.ts';
import { siteOrigin } from '../lib/site-origin.ts';
import { Providers } from './providers.tsx';

/**
 * Read per request, so the public address comes from the server it runs on:
 * share cards (opengraph-image.tsx) need whole links, and other sites fetch
 * them on their own.
 */
export function generateMetadata(): Metadata {
  return {
    metadataBase: siteOrigin(),
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    openGraph: { siteName: SITE_NAME, type: 'website' },
    // Google Search Console's and Bing Webmaster Tools' ownership codes, when set.
    verification: searchVerification(),
    twitter: { card: 'summary_large_image' },
    // Installed on a phone (C8): the manifest at /manifest.webmanifest, and
    // what iOS reads instead of it.
    appleWebApp: { capable: true, title: 'Robis', statusBarStyle: 'black-translucent' },
    icons: { icon: '/icon.svg?v=20261225', apple: '/icons/apple-touch-icon.png' },
  };
}

/**
 * Matches the default theme's surface, so mobile browser chrome blends with
 * the page instead of framing it in white. Themes are per-workspace and
 * applied at runtime, so this is the first-paint value rather than the live
 * one.
 */
export const viewport: Viewport = {
  themeColor: '#0f0f11',
  // Installed, the page runs under the notch and home bar; env(safe-area-*) keeps content clear.
  viewportFit: 'cover',
};

/**
 * Rendered per request: the security policy carries a fresh nonce for each
 * page (see `middleware.ts`), and Next can only stamp its scripts with one
 * while rendering. A page built ahead of time would have scripts the policy
 * refuses.
 */
export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection();
  return (
    <html lang="en" data-scheme="dark">
      {/*
       * Extensions write to `<body>` before React hydrates.
       *
       * Password managers, antivirus and reader extensions add their own
       * attributes (`bis_register`, `bis_skin_checked`, `cz-shortcut-listen`
       * and friends) to `<html>` and `<body>` as the document parses. React
       * compares the server HTML against the DOM, sees an attribute it did
       * not write, and reports a hydration failure the application cannot
       * fix and the developer cannot reproduce without that exact extension
       * installed.
       *
       * This suppresses the warning for this element's own attributes only.
       * A genuine mismatch anywhere inside still fails loudly, which is why
       * it goes here rather than on a wrapper further down.
       */}
      <body suppressHydrationWarning>
        <ServiceWorker />
        <Providers>
          {/* The public site's one header and footer, kept across its pages. */}
          <SiteFrame>{children}</SiteFrame>
        </Providers>
        <UpdateReady />
        {/* Every title's tooltip, with one timing (components/tip-layer.tsx). */}
        <TipLayer />
        {/* This person's text size and contrast, on every page. */}
        <DisplayApplier />
      </body>
    </html>
  );
}
