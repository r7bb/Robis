import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROLES } from '@robis/shared';
import {
  SETTINGS_PAGES,
  sectionsFor,
  settingsPage,
  settingsPagesFor,
  settingsSectionHref,
} from '@robis/web/lib/settings-pages.ts';

/**
 * The workspace's settings were one long page of thirteen cards; the user
 * asked for the rest to have pages of their own (2026-12-28). They are now
 * General, Access and Features, each its own address.
 */
const APP = join(import.meta.dir, '../frontend/app/workspaces/[workspaceId]/(board)');

describe('the workspace’s settings pages', () => {
  test('every section sits on exactly one page', () => {
    const all = SETTINGS_PAGES.flatMap((page) => page.sections.map((section) => section.id));
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(17);
  });

  test('every page has its own route, which shows that page', () => {
    for (const page of SETTINGS_PAGES) {
      const file = join(APP, page.path, 'page.tsx');
      expect(existsSync(file)).toBe(true);
      expect(readFileSync(file, 'utf8')).toContain(`<SettingsPageView id="${page.id}" />`);
    }
  });

  test('an owner and an admin can change something on every page; a member and a guest on none', () => {
    expect(settingsPagesFor('OWNER').map((page) => page.id)).toEqual([
      'general',
      'access',
      'features',
    ]);
    expect(settingsPagesFor('ADMIN').map((page) => page.id)).toEqual([
      'general',
      'access',
      'features',
    ]);
    expect(settingsPagesFor('MEMBER')).toEqual([]);
    expect(settingsPagesFor('GUEST')).toEqual([]);
  });

  test('whether a workspace has stories or direct messages at all is the owner’s, not an admin’s', () => {
    const features = SETTINGS_PAGES.find((page) => page.id === 'features');
    if (!features) throw new Error('no Features page');
    expect(sectionsFor(features, 'OWNER')).toContain('stories');
    // The Social extras pack (X6) too, and just before the stories it holds.
    const owners = sectionsFor(features, 'OWNER');
    expect(owners.indexOf('social-extras')).toBe(owners.indexOf('stories') - 1);
    expect(sectionsFor(features, 'ADMIN')).not.toContain('social-extras');
    expect(sectionsFor(features, 'OWNER')).toContain('direct');
    expect(sectionsFor(features, 'ADMIN')).not.toContain('stories');
    expect(sectionsFor(features, 'ADMIN')).not.toContain('direct');
    expect(sectionsFor(features, 'ADMIN')).toContain('reports');
    // So is whether it shares feature usage counts (X5).
    expect(sectionsFor(features, 'OWNER')).toContain('usage-counts');
    expect(sectionsFor(features, 'ADMIN')).not.toContain('usage-counts');
    // And whether the organization's record is public (O6), on Access.
    const access = settingsPage('access');
    expect(sectionsFor(access, 'OWNER')).toContain('public-record');
    expect(sectionsFor(access, 'ADMIN')).not.toContain('public-record');
  });

  test('no one sees a section without a role', () => {
    for (const page of SETTINGS_PAGES) expect(sectionsFor(page, undefined)).toEqual([]);
    expect(ROLES.length).toBeGreaterThan(0);
  });

  test('a link to a section lands on the page that holds it, at it', () => {
    expect(settingsSectionHref('w1', 'direct', 'direct-policy')).toBe(
      '/workspaces/w1/settings/features#direct-policy',
    );
    expect(settingsSectionHref('w1', 'exports')).toBe('/workspaces/w1/settings#exports');
    expect(settingsSectionHref('w1', 'two-factor')).toBe(
      '/workspaces/w1/settings/access#two-factor',
    );
  });
});
