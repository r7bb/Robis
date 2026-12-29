/**
 * The workspace's settings, split over pages rather than one long scroll:
 * General (how it looks, its days and the export), Access (who signs in
 * how, and what can be seen from outside, the public record among it) and
 * Features (the parts a team turns on, and how each works, the Social
 * extras pack and usage counts among them). Each page is its own address, a tab beside People,
 * Automations and the Trash. No React here: the sections' parts are in
 * features/workspace/settings-sections.tsx.
 */

import { can, type Permission, type Role } from '@robis/shared';
import type { MessageKey } from './i18n/messages/en.ts';

export type SettingsSectionId =
  | 'days-off'
  | 'resolve-targets'
  | 'exports'
  | 'two-factor'
  | 'document-links'
  | 'private-boards'
  | 'assist'
  | 'checkins'
  | 'social-extras'
  | 'stories'
  | 'direct'
  | 'reports'
  | 'course'
  | 'organization'
  | 'proof'
  | 'usage-counts'
  | 'public-record';

export type SettingsPageId = 'general' | 'access' | 'features';

type SettingsSection = { id: SettingsSectionId; permission: Permission };

export type SettingsPage = {
  id: SettingsPageId;
  /** Under the workspace. */
  path: string;
  /** The tab's name. */
  label: MessageKey;
  /** The page's heading, and the browser tab's name. */
  title: MessageKey;
  lead: MessageKey;
  /** In the order they are read. */
  sections: readonly SettingsSection[];
};

export const SETTINGS_PAGES: readonly SettingsPage[] = [
  {
    id: 'general',
    path: 'settings',
    label: 'settings.general',
    title: 'settings.title',
    lead: 'settings.lead',
    sections: [
      { id: 'days-off', permission: 'workspace:update' },
      { id: 'resolve-targets', permission: 'workspace:update' },
      { id: 'exports', permission: 'workspace:export' },
    ],
  },
  {
    id: 'access',
    path: 'settings/access',
    label: 'settings.access',
    title: 'settings.access.title',
    lead: 'settings.access.lead',
    sections: [
      { id: 'two-factor', permission: 'workspace:update' },
      { id: 'private-boards', permission: 'project:privacy' },
      { id: 'document-links', permission: 'workspace:update' },
      { id: 'public-record', permission: 'record:publish' },
    ],
  },
  {
    id: 'features',
    path: 'settings/features',
    label: 'settings.features',
    title: 'settings.features.title',
    lead: 'settings.features.lead',
    sections: [
      { id: 'assist', permission: 'workspace:update' },
      { id: 'checkins', permission: 'checkin:configure' },
      // The pack first, then the one extra with a switch of its own.
      { id: 'social-extras', permission: 'story:configure' },
      { id: 'stories', permission: 'story:configure' },
      { id: 'direct', permission: 'direct:configure' },
      { id: 'reports', permission: 'direct:reports' },
      { id: 'course', permission: 'workspace:update' },
      // Beside course mode: a workspace is a course team or an organization (O8).
      { id: 'organization', permission: 'workspace:update' },
      { id: 'proof', permission: 'workspace:update' },
      { id: 'usage-counts', permission: 'usage:configure' },
    ],
  },
];

export function settingsPage(id: SettingsPageId): SettingsPage {
  const page = SETTINGS_PAGES.find((candidate) => candidate.id === id);
  if (!page) throw new Error(`No settings page ${id}`);
  return page;
}

/** The sections of `page` this role may change, in order. */
export function sectionsFor(page: SettingsPage, role: Role | undefined): SettingsSectionId[] {
  if (!role) return [];
  return page.sections
    .filter((section) => can(role, section.permission))
    .map((section) => section.id);
}

/** The settings pages this role has something to change on. */
export function settingsPagesFor(role: Role | undefined): SettingsPage[] {
  return SETTINGS_PAGES.filter((page) => sectionsFor(page, role).length > 0);
}

/**
 * Whether this role may change a section, so a link to it elsewhere is
 * offered only to someone who would find it there.
 */
export function maySetSection(role: Role | undefined, section: SettingsSectionId): boolean {
  if (!role) return false;
  return SETTINGS_PAGES.some((page) =>
    page.sections.some((entry) => entry.id === section && can(role, entry.permission)),
  );
}

/** Where a section lives, so a link elsewhere lands on its page, at it. */
export function settingsSectionHref(
  workspaceId: string,
  section: SettingsSectionId,
  anchor: string = section,
): string {
  const page = SETTINGS_PAGES.find((candidate) =>
    candidate.sections.some((entry) => entry.id === section),
  );
  return `/workspaces/${workspaceId}/${page?.path ?? 'settings'}#${anchor}`;
}
