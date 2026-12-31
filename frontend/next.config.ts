import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';
import { localEndpoints } from './lib/build-guard.ts';
import { deploymentIdOf } from './lib/build-version.ts';
import {
  EMBEDDABLE_SOURCE,
  embeddableSecurityHeaders,
  NOT_EMBEDDABLE_SOURCE,
  staticSecurityHeaders,
} from './lib/security-headers.ts';

const production = process.env.NODE_ENV === 'production';

/*
 * One web image for every address: it uses /api and /ws on its own origin
 * (see lib/endpoints.ts). A production build that bakes in localhost would
 * work on the build machine only, so it is refused here, at build time.
 */
const local = production ? localEndpoints(process.env) : [];
if (local.length > 0) {
  throw new Error(
    `Refusing a production build that points at this machine: ${local.join(', ')}. ` +
      "Leave them unset to use /api and /ws on the app's own origin.",
  );
}

/** The API in development, which the edge proxy stands in for elsewhere. */
const DEV_API = process.env.DEV_API_ORIGIN ?? 'http://localhost:4000';

/*
 * Addresses a browser or a search engine asks for without being told:
 * the old-style icon names, which a page's own icon links supersede but
 * which still get asked for (and a 404 on them shows in Search Console).
 */
const OLD_STYLE_ICONS = [
  { source: '/favicon.ico', destination: '/icons/icon-192.png' },
  { source: '/apple-touch-icon.png', destination: '/icons/apple-touch-icon.png' },
  { source: '/apple-touch-icon-precomposed.png', destination: '/icons/apple-touch-icon.png' },
];

/** Pages people guess at, sent to the page that has what they were after. */
const GUESSED_PAGES: readonly (readonly [string, string])[] = [
  ['/changelog', '/whats-new'],
  ['/release-notes', '/whats-new'],
  ['/features', '/how-it-works'],
  ['/docs', '/how-it-works'],
  ['/about', '/how-it-works'],
  // The course pages, gone with the course features: links to them land somewhere useful.
  ['/for-courses', '/'],
  ['/courses', '/workspaces'],
  ['/courses/:path*', '/workspaces'],
];

/** Pages whose URL carries a single-use token. */
const TOKEN_PAGES = [
  '/reset-password',
  '/verify-email',
  '/signup',
  '/not-me',
  '/change-email',
  '/release-notes',
  '/changelog',
  '/r',
  '/d',
  '/f',
  // A proof of work page's address is its owner's to share; the page asks
  // search engines itself whether to list it (see app/proof/[slug]).
  '/proof',
  // An organization's public record (O6): its address is the owner's to share.
  '/record',
];

/** Pages whose address is a secret someone shared on purpose: never for search engines. */
const UNLISTED_PAGES = [
  '/release-notes/:path*',
  '/changelog/:path*',
  '/r/:path*',
  '/d/:path*',
  '/f/:path*',
  '/record/:path*',
];

