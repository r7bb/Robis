import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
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
import {
  isAt,
  isMoreAt,
  MAIN_LINKS,
  MORE_SECTIONS,
  mainLinkAt,
  mainLinksFor,
  moreLinksFor,
} from '@robis/web/lib/sidebar-nav.ts';

/**
 * The sidebar: the everyday pages first, never folded, Calendar among
 * them; then favourites, starred issues, boards and docs; then one More
 * row, which opens a page listing everything else under Plan and Know.
 * Activity lives inside Insights, and Automations, People and Trash in the
 * workspace's settings. Which groups a person once folded or hid is still
 * kept with the account (the API is unchanged), but the rail no longer
 * reads it.
 */

const everything = {
  contribution: true,
  direct: true,
  checkins: true,
  observer: true,
  seats: true,
};
const nothing = {
  contribution: false,
  direct: false,
  checkins: false,
  observer: false,
  seats: false,
};
const morePaths = (section: 'plan' | 'know', allowed = everything) =>
  moreLinksFor(section, allowed).map((link) => link.path);
const inMore = () => MORE_SECTIONS.flatMap((section) => section.links.map((l) => l.path));
const read = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');

describe('the main pages', () => {
  test('Feed, Chat, Direct messages, Calendar, Meetings and Spaces, in that order', () => {
    expect(mainLinksFor(everything).map((l) => l.path)).toEqual([
      'feed',
      'chat',
      'direct',
      'meetings/calendar',
      'meetings',
      'spaces',
    ]);
  });

  test('Direct messages shows only where they are on; the rest show to everyone', () => {
    expect(mainLinksFor(nothing).map((l) => l.path)).toEqual([
      'feed',
      'chat',
      'meetings/calendar',
      'meetings',
      'spaces',
    ]);
    // Only Direct messages depends on anything.
    const guarded = MAIN_LINKS.filter((link) => link.only).map((l) => [l.path, l.only]);
    expect(guarded).toEqual([['direct', 'direct']]);
  });

  test('Calendar opens the calendar itself, with its own G key', () => {
    const calendar = MAIN_LINKS.find((link) => link.label === 'nav.calendar');
    expect(calendar?.path).toBe('meetings/calendar');
    expect(GO_TO.find((g) => g.path === calendar?.path)?.key).toBe('c');
  });

  test('none of them is also on More, so nothing is listed twice', () => {
    const more = new Set(inMore());
    for (const link of MAIN_LINKS) expect(more.has(link.path)).toBe(false);
  });

  test('each is named in English and in Spanish', () => {
    const en = read('frontend/lib/i18n/messages/en.ts');
    const es = read('frontend/lib/i18n/messages/es.ts');
    for (const link of MAIN_LINKS) {
      expect(en).toContain(`'${link.label}':`);
      expect(es).toContain(`'${link.label}':`);
    }
  });

  test('a page inside one marks its row, and the calendar marks Calendar, not Meetings', () => {
    expect(isAt('/workspaces/w1/meetings/m1', '/workspaces/w1/meetings')).toBe(true);
    expect(mainLinkAt('/workspaces/w1/meetings/m1', 'w1')).toBe('meetings');
    expect(mainLinkAt('/workspaces/w1/meetings', 'w1')).toBe('meetings');
    expect(mainLinkAt('/workspaces/w1/meetings/calendar', 'w1')).toBe('meetings/calendar');
    expect(mainLinkAt('/workspaces/w1/feed', 'w1')).toBe('feed');
    expect(mainLinkAt('/workspaces/w1/insights', 'w1')).toBeNull();
    // Not a page whose name only starts the same.
    expect(mainLinkAt('/workspaces/w1/feeds', 'w1')).toBeNull();
  });
});

