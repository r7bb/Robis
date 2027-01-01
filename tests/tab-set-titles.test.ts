import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import {
  INSIGHTS_TABS,
  MEETINGS_VIEWS,
  type PageTab,
  SEATS_TABS,
} from '@robis/web/lib/page-tabs.ts';
import { pageTitle } from '@robis/web/lib/tab-title.ts';

/**
 * Tabs under one heading each name the browser tab apart, so two of them
 * open side by side, or in the browser's history, are told apart: Calendar
 * and the meetings list both showed "Meetings · Robis", as did Activity
 * and Insights. A tab that keeps its set's heading puts its own name first
 * (`tabTitle` on PageFrame): "Calendar · Meetings · Robis".
 */
const BOARD = join(import.meta.dir, '..', 'frontend/app/workspaces/[workspaceId]/(board)');

const messages = en as Record<string, string>;

/** The words a page's frame gives the browser tab, read from its source. */
function frameTitle(tab: PageTab): string {
  const source = readFileSync(join(BOARD, tab.path, 'page.tsx'), 'utf8');
  const key = (prop: string) => source.match(new RegExp(`${prop}=\\{t\\('([^']+)'\\)\\}`))?.[1];
  const title = key('title');
  if (!title) throw new Error(`${tab.path} names no title`);
  const own = key('tabTitle');
  return pageTitle(own ? messages[own] : null, messages[title]);
}

describe('tabs under one heading name the browser tab apart', () => {
  test.each([
    ['Meetings', MEETINGS_VIEWS],
    ['Insights', INSIGHTS_TABS],
    ['Seats', SEATS_TABS],
  ] as const)('%s', (_name, tabs) => {
    const titles = tabs.map(frameTitle);
    expect(new Set(titles).size).toBe(titles.length);
  });

  test('Calendar and Activity put their own name before the heading', () => {
    expect(frameTitle({ path: 'meetings/calendar', label: 'nav.calendar' })).toBe(
      'Calendar · Meetings · Robis',
    );
    expect(frameTitle({ path: 'insights/activity', label: 'nav.activity' })).toBe(
      'Activity · Insights · Robis',
    );
  });

  test('the first tab of a set keeps the heading alone', () => {
    expect(frameTitle({ path: 'meetings', label: 'meetings.view.list' })).toBe('Meetings · Robis');
    expect(frameTitle({ path: 'insights', label: 'insights.tab.overview' })).toBe(
      'Insights · Robis',
    );
  });
});
