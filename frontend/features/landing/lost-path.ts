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
  { label: 'What’s new', href: '/whats-new' },
  { label: 'Try it for a day', href: '/try' },
] as const;

/** The public pages a mistyped address may have meant (`nearestPage`). */
export const NEAR_PAGES = [
  { label: 'How it works', href: '/how-it-works' },
  { label: 'For course teams', href: '/for-courses' },
  { label: 'What’s new', href: '/whats-new' },
  { label: 'Try it for a day', href: '/try' },
  { label: 'Download', href: '/download' },
  { label: 'Get started', href: '/start' },
  { label: 'Sign in', href: '/login' },
  { label: 'Status', href: '/status' },
  { label: 'Accessibility', href: '/accessibility' },
  { label: 'Privacy', href: '/privacy' },
  { label: 'Terms', href: '/terms' },
] as const;

type NearPage = (typeof NEAR_PAGES)[number];

/** Letters and digits only, lowercase: `What's-New` and `whatsnew` read the same. */
const bare = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/** How many single letters must be added, dropped, changed or swapped to turn one into the other. */
function slips(a: string, b: string): number {
  const width = b.length + 1;
  const grid = new Array<number>((a.length + 1) * width).fill(0);
  const at = (i: number, j: number) => grid[i * width + j] ?? 0;
  for (let i = 0; i <= a.length; i++) {
    for (let j = 0; j <= b.length; j++) {
      if (i === 0 || j === 0) {
        grid[i * width + j] = i + j;
        continue;
      }
      const change = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + change);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, at(i - 2, j - 2) + 1);
      }
      grid[i * width + j] = best;
    }
  }
  return at(a.length, b.length);
}

/** One slip for every four letters, and at least one: `tri` is `try`, `pricing` is not `privacy`. */
const slipsAllowed = (word: string) => Math.max(1, Math.floor(word.length / 4));

/**
 * The page a missing address most likely meant, from the first part of its
 * path, or null when it is not close to any: `/whatsnew` and
 * `/whats-new/an-old-entry` both mean What's new.
 */
export function nearestPage(pathname: string | null | undefined): NearPage | null {
  const first = bare((pathname ?? '').split('/').find(Boolean) ?? '');
  if (first.length < 2) return null;
  let nearest: NearPage | null = null;
  let fewest = slipsAllowed(first) + 1;
  for (const page of NEAR_PAGES) {
    const count = slips(first, bare(page.href));
    if (count < fewest) {
      nearest = page;
      fewest = count;
    }
  }
  return nearest;
}

/** `/workspaces/<id>/<anything more>`, the id read in any case. */
const IN_WORKSPACE =
  /^\/workspaces\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/[^/]/i;

/**
 * The home of the workspace a missing address sits inside, so someone who
 * followed a dead link in their own work can go straight back to it; null
 * for the workspace's own address and anything outside a workspace.
 */
export function workspaceHome(pathname: string | null | undefined): string | null {
  const id = IN_WORKSPACE.exec(pathname ?? '')?.[1];
  return id ? `/workspaces/${id.toLowerCase()}` : null;
}
