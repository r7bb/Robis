/**
 * The pages of the public website that share one frame (`site-frame.tsx`):
 * the header and footer are drawn once around them and stay put as a
 * visitor moves between them, so only the middle of the page changes.
 *
 * The ways in (sign in, sign up, try it, the intro) are not here: they
 * are one screen each, set as a door of their own.
 */
export const SITE_PAGES: readonly string[] = [
  '/',
  '/how-it-works',
  '/for-courses',
  '/whats-new',
  '/download',
  '/status',
  '/accessibility',
  '/privacy',
  '/terms',
];

/** Whether a path is one of the site's pages, with or without a trailing slash. */
export function isSitePage(path: string | null): boolean {
  if (path === null) return false;
  const bare = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
  return SITE_PAGES.includes(bare);
}

/** The header link marked as the page you are on: the page itself, if the header lists it. */
export function currentLink(path: string | null): string | undefined {
  return isSitePage(path) && path !== null ? path.replace(/(.)\/$/, '$1') : undefined;
}
