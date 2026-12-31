/**
 * What the workspace sidebar lists besides a person's own lists
 * (Favourites, Starred, Boards and Docs), and what the More page lists.
 * No React here.
 *
 * The rail is short on purpose. At the top, the main pages people open
 * every day, Feed, Chat, Direct messages (where they are on), Calendar,
 * Meetings and Spaces: always shown, never folded, each with its mark.
 * Below a person's own lists, one More row. It opens a page of its own
 * that lists everything else under two headings: Plan, what the team
 * means to do and who does it (Seats), and Know, what has happened. Activity is a tab inside
 * Insights, so it has no place of its own; Automations, People and Trash
 * are in the workspace's settings, opened from its name, and so is the
 * theme.
 */

import type { MessageKey } from './i18n/messages/en.ts';

export type SidebarLink = {
  /** Under the workspace. */
  path: string;
  label: MessageKey;
  /** Shown only to those who may open it, or only where it is turned on. */
  only?: 'contribution' | 'direct' | 'checkins' | 'seats';
};

/** A page on More: its name, and one plain sentence on what it is for. */
export type MoreLink = SidebarLink & { about: MessageKey };

/** The everyday pages, in the rail's order: no heading, never folded. */
export const MAIN_LINKS: readonly SidebarLink[] = [
  { path: 'feed', label: 'nav.feed' },
  { path: 'chat', label: 'nav.chat' },
  { path: 'direct', label: 'nav.direct', only: 'direct' },
  // A view inside Meetings, given its own row: the old /calendar redirects here.
  { path: 'meetings/calendar', label: 'nav.calendar' },
  { path: 'meetings', label: 'nav.meetings' },
  { path: 'spaces', label: 'nav.spaces' },
];

/** The rail's last row, under the boards and docs: the page that lists the rest. */
export const MORE_LINK: SidebarLink = { path: 'more', label: 'nav.more' };

export type MoreSection = { id: 'plan' | 'know'; name: MessageKey; links: readonly MoreLink[] };

/** The More page, in its order: Plan, then Know. */
export const MORE_SECTIONS: readonly MoreSection[] = [
  {
    id: 'plan',
    name: 'sidebar.group.plan',
    links: [
      { path: 'initiatives', label: 'nav.initiatives', about: 'more.about.initiatives' },
      { path: 'releases', label: 'nav.releases', about: 'more.about.releases' },
      { path: 'customers', label: 'nav.customers', about: 'more.about.customers' },
      { path: 'decisions', label: 'nav.decisions', about: 'more.about.decisions' },
      { path: 'risks', label: 'nav.risks', about: 'more.about.risks' },
      { path: 'surveys', label: 'nav.surveys', about: 'more.about.surveys' },
      // Where organization mode offers seats (`seatsAvailable`, O8).
      { path: 'seats', label: 'nav.seats', about: 'more.about.seats', only: 'seats' },
      { path: 'signals', label: 'nav.signals', about: 'more.about.signals' },
      { path: 'plan', label: 'nav.plan', about: 'more.about.plan' },
    ],
  },
  {
    id: 'know',
    name: 'sidebar.group.know',
    links: [
      { path: 'insights', label: 'nav.insights', about: 'more.about.insights' },
      { path: 'saved', label: 'nav.saved', about: 'more.about.saved' },
      { path: 'dashboards', label: 'nav.dashboards', about: 'more.about.dashboards' },
      {
        path: 'contribution',
        label: 'nav.contribution',
        about: 'more.about.contribution',
        only: 'contribution',
      },
      { path: 'checkins', label: 'nav.checkins', about: 'more.about.checkins', only: 'checkins' },
    ],
  },
];

/** What a person may open, and what is on where they are: decides the links with `only`. */
export type Allowed = Record<NonNullable<SidebarLink['only']>, boolean>;

/** The links of a list a person sees, given what they may open and what is on. */
function shownTo<T extends SidebarLink>(links: readonly T[], allowed: Allowed): readonly T[] {
  return links.filter((link) => !link.only || allowed[link.only]);
}

/** The main pages a person sees at the top of the rail. */
export function mainLinksFor(allowed: Allowed): readonly SidebarLink[] {
  return shownTo(MAIN_LINKS, allowed);
}

/** The pages a person sees under one heading of More. */
export function moreLinksFor(section: MoreSection['id'], allowed: Allowed): readonly MoreLink[] {
  const links = MORE_SECTIONS.find((each) => each.id === section)?.links ?? [];
  return shownTo(links, allowed);
}

/** Whether the page at `pathname` is this link's, or a page inside it. */
export function isAt(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The main page the page at `pathname` belongs to, so its row is marked:
 * the longest path that holds it, so the calendar marks Calendar, not
 * Meetings. Null on a page that is not one of them.
 */
export function mainLinkAt(pathname: string, workspaceId: string): string | null {
  const base = `/workspaces/${workspaceId}`;
  const holding = MAIN_LINKS.filter((link) => isAt(pathname, `${base}/${link.path}`));
  const longest = holding.reduce<SidebarLink | null>(
    (best, link) => (best && best.path.length >= link.path.length ? best : link),
    null,
  );
  return longest?.path ?? null;
}

/** Whether the page at `pathname` is More or one it lists, so the More row is marked. */
export function isMoreAt(pathname: string, workspaceId: string): boolean {
  const base = `/workspaces/${workspaceId}`;
  const paths = [MORE_LINK, ...MORE_SECTIONS.flatMap((section) => section.links)];
  return paths.some((link) => isAt(pathname, `${base}/${link.path}`));
}
