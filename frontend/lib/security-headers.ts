/**
 * Security headers for the web app (stage 1, item 5).
 *
 * Kept as plain functions with no Next imports, so the middleware, the
 * Next config and the tests all read the same policy.
 */

export type PolicyOptions = {
  /** Fresh per response; only scripts carrying it, or loaded by one, run. */
  nonce: string;
  /** React needs `eval` in development to rebuild server error stacks. */
  dev: boolean;
  /** Where the app fetches from and opens sockets to, besides itself. */
  connectOrigins: readonly string[];
  /** Where pictures come from besides itself: avatars and attachments. */
  imageOrigins: readonly string[];
};

/**
 * A strict policy: scripts by nonce with `strict-dynamic`, so an injected
 * `<script>` or `onclick` does not run, and nothing frames the app.
 *
 * Styles allow inline: the server-rendered HTML carries `style` attributes
 * (72 on the landing, for its motion), and a style cannot
 * run code. The landing's WebGL needs nothing beyond `'self'`: shaders are
 * compiled from strings by the GPU API, which CSP does not govern.
 */
export function contentSecurityPolicy(options: PolicyOptions): string {
  const { nonce, dev, connectOrigins, imageOrigins } = options;
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      // The camera's face tracker is WebAssembly (lib/face/tracker.ts). This
      // lets a script compile it and nothing more: eval and its kin stay off.
      "'wasm-unsafe-eval'",
      ...(dev ? ["'unsafe-eval'"] : []),
    ],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:', ...imageOrigins],
    'media-src': ["'self'", 'blob:'],
    'font-src': ["'self'"],
    // Development adds the dev server's own reload socket.
    'connect-src': ["'self'", ...connectOrigins, ...(dev ? ['ws:', 'wss:'] : [])],
    'worker-src': ["'self'"],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${[...new Set(values)].join(' ')}`)
    .join('; ');
}

/** Two years, the usual long setting; never preloaded from here. */
const HSTS_MAX_AGE_S = 2 * 365 * 24 * 60 * 60;

/**
 * The headers that do not change per response, for every path.
 *
 * The camera is allowed for this origin only (the welcome screen takes a
 * picture), as are the microphone and sharing a screen (voice notes and
 * huddles); every other powerful feature is off, for the app and for
 * anything it embeds. HSTS only in production: over plain HTTP in
 * development a browser ignores it anyway, and it should not be pinned to
 * localhost by accident. This host only, without `includeSubDomains`:
 * nothing here knows that every subdomain of the deployed domain serves
 * HTTPS, and a wrong guess locks browsers out of one for the whole max-age.
 */
export function staticSecurityHeaders(production: boolean): { key: string; value: string }[] {
  return [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    // For browsers too old for frame-ancestors.
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    // Nothing here is for another site to embed (E3): no email or page
    // elsewhere loads these files, so a browser refuses to hand them over.
    { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
    // Cross-origin isolation (E3): every page loads only this origin's
    // files (fonts are self-hosted, pictures stored here), so it costs
    // nothing, and another window can neither embed a page's resources
    // nor hold a handle on it.
    { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    // The camera, the microphone (voice notes and huddles) and sharing a
    // screen (huddles) on this origin only, and still only once the person
    // allows them; nothing else powerful.
    {
      key: 'Permissions-Policy',
      value:
        'camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), hid=(), display-capture=(self), browsing-topics=()',
    },
    ...(production
      ? [
          {
            key: 'Strict-Transport-Security',
            value: `max-age=${HSTS_MAX_AGE_S}`,
          },
        ]
      : []),
  ];
}

/**
 * The one kind of page another site may frame: a workspace's What’s new
 * widget, `/changelog/<token>/widget`. It is plain HTML with no scripts,
 * cookies or pictures, so the policy for it allows nothing but its own
 * inline styles, and any site may show it.
 */
const WIDGET_TOKEN = '[A-Za-z0-9_-]{43}';
const EMBEDDABLE_PAGE = new RegExp(`^/changelog/${WIDGET_TOKEN}/widget$`);

/*
 * The two sources below split every path between them, with the same token
 * shape as the middleware: a widget path with any other token keeps the
 * site's headers, framing refused, like every other page.
 */
/** Every path but the widget's, as Next's `headers()` matches a source. */
export const NOT_EMBEDDABLE_SOURCE = `/:path((?!changelog/${WIDGET_TOKEN}/widget$).*)`;
/** The widget's path, as Next's `headers()` matches a source. */
export const EMBEDDABLE_SOURCE = `/changelog/:token(${WIDGET_TOKEN})/widget`;

/** Whether a page may be framed by other sites. */
export function isEmbeddablePath(pathname: string): boolean {
  return EMBEDDABLE_PAGE.test(pathname);
}

/** The widget's policy: no scripts, no requests, its own styles, framed by anyone. */
export function embeddableContentSecurityPolicy(): string {
  return [
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    "base-uri 'none'",
    "form-action 'none'",
    'frame-ancestors *',
  ].join('; ');
}

/**
 * The fixed headers for the widget: those of every page, less the refusal
 * to be framed, and with its document free to load inside another site.
 */
export function embeddableSecurityHeaders(production: boolean): { key: string; value: string }[] {
  return staticSecurityHeaders(production)
    .filter((header) => header.key !== 'X-Frame-Options')
    .map((header) =>
      header.key === 'Cross-Origin-Resource-Policy' ? { ...header, value: 'cross-origin' } : header,
    );
}

/** The origin of a URL, or null if it is not one. `ws:` stays `ws:`. */
export function originOf(url: string): string | null {
  try {
    const { protocol, host } = new URL(url);
    return host ? `${protocol}//${host}` : null;
  } catch {
    return null;
  }
}
