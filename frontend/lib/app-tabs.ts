/**
 * The phone's five screens and its tab bar: which screen an address is,
 * where each lives, which sits beside which as a finger swipes, and the
 * numbers on the badges.
 */

import type { MessageKey } from './i18n/messages/en.ts';

/** The screens, in the order they sit side by side. */
export const APP_TABS = ['feed', 'boards', 'chat', 'inbox', 'search'] as const;
export type AppTab = (typeof APP_TABS)[number];

/**
 * Each screen's name, on its tab and wherever the tabs are listed, as a
 * message key: the reader's language names it, as the sidebar does.
 */
export const TAB_NAMES: Record<AppTab, MessageKey> = {
  feed: 'nav.feed',
  boards: 'nav.boards',
  chat: 'nav.chat',
  inbox: 'nav.inbox',
  search: 'nav.search',
};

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

/**
 * What tapping `tab` does, as tab bars in apps behave: another screen is
 * gone to; the screen already showing goes back to its top; and from a
 * page deeper in it (a saved search) back to the screen itself. Boards
 * opens the last board, so on any board it is the screen showing.
 * Search, tapped again where it is, goes to its box, ready to type.
 */
export function tabTap(pathname: string, tab: AppTab, workspaceId: string): 'go' | 'top' | 'find' {
  // The Boards tab opens the board you were on, so on any board you are already there.
  const here =
    tab === 'boards'
      ? tabAt(pathname, workspaceId) === 'boards'
      : pathname === tabHref(tab, workspaceId);
  if (!here) return 'go';
  return tab === 'search' ? 'find' : 'top';
}

/** The screen beside `tab` that way, or null past either end. */
export function tabBeside(
  tab: AppTab,
  way: 'next' | 'previous',
  order: readonly AppTab[] = APP_TABS,
): AppTab | null {
  const index = order.indexOf(tab) + (way === 'next' ? 1 : -1);
  return order[index] ?? null;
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
