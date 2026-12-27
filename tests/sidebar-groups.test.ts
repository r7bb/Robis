import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEFAULT_SIDEBAR_GROUPS,
  foldSidebarGroup,
  hideSidebarGroup,
  isDefaultSidebarGroups,
  readSidebarGroups,
} from '@robis/shared';
import { homeSearchResults } from '@robis/web/features/home/home-search-model.ts';
import { GO_TO, goToHref } from '@robis/web/lib/go-to-keys.ts';
import {
  INSIGHTS_TABS,
  MEETINGS_VIEWS,
  movedPageHref,
  settingsTabs,
  tabFor,
} from '@robis/web/lib/page-tabs.ts';
import { groupAt, linksFor, navRows, SIDEBAR_GROUP_LINKS } from '@robis/web/lib/sidebar-nav.ts';

/**
 * The sidebar: favourites, boards and docs first, then three folding
 * groups a person can hide, kept with the account. Calendar and Activity
 * live inside Meetings and Insights, and Automations, People and Trash in
 * the workspace's settings.
 */

const everything = { contribution: true, direct: true, checkins: true, observer: true };
const paths = (group: keyof typeof SIDEBAR_GROUP_LINKS) =>
  SIDEBAR_GROUP_LINKS[group].map((link) => link.path);

describe('the groups', () => {
  test('Talk, Plan and Know hold what the owner chose, in that order', () => {
    expect(paths('talk')).toEqual(['chat', 'spaces', 'direct', 'meetings', 'feed']);
    expect(paths('plan').slice(0, 4)).toEqual([
      'initiatives',
      'releases',
      'customers',
      'decisions',
    ]);
    expect(paths('know').slice(0, 2)).toEqual(['insights', 'saved']);
    expect(paths('know')).toContain('contribution');
  });

  test('no page lost its way in: every page the rail listed before is in a group', () => {
    const listed = Object.values(SIDEBAR_GROUP_LINKS).flatMap((links) => links.map((l) => l.path));
    for (const page of ['plan', 'signals', 'dashboards']) expect(listed).toContain(page);
  });

  test('Calendar, Activity, Automations, People and Trash have no row of their own', () => {
    const listed = Object.values(SIDEBAR_GROUP_LINKS).flatMap((links) => links.map((l) => l.path));
    for (const gone of ['calendar', 'activity', 'automations', 'people', 'trash']) {
      expect(listed).not.toContain(gone);
    }
  });

  test('Direct shows only where it is on, Contribution only to those who may open it', () => {
    const none = { contribution: false, direct: false, checkins: false, observer: false };
    expect(linksFor('talk', none).map((l) => l.path)).not.toContain('direct');
    expect(linksFor('know', none).map((l) => l.path)).not.toContain('contribution');
    expect(linksFor('talk', everything).map((l) => l.path)).toContain('direct');
  });

  test('Check ins sit under Know, shown only where they are on and to the team', () => {
    const none = { contribution: true, direct: true, checkins: false, observer: false };
    expect(linksFor('know', none).map((l) => l.path)).not.toContain('checkins');
    expect(linksFor('know', everything).map((l) => l.path)).toContain('checkins');
    expect(groupAt('/workspaces/w1/checkins', 'w1')).toBe('know');
  });

  test('the observer view sits under Know, shown only to the course’s observer', () => {
    const guest = { contribution: false, direct: false, checkins: false, observer: true };
    expect(linksFor('know', guest).map((l) => l.path)).toContain('observer');
    const member = { contribution: true, direct: true, checkins: true, observer: false };
    expect(linksFor('know', member).map((l) => l.path)).not.toContain('observer');
    expect(groupAt('/workspaces/w1/observer', 'w1')).toBe('know');
  });

  test('a page inside a group is found, so its folded heading can say you are there', () => {
    expect(groupAt('/workspaces/w1/insights/activity', 'w1')).toBe('know');
    expect(groupAt('/workspaces/w1/meetings/calendar', 'w1')).toBe('talk');
    expect(groupAt('/workspaces/w1/projects/p1', 'w1')).toBeNull();
  });

  test('folded, as a new account sees them, the rail shows three rows besides its lists', () => {
    expect(navRows([], [], everything)).toBe(3);
    // Opened, a group adds its links; hidden, it shows nothing at all.
    expect(navRows(['talk'], [], everything)).toBe(3 + 5);
    expect(navRows([], ['plan', 'know'], everything)).toBe(1);
    // Before, the rail listed 19 loose rows above Boards.
    expect(navRows([], [], everything)).toBeLessThanOrEqual(12);
  });
});

