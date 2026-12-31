/**
 * Pages that sit side by side under one heading, as tabs: the workspace's
 * settings (General, Access, Features, People, Automations, Trash), Meetings and its
 * Calendar, Seats and its yearly dates, and Insights and its Activity. Each tab is its own address, so
 * a link or a bookmark opens the one meant. No React here.
 */

import { can, type Role } from '@robis/shared';
import type { MessageKey } from './i18n/messages/en.ts';
import { settingsPagesFor } from './settings-pages.ts';

export type PageTab = {
  /** Under the workspace, or the page's own root; empty for the root itself. */
  path: string;
  label: MessageKey;
};

/**
 * The workspace's settings, as this role sees them: General, Access and
 * Features each only for someone who may change something there
 * (settings-pages.ts), People and Automations for everyone (each page says
 * what a member may do), Trash for whoever may delete issues.
 */
export function settingsTabs(role: Role | undefined): readonly PageTab[] {
  if (!role) return [];
  return [
    ...settingsPagesFor(role).map((page) => ({ path: page.path, label: page.label })),
    { path: 'people', label: 'nav.people' },
    { path: 'automations', label: 'nav.automations' },
    ...(can(role, 'issue:delete') ? [{ path: 'trash', label: 'nav.trash' as const }] : []),
  ];
}

/** Meetings as a list, or as the week. */
export const MEETINGS_VIEWS: readonly PageTab[] = [
  { path: 'meetings', label: 'meetings.view.list' },
  { path: 'meetings/calendar', label: 'nav.calendar' },
];

/**
 * The roles the group fills, the yearly dates that land on them (O7), the
 * register of interests, written resolutions, the skills matrix, the
 * register of board committees, the register of delegated authority, the money kept by seat (reimbursements, the dues record and the term budget
 * they are held against), the members' records (attendance and service
 * hours), and the sign-up sheets that feed the service hours.
 */
export const SEATS_TABS: readonly PageTab[] = [
  { path: 'seats', label: 'nav.seats' },
  { path: 'seats/dates', label: 'nav.orgDates' },
  { path: 'seats/interests', label: 'nav.interests' },
  { path: 'seats/resolutions', label: 'nav.resolutions' },
  { path: 'seats/skills', label: 'nav.skills' },
  { path: 'seats/committees', label: 'nav.committees' },
  { path: 'seats/delegations', label: 'nav.delegations' },
  { path: 'seats/reimbursements', label: 'nav.reimbursements' },
  { path: 'seats/dues', label: 'nav.dues' },
  { path: 'seats/budget', label: 'nav.budget' },
  { path: 'seats/attendance', label: 'nav.attendance' },
  { path: 'seats/service-hours', label: 'nav.serviceHours' },
  { path: 'seats/signups', label: 'nav.signups' },
];

/** Insights' figures, and what has changed across the workspace. */
export const INSIGHTS_TABS: readonly PageTab[] = [
  { path: 'insights', label: 'insights.tab.overview' },
  { path: 'insights/activity', label: 'nav.activity' },
];

/** A tab's address under `root`: the root itself for a tab with no path of its own. */
export function pageTabHref(root: string, tab: PageTab): string {
  return tab.path ? `${root}/${tab.path}` : root;
}

/** The tab for the page at `pathname`: its own address, or none. */
export function tabFor(
  tabs: readonly PageTab[],
  pathname: string,
  root: string,
): PageTab | undefined {
  return tabs.find((tab) => pathname === pageTabHref(root, tab));
}

/**
 * The address a page moved from now goes to, keeping what was asked of it
 * (`?week=`, a filter): Calendar into Meetings, Activity into Insights.
 */
export function movedPageHref(
  workspaceId: string,
  to: 'meetings/calendar' | 'insights/activity',
  search: Record<string, string | string[] | undefined>,
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    for (const one of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      params.append(key, one);
    }
  }
  const query = params.toString();
  return `/workspaces/${workspaceId}/${to}${query ? `?${query}` : ''}`;
}

/** Room left beside a tab brought into view, so it does not sit hard against the edge. */
const TAB_ROOM_PX = 24;

/**
 * Where a sideways-scrolling row of tabs should scroll to so the tab
 * showing is in view, with a little room beside it; null when it already
 * is. Positions are in the row's own pixels, as `offsetLeft` gives them.
 */
export function scrollToShowTab(
  row: { scrollLeft: number; width: number },
  tab: { left: number; width: number },
): number | null {
  const right = tab.left + tab.width;
  if (tab.left >= row.scrollLeft && right <= row.scrollLeft + row.width) return null;
  const target =
    tab.left < row.scrollLeft ? tab.left - TAB_ROOM_PX : right - row.width + TAB_ROOM_PX;
  return Math.max(0, target);
}
