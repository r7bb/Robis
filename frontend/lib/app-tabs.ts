/**
 * The phone's five screens and its tab bar: which screen an address is,
 * where each lives, which sits beside which as a finger swipes, and the
 * numbers on the badges.
 */

/** The screens, in the order they sit side by side. */
export const APP_TABS = ['feed', 'boards', 'chat', 'inbox', 'search'] as const;
export type AppTab = (typeof APP_TABS)[number];

/** The most a badge spells out; past it, "99+". */
const BADGE_MAX = 99;

/** Where a screen lives; Boards is the workspace's own address. */
export function tabHref(tab: AppTab, workspaceId: string): string {
  const root = `/workspaces/${workspaceId}`;
  return tab === 'boards' ? root : `${root}/${tab}`;
}

export function tabAt(pathname: string, workspaceId: string): AppTab | null {
  const root = `/workspaces/${workspaceId}`;
  if (pathname === root || pathname.startsWith(`${root}/projects/`)) return 'boards';
  for (const tab of APP_TABS) {
    if (tab === 'boards') continue;
    const href = `${root}/${tab}`;
    if (pathname === href || pathname.startsWith(`${href}/`)) return tab;
  }
  return null;
}

/** The screen beside `tab` that way, or null past either end. */
export function tabBeside(tab: AppTab, way: 'next' | 'previous'): AppTab | null {
  const index = APP_TABS.indexOf(tab) + (way === 'next' ? 1 : -1);
  return APP_TABS[index] ?? null;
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