describe('a person’s choice of groups', () => {
  test('starts with every group shown and folded', () => {
    expect(DEFAULT_SIDEBAR_GROUPS).toEqual({ open: [], hidden: [] });
    expect(isDefaultSidebarGroups(DEFAULT_SIDEBAR_GROUPS)).toBe(true);
  });

  test('opens, folds, hides and shows one group at a time, in the rail’s order', () => {
    const opened = foldSidebarGroup(
      foldSidebarGroup(DEFAULT_SIDEBAR_GROUPS, 'know', true),
      'talk',
      true,
    );
    expect(opened.open).toEqual(['talk', 'know']);
    expect(foldSidebarGroup(opened, 'talk', false).open).toEqual(['know']);
    const hidden = hideSidebarGroup(opened, 'plan', true);
    expect(hidden.hidden).toEqual(['plan']);
    expect(hideSidebarGroup(hidden, 'plan', false).hidden).toEqual([]);
    expect(isDefaultSidebarGroups(hidden)).toBe(false);
  });

  test('is read leniently: unknown groups, repeats and junk are dropped', () => {
    expect(readSidebarGroups(null)).toEqual(DEFAULT_SIDEBAR_GROUPS);
    expect(readSidebarGroups([1, 2])).toEqual(DEFAULT_SIDEBAR_GROUPS);
    expect(readSidebarGroups({ open: ['know', 'gone', 'know', 7], hidden: 'plan' })).toEqual({
      open: ['know'],
      hidden: [],
    });
  });
});

describe('the workspace’s settings', () => {
  test('General for those who may change something, People and Automations for all, Trash for who may delete', () => {
    expect(settingsTabs('OWNER').map((tab) => tab.path)).toEqual([
      'settings',
      'people',
      'automations',
      'trash',
    ]);
    const guest = settingsTabs('GUEST').map((tab) => tab.path);
    expect(guest).not.toContain('settings');
    expect(guest).not.toContain('trash');
    expect(guest).toContain('people');
    expect(settingsTabs(undefined)).toEqual([]);
  });

  test('each tab is its own address, so the one showing is known from it', () => {
    expect(tabFor(MEETINGS_VIEWS, '/workspaces/w1/meetings/calendar', 'w1')?.label).toBe(
      'nav.calendar',
    );
    expect(tabFor(MEETINGS_VIEWS, '/workspaces/w1/meetings', 'w1')?.label).toBe(
      'meetings.view.list',
    );
    expect(tabFor(INSIGHTS_TABS, '/workspaces/w1/insights/activity', 'w1')?.label).toBe(
      'nav.activity',
    );
  });
});

describe('the old addresses', () => {
  test('Calendar and Activity land on their new homes, keeping what they asked for', () => {
    expect(movedPageHref('w1', 'meetings/calendar', {})).toBe('/workspaces/w1/meetings/calendar');
    expect(movedPageHref('w1', 'meetings/calendar', { week: '2026-12-21' })).toBe(
      '/workspaces/w1/meetings/calendar?week=2026-12-21',
    );
    expect(movedPageHref('w1', 'insights/activity', { a: ['1', '2'], b: undefined })).toBe(
      '/workspaces/w1/insights/activity?a=1&a=2',
    );
  });

  const page = (path: string) =>
    readFileSync(
      join(import.meta.dir, '../frontend/app/workspaces/[workspaceId]/(board)', path),
      'utf8',
    );

  test('are server redirects, so a bookmark opens the new page', () => {
    expect(page('calendar/page.tsx')).toContain("movedPageHref(workspaceId, 'meetings/calendar'");
    expect(page('activity/page.tsx')).toContain("movedPageHref(workspaceId, 'insights/activity'");
    expect(page('calendar/page.tsx')).not.toContain("'use client'");
  });

  test('G then C and G then A go straight to the new pages', () => {
    const at = (key: string) => goToHref('w1', GO_TO.find((g) => g.key === key)!);
    expect(at('c')).toBe('/workspaces/w1/meetings/calendar');
    expect(at('a')).toBe('/workspaces/w1/insights/activity');
  });
});

describe('the rail itself', () => {
  const sidebar = readFileSync(
    join(import.meta.dir, '../frontend/features/workspace/sidebar.tsx'),
    'utf8',
  );

  test('Boards is the first section after Favourites, and the groups come after Docs', () => {
    const at = (needle: string) => sidebar.indexOf(needle);
    expect(at('<FavouritesSection')).toBeGreaterThan(-1);
    expect(at('<Boards ')).toBeGreaterThan(at('<StarredIssues'));
    expect(at('<StarredIssues')).toBeGreaterThan(at('<FavouritesSection'));
    expect(at('<Docs ')).toBeGreaterThan(at('<Boards '));
    expect(at('<SidebarGroups ')).toBeGreaterThan(at('<Docs '));
    expect(sidebar).not.toContain('MoreLinks');
  });
});

describe('search on Home', () => {
  const list = [
    { id: 'a', name: 'Engineering' },
    { id: 'b', name: 'Design' },
  ];

  test('nothing typed: every workspace to open, the last one open first', () => {
    expect(homeSearchResults('', list, 'b').map((r) => [r.kind, r.workspace.id])).toEqual([
      ['open', 'b'],
      ['open', 'a'],
    ]);
  });

  test('typed: a search inside each workspace, then the workspaces named so', () => {
    const results = homeSearchResults(' design ', list, null);
    expect(results[0]).toEqual({ kind: 'search', workspace: list[0]!, query: 'design' });
    expect(results.at(-1)).toEqual({ kind: 'open', workspace: list[1]! });
  });
});
