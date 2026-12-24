/**
 * The address a visitor asked for, as the not-found page shows it: the
 * path alone, with a long one cut in the middle so both its start and the
 * part that went wrong at its end stay readable.
 */

/** Longer than this, the middle gives way to an ellipsis. */
export const LOST_PATH_MAX = 48;

export function lostPath(pathname: string | null | undefined): string {
  const path = (pathname ?? '').trim() || '/';
  if (path.length <= LOST_PATH_MAX) return path;
  const keep = LOST_PATH_MAX - 1;
  const head = Math.ceil(keep / 2);
  const tail = keep - head;
  return `${path.slice(0, head)}…${path.slice(path.length - tail)}`;
}

/** Where a lost visitor most likely meant to go, in the order they are offered. */
export const LOST_WAYS = [
  { label: 'The landing', href: '/' },
  { label: 'How it works', href: '/how-it-works' },
  { label: "What's new", href: '/whats-new' },
  { label: 'Try it for a day', href: '/try' },
] as const;
