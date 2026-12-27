/**
 * Pages that sit side by side under one heading, as tabs: the workspace's
 * settings (General, People, Automations, Trash), Meetings and its
 * Calendar, and Insights and its Activity. Each tab is its own address, so
 * a link or a bookmark opens the one meant. No React here.
 */

import { can, type Permission, type Role } from '@robis/shared';
import type { MessageKey } from './i18n/messages/en.ts';

export type PageTab = {
  /** Under the workspace. */
  path: string;
  label: MessageKey;
};

/** The switches a General tab holds, each for those who may change it (the settings page). */
const GENERAL_SETTINGS_PERMISSIONS: readonly Permission[] = [
  'workspace:update',
  'story:configure',
  'direct:configure',
  'direct:reports',
  'workspace:export',
];

/**
 * The workspace's settings, as this role sees them: General only for
 * someone who may change something there, People and Automations for
 * everyone (each page says what a member may do), Trash for whoever may
 * delete issues.
 */
export function settingsTabs(role: Role | undefined): readonly PageTab[] {
  if (!role) return [];
  const general = GENERAL_SETTINGS_PERMISSIONS.some((permission) => can(role, permission));
  return [
    ...(general ? [{ path: 'settings', label: 'settings.general' as const }] : []),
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

/** Insights' figures, and what has changed across the workspace. */
export const INSIGHTS_TABS: readonly PageTab[] = [
  { path: 'insights', label: 'insights.tab.overview' },
  { path: 'insights/activity', label: 'nav.activity' },
];

/** The tab for the page at `pathname`: its own address, or none. */
export function tabFor(
  tabs: readonly PageTab[],
  pathname: string,
  workspaceId: string,
): PageTab | undefined {
  return tabs.find((tab) => pathname === `/workspaces/${workspaceId}/${tab.path}`);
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
