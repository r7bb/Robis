/**
 * What the workspace sidebar lists besides a person's own lists
 * (Favourites, Boards and Docs). No React here.
 *
 * First the main pages, the ones people open every day: always shown, at
 * the top of the rail, never folded, so the feed and the talk are one
 * click away. Then, below the person's lists, the rest in two folding
 * groups: Plan, what the team means to do, and Know, what has happened.
 * Calendar is a view inside Meetings and Activity a tab inside Insights,
 * so neither has a row; Automations, People and Trash are in the
 * workspace's settings, opened from its name.
 */

import type { SidebarGroup } from '@robis/shared';
import type { MessageKey } from './i18n/messages/en.ts';

export type SidebarLink = {
  /** Under the workspace. */
  path: string;
  label: MessageKey;
  /** Shown only to those who may open it, or only where it is turned on. */
  only?: 'contribution' | 'direct' | 'checkins' | 'observer';
};

/** The everyday pages, in the rail's order: no heading, never folded. */
export const MAIN_LINKS: readonly SidebarLink[] = [
  { path: 'feed', label: 'nav.feed' },
  { path: 'chat', label: 'nav.chat' },
  { path: 'direct', label: 'nav.direct', only: 'direct' },
  { path: 'meetings', label: 'nav.meetings' },
  { path: 'spaces', label: 'nav.spaces' },
];

export const SIDEBAR_GROUP_LINKS: Record<SidebarGroup, readonly SidebarLink[]> = {
  plan: [
    { path: 'initiatives', label: 'nav.initiatives' },
    { path: 'releases', label: 'nav.releases' },
    { path: 'customers', label: 'nav.customers' },
    { path: 'decisions', label: 'nav.decisions' },
    { path: 'signals', label: 'nav.signals' },
    { path: 'plan', label: 'nav.plan' },
  ],
  know: [
    { path: 'insights', label: 'nav.insights' },
    { path: 'saved', label: 'nav.saved' },
    { path: 'dashboards', label: 'nav.dashboards' },
    { path: 'contribution', label: 'nav.contribution', only: 'contribution' },
    { path: 'checkins', label: 'nav.checkins', only: 'checkins' },
    { path: 'observer', label: 'nav.observer', only: 'observer' },
  ],
};

/** What a person may open, and what is on where they are: decides the links with `only`. */
export type Allowed = Record<NonNullable<SidebarLink['only']>, boolean>;

export const SIDEBAR_GROUP_NAMES: Record<SidebarGroup, MessageKey> = {
  plan: 'sidebar.group.plan',
  know: 'sidebar.group.know',
};

/** The links of a list a person sees, given what they may open and what is on. */
function shownTo(links: readonly SidebarLink[], allowed: Allowed): readonly SidebarLink[] {
  return links.filter((link) => !link.only || allowed[link.only]);
}

/** The main pages a person sees at the top of the rail. */
export function mainLinksFor(allowed: Allowed): readonly SidebarLink[] {
  return shownTo(MAIN_LINKS, allowed);
}

/** The links a person sees in a group, given what they may open and what is on. */
export function linksFor(group: SidebarGroup, allowed: Allowed): readonly SidebarLink[] {
  return shownTo(SIDEBAR_GROUP_LINKS[group], allowed);
}

/** Whether the page at `pathname` is this link's, or a page inside it. */
export function isAt(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The group holding the page at `pathname`, so a folded group can say you
 * are inside it; null for a main page, which is always in sight.
 */
export function groupAt(pathname: string, workspaceId: string): SidebarGroup | null {
  const base = `/workspaces/${workspaceId}`;
  for (const [group, links] of Object.entries(SIDEBAR_GROUP_LINKS) as [
    SidebarGroup,
    readonly SidebarLink[],
  ][]) {
    if (links.some((link) => isAt(pathname, `${base}/${link.path}`))) return group;
  }
  return null;
}

/**
 * The rows the rail shows outside a person's own lists (favourites, boards
 * and docs): the main pages, always; then each group's heading, and its
 * links while it is open. Hidden groups show nothing.
 */
export function navRows(
  open: readonly SidebarGroup[],
  hidden: readonly SidebarGroup[],
  allowed: Allowed,
): number {
  return (Object.keys(SIDEBAR_GROUP_LINKS) as SidebarGroup[])
    .filter((group) => !hidden.includes(group))
    .reduce(
      (rows, group) => rows + 1 + (open.includes(group) ? linksFor(group, allowed).length : 0),
      mainLinksFor(allowed).length,
    );
}