describe('More', () => {
  test('lists Plan, then Know, each in the order the owner chose', () => {
    expect(MORE_SECTIONS.map((section) => [section.id, section.name])).toEqual([
      ['plan', 'sidebar.group.plan'],
      ['know', 'sidebar.group.know'],
    ]);
    expect(morePaths('plan')).toEqual([
      'initiatives',
      'releases',
      'customers',
      'decisions',
      'seats',
      'signals',
      'plan',
    ]);
    expect(morePaths('know')).toEqual([
      'insights',
      'saved',
      'dashboards',
      'contribution',
      'checkins',
      'observer',
    ]);
  });

  test('no page lost its way in: every page the rail listed before is a main page or on More', () => {
    const listed = [...MAIN_LINKS.map((l) => l.path), ...inMore()];
    for (const page of ['chat', 'spaces', 'direct', 'meetings', 'feed']) {
      expect(listed).toContain(page);
    }
    for (const page of ['plan', 'signals', 'dashboards', 'insights', 'saved', 'initiatives']) {
      expect(listed).toContain(page);
    }
  });

  test('Activity, Automations, People and Trash have no place of their own', () => {
    const listed = [...MAIN_LINKS.map((l) => l.path), ...inMore()];
    for (const gone of ['calendar', 'activity', 'automations', 'people', 'trash']) {
      expect(listed).not.toContain(gone);
    }
  });

  test('a person who may open nothing extra sees Plan and Know without the guarded pages', () => {
    expect(morePaths('plan', nothing)).toEqual(morePaths('plan').filter((p) => p !== 'seats'));
    expect(morePaths('know', nothing)).toEqual(['insights', 'saved', 'dashboards']);
  });

  test('Contribution shows only to those who may open it', () => {
    expect(morePaths('know', { ...nothing, contribution: true })).toContain('contribution');
    expect(morePaths('know', { ...everything, contribution: false })).not.toContain('contribution');
  });

  test('Check ins show only where they are on and to the team', () => {
    expect(morePaths('know', { ...everything, checkins: false })).not.toContain('checkins');
    expect(morePaths('know', { ...nothing, checkins: true })).toContain('checkins');
  });

  test('Seats show only where seats are offered (organization mode, O8)', () => {
    expect(morePaths('plan', { ...nothing, seats: true })).toContain('seats');
    expect(morePaths('plan', { ...everything, seats: false })).not.toContain('seats');
  });

  test('the observer view shows only to the course’s observer', () => {
    expect(morePaths('know', { ...nothing, observer: true })).toContain('observer');
    expect(morePaths('know', { ...everything, observer: false })).not.toContain('observer');
  });

  test('its row is marked on More and on every page it lists, and nowhere else', () => {
    expect(isMoreAt('/workspaces/w1/more', 'w1')).toBe(true);
    for (const path of inMore()) expect(isMoreAt(`/workspaces/w1/${path}`, 'w1')).toBe(true);
    expect(isMoreAt('/workspaces/w1/insights/activity', 'w1')).toBe(true);
    expect(isMoreAt('/workspaces/w1/decisions/d1', 'w1')).toBe(true);
    expect(isMoreAt('/workspaces/w1/feed', 'w1')).toBe(false);
    expect(isMoreAt('/workspaces/w1/projects/p1', 'w1')).toBe(false);
    expect(isMoreAt('/workspaces/w1/meetings/calendar', 'w1')).toBe(false);
    expect(isMoreAt('/workspaces/w2/more', 'w1')).toBe(false);
  });

  test('every page there is named, and said what it is for, in English and in Spanish', () => {
    const en = read('frontend/lib/i18n/messages/en.ts');
    const es = read('frontend/lib/i18n/messages/es.ts');
    const links = MORE_SECTIONS.flatMap((section) => section.links);
    expect(new Set(links.map((link) => link.about)).size).toBe(links.length);
    for (const key of ['nav.more', 'more.lead', ...links.flatMap((l) => [l.label, l.about])]) {
      expect(en).toContain(`'${key}':`);
      expect(es).toContain(`'${key}':`);
    }
  });

  test('the rail is short: the main pages and one More row above a person’s own lists', () => {
    // Before, two folding groups sat below; before that, 19 loose rows.
    expect(mainLinksFor(everything).length + 1).toBe(7);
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
      'plan',
      true,
    );
    expect(opened.open).toEqual(['plan', 'know']);
    expect(foldSidebarGroup(opened, 'plan', false).open).toEqual(['know']);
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

  test('a state saved while Talk was a group still reads, Talk left out', () => {
    expect(readSidebarGroups({ open: ['talk', 'know'], hidden: ['talk', 'plan'] })).toEqual({
      open: ['know'],
      hidden: ['plan'],
    });
    // Talk alone, open or hidden, is now the usual rail.
    expect(isDefaultSidebarGroups(readSidebarGroups({ open: ['talk'], hidden: ['talk'] }))).toBe(
      true,
    );
  });
});

describe('the workspace’s settings', () => {
  test('General, Access and Features for those who may change something, People and Automations for all, Trash for who may delete', () => {
    expect(settingsTabs('OWNER').map((tab) => tab.path)).toEqual([
      'settings',
      'settings/access',
      'settings/features',
      'people',
      'automations',
      'trash',
    ]);
    const guest = settingsTabs('GUEST').map((tab) => tab.path);
    expect(guest).not.toContain('settings');
    expect(guest).not.toContain('settings/access');
    expect(guest).not.toContain('settings/features');
    expect(guest).not.toContain('trash');
    expect(guest).toContain('people');
    expect(settingsTabs(undefined)).toEqual([]);
  });

  test('each tab is its own address, so the one showing is known from it', () => {
    expect(
      tabFor(MEETINGS_VIEWS, '/workspaces/w1/meetings/calendar', '/workspaces/w1')?.label,
    ).toBe('nav.calendar');
    expect(tabFor(MEETINGS_VIEWS, '/workspaces/w1/meetings', '/workspaces/w1')?.label).toBe(
      'meetings.view.list',
    );
    expect(tabFor(INSIGHTS_TABS, '/workspaces/w1/insights/activity', '/workspaces/w1')?.label).toBe(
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
  const sidebar = read('frontend/features/workspace/sidebar.tsx');
  const main = read('frontend/features/workspace/sidebar-main.tsx');

  test('the main pages come first, then Favourites, Starred, Boards and Docs, then More', () => {
    const at = (needle: string) => sidebar.indexOf(needle);
    expect(at('<SidebarMain ')).toBeGreaterThan(-1);
    expect(at('<FavouritesSection')).toBeGreaterThan(at('<SidebarMain '));
    expect(at('<StarredIssues')).toBeGreaterThan(at('<FavouritesSection'));
    expect(at('<Boards ')).toBeGreaterThan(at('<StarredIssues'));
    expect(at('<Docs ')).toBeGreaterThan(at('<Boards '));
    expect(at('<SidebarMore ')).toBeGreaterThan(at('<Docs '));
  });

  test('folds nothing and keeps no choices: no groups, no theme, no disclosure', () => {
    for (const source of [sidebar, main]) {
      expect(source).not.toContain('<details');
      expect(source).not.toContain('SidebarGroups');
      expect(source).not.toContain('SidebarGroupChoice');
      expect(source).not.toContain('ThemePicker');
    }
    expect(
      existsSync(join(import.meta.dir, '../frontend/features/workspace/sidebar-groups.tsx')),
    ).toBe(false);
  });

  test('main pages and More are finger-sized rows in the phone’s drawer, with marks', () => {
    expect(read('frontend/features/workspace/rail-link.tsx')).toContain("'flex h-11 md:h-8 ");
    expect(main).toContain('<RailLink');
    expect(main).toContain('CalendarBlankIcon');
    expect(main).toContain('SquaresFourIcon');
    expect(main).toContain('isMoreAt(');
    expect(main).toContain('mainLinkAt(');
  });
});

describe('the More page', () => {
  const page = read('frontend/app/workspaces/[workspaceId]/(board)/more/page.tsx');

  test('sits in the frame like its neighbours and lists what this person may open', () => {
    expect(page).toContain('<PageFrame');
    expect(page).toContain("t('nav.more')");
    expect(page).toContain('useSidebarAllowed(');
    expect(page).toContain('moreLinksFor(');
  });

  test('gives every page it lists a mark of its own, as the rail gives each main page', () => {
    const marked = (source: string, path: string) =>
      new RegExp(`\\n  (${path}|'${path}'): \\w+Icon,`).test(source);
    for (const path of inMore()) expect(marked(page, path), path).toBe(true);
    const main = read('frontend/features/workspace/sidebar-main.tsx');
    for (const link of MAIN_LINKS) expect(marked(main, link.path), link.path).toBe(true);
  });
});

describe('the theme', () => {
  test('is chosen in the workspace’s settings, by those who may change the workspace', () => {
    const settings = read('frontend/features/workspace/settings-sections.tsx');
    expect(settings).toContain('<ThemePicker');
    expect(settings).toMatch(/canEdit=\{can\(role, 'workspace:update'\)\}/);
    // On General, the first of the settings' pages.
    expect(settings).toMatch(/id === 'general' \?/);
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