const config: NextConfig = {
  /*
   * Each deploy is its own deployment (the build's name, see
   * lib/build-version.ts), so a tab left open across a deploy loads the
   * next page in full instead of asking for files the new build dropped.
   */
  deploymentId: deploymentIdOf(process.env.NEXT_PUBLIC_BUILD_ID),
  /*
   * Metadata in the <head> for everyone, not streamed into the body after
   * the page: link previews, audits and readers that look only at the head
   * all find the description. Ours is resolved in no time (layout.tsx), so
   * holding the first byte for it costs nothing.
   */
  htmlLimitedBots: /.*/,
  // Only the icons a page imports are compiled, not the whole set.
  experimental: { optimizePackageImports: ['@phosphor-icons/react'] },
  /*
   * Dev and production builds write to different directories.
   *
   * They shared `.next` by default, so running `bun --filter '@robis/web'
   * build` while the dev server was up replaced the chunks that server had
   * already loaded. The next request died with `Cannot find module
   * './539.js'` from `webpack-runtime.js`, which reads like a corrupted
   * install and is really just two processes writing to one directory.
   *
   * `bun run dev:web` sets `NEXT_DIST_DIR=.next-dev`, so a build can run at
   * any time without touching what dev is serving.
   */
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  /*
   * The container image sets `NEXT_OUTPUT=standalone`: a self-contained
   * server with only the files it imports, traced from the repository root
   * because Bun hoists the workspace's packages there. Local builds and
   * `next start` are unchanged.
   */
  ...(process.env.NEXT_OUTPUT === 'standalone'
    ? {
        output: 'standalone' as const,
        outputFileTracingRoot: fileURLToPath(new URL('..', import.meta.url)),
        // Share cards read their two font files at request time (features/share-card).
        outputFileTracingIncludes: { '/**': ['./assets/fonts/*.ttf'] },
      }
    : {}),
  reactStrictMode: true,
  /*
   * Images are served as they are: the landing's screenshots are committed
   * as WebP at their display size (stage 4, item 34), so Next never loads an
   * image library and the web image carries none.
   */
  images: { unoptimized: true },
  // The workspace packages ship TypeScript source rather than build output, so
  // Next has to compile them alongside the app.
  transpilePackages: ['@robis/shared'],
  /*
   * The dev-mode build indicator is a floating badge in the bottom-left
   * corner. It is useful while developing and it also lands in the middle of
   * every screenshot the capture script takes against the dev server, where
   * it reads as a rendering bug rather than as tooling.
   */
  devIndicators: false,
  // No `X-Powered-By: Next.js` on every response (flagged by the ZAP baseline
  // scan, E3): it tells a visitor nothing they need and a scanner what to try.
  poweredByHeader: false,
  /*
   * Every response gets the fixed security headers (the per-page
   * Content-Security-Policy comes from `middleware.ts`).
   *
   * The reset, verification and sign-up pages carry a single-use token in
   * the URL. `no-referrer` stops a link clicked on the page from handing
   * that URL, token and all, to whatever site it leads to; `no-store` stops
   * a shared or browser cache keeping a copy of a page whose whole point is
   * that it works once.
   */
  /*
   * In development there is no edge proxy, so /api is forwarded to the API
   * here. The gateway is reached directly (`bun run dev:web` sets its
   * address), since a rewrite does not carry a WebSocket.
   */
  async rewrites() {
    return [
      ...OLD_STYLE_ICONS,
      ...(production ? [] : [{ source: '/api/:path*', destination: `${DEV_API}/:path*` }]),
    ];
  },

  async redirects() {
    return GUESSED_PAGES.map(([source, destination]) => ({ source, destination, permanent: true }));
  },

  async headers() {
    const tokenPage = [
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'Cache-Control', value: 'no-store' },
    ];
    // The bare path and anything under it, so a future sub-route keeps the
    // same protection. Query strings are covered either way. Listed after
    // the site-wide rule, so their Referrer-Policy is the one that wins.
    // Every page refuses to be framed, but the What’s new widget, which
    // other sites embed (see lib/security-headers.ts).
    return [
      {
        source: NOT_EMBEDDABLE_SOURCE,
        headers: staticSecurityHeaders(process.env.NODE_ENV === 'production'),
      },
      {
        source: EMBEDDABLE_SOURCE,
        headers: embeddableSecurityHeaders(process.env.NODE_ENV === 'production'),
      },
      ...TOKEN_PAGES.flatMap((path) => [
        { source: path, headers: tokenPage },
        { source: `${path}/:path*`, headers: tokenPage },
      ]),
      ...UNLISTED_PAGES.map((source) => ({
        source,
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      })),
      // A shared document is one reader's copy: no shared cache keeps it, so
      // turning the link off ends it at once.
      { source: '/d/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] },
      // So is the public record: turning it off ends the address at once.
      {
        source: '/record/:path*',
        headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
      },
    ];
  },
};

export default config;
