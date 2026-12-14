/**
 * The phone's tab bar: which of its pages is the current one, and the
 * numbers on its badges. Chat and Inbox open over the page, so they are
 * never "current" by address.
 */

export type AppTab = 'feed' | 'boards' | 'search';

/** The most a badge spells out; past it, "99+". */
const BADGE_MAX = 99;

export function tabAt(pathname: string, workspaceId: string): AppTab | null {
  const root = `/workspaces/${workspaceId}`;
  if (pathname === root || pathname.startsWith(`${root}/projects/`)) return 'boards';
  for (const tab of ['feed', 'search'] as const) {
    const href = `${root}/${tab}`;
    if (pathname === href || pathname.startsWith(`${href}/`)) return tab;
  }
  return null;
}

export function badgeText(count: number): string | null {
  if (count <= 0) return null;
  return count > BADGE_MAX ? `${BADGE_MAX}+` : String(count);
}

/** Messages waiting across every room. */
export function chatWaiting(unread: ReadonlyMap<string, number>): number {
  let total = 0;
  for (const count of unread.values()) total += count;
  return total;
}
