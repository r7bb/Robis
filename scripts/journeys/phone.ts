/**
 * Every page on a phone (C8): at 390 by 844, as an iPhone shows it, each
 * page of the app opens without the page itself scrolling sideways (a
 * board's columns may scroll inside their own strip; the page may not),
 * and without a short label on a button or link broken over two lines.
 * `PHONE_SHOTS=<dir>` also saves a screenshot of each, to look at.
 */

import type { Page } from '../capture/cdp.ts';
import { WAIT_MS } from '../smoke/browser-input.ts';
import { WEB } from '../smoke/browser-session.ts';
import { BROKEN_LABELS } from './broken-labels.ts';
import type { Checks } from './checks.ts';
import { api, leave, type Person, person, project } from './people.ts';
import { holdForMenu, swipeSheetsAway, undoAMove } from './phone-gestures.ts';
import { carry, type Point, touch } from './phone-touch.ts';

const PHONE = { width: 390, height: 844, deviceScaleFactor: 3, mobile: true };
/** A pixel of slack for rounding at a fractional scale. */
const SLACK = 1;

async function asPhone(page: Page) {
  await page.send('Emulation.setDeviceMetricsOverride', PHONE);
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
}

const TABLET = { width: 820, height: 1000, deviceScaleFactor: 2, mobile: false };
/** The least room the workspace's name may have in the bar along the top, in pixels. */
const NAME_ROOM = 40;

/**
 * The most crowded pages at a tablet's width, between a phone's layout and
 * a laptop's, where the bar along the top and the toolbars are tightest:
 * no sideways scroll, no short label broken over lines, and the
 * workspace's name left room beside the search box.
 */
async function onATablet(checks: Checks, page: Page, pages: readonly [string, string][]) {
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await page.send('Emulation.setDeviceMetricsOverride', TABLET);
  for (const [name, path] of pages) {
    await page.goto(`${WEB}${path}`);
    await page.waitFor(
      `document.readyState === 'complete' && !!document.querySelector('main, h1')`,
      WAIT_MS,
    );
    await Bun.sleep(600);
    const spill = await overflow(page);
    checks.check(`${name} fits a tablet`, spill <= SLACK, `${spill}px wider than the screen`);
    const broken = await page.eval<string[]>(BROKEN_LABELS);
    checks.check(
      `${name} keeps short labels on one line on a tablet`,
      broken.length === 0,
      `broken over lines: ${broken.join(', ')}`,
    );
    const room = await page.eval<number>(
      `(() => { const n = [...document.querySelectorAll('nav[aria-label=Breadcrumb] .truncate')].find((el) => el.getClientRects().length > 0); return n ? Math.round(n.getBoundingClientRect().width) : -1; })()`,
    );
    if (room >= 0) {
      checks.check(
        `${name} leaves the workspace’s name room on a tablet`,
        room >= NAME_ROOM,
        `${room}px for the name`,
      );
    }
  }
}

/** How far the page itself overflows its width, in CSS pixels; 0 is none. */
const overflow = (page: Page) =>
  page.eval<number>(
    'Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)',
  );

/**
 * A card moved by finger: held still it lifts, carried to the screen's
 * edge the columns scroll by, and let go over another column it lands
 * there and stays after a reload. Phones lack
 * the browser's own drag, so this is the only way a finger moves one.
 */
async function dragByFinger(checks: Checks, page: Page, board: string, issueId: string) {
  await page.goto(`${WEB}${board}`);
  const card = `li[data-card="${issueId}"]`;
  await page.waitFor(`!!document.querySelector('${card}')`, WAIT_MS);
  await Bun.sleep(600);
  const [from, edge] = await page.eval<[Point, Point]>(`(() => {
    const card = document.querySelector('${card}');
    card.scrollIntoView({ block: 'start' });
    const a = card.getBoundingClientRect();
    return [
      { x: a.left + a.width / 2, y: a.top + 20 },
      { x: window.innerWidth - 8, y: a.top + 20 },
    ];
  })()`);
  // A finger that moves at once is scrolling: nothing lifts.
  await touch(page, 'touchStart', from);
  await touch(page, 'touchMove', { x: from.x, y: from.y - 40 });
  await Bun.sleep(550);
  const swiped = await page.eval<boolean>(`!!document.querySelector('.touch-ghost')`);
  await touch(page, 'touchEnd');
  await page.eval(`document.querySelector('${card}').scrollIntoView({ block: 'start' })`);
  await Bun.sleep(300);

  // Held, carried to the right edge, where the columns scroll by under it,
  // then back to the middle of the screen, over whichever column is there.
  await touch(page, 'touchStart', from);
  await Bun.sleep(550);
  const lifted = await page.eval<boolean>(`!!document.querySelector('.touch-ghost')`);
  const scrolledBefore = await page.eval<number>(
    `document.querySelector('[data-column]').parentElement.scrollLeft`,
  );
  await carry(page, from, edge);
  await Bun.sleep(350);
  await carry(page, edge, { x: from.x, y: from.y + 30 });
  await Bun.sleep(250);
  const scrolled =
    (await page.eval<number>(`document.querySelector('[data-column]').parentElement.scrollLeft`)) >
    scrolledBefore;
  const shots = process.env.PHONE_SHOTS;
  if (shots) {
    const { data } = await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
    await Bun.write(`${shots}/phone-drag.png`, Buffer.from(data, 'base64'));
  }
  const target = await page.eval<string>(
    `document.querySelector('.drop-slot')?.closest('[data-column]')?.dataset.column ?? ''`,
  );
  await touch(page, 'touchEnd');
  await page
    .waitFor(`document.querySelector('${card}')?.dataset.status === '${target}'`, 8000)
    .catch(() => undefined);
  await Bun.sleep(1200);
  await page.goto(`${WEB}${board}`);
  await page.waitFor(`!!document.querySelector('${card}')`, WAIT_MS).catch(() => undefined);
  const status = await page.eval<string>(`document.querySelector('${card}')?.dataset.status ?? ''`);
  checks.check('a quick swipe scrolls rather than lifting a card', !swiped);
  checks.check('a held card lifts under the finger', lifted);
  checks.check('carried to the edge, the columns scroll along', scrolled);
  checks.check(
    'over another column, its slot opens',
    target !== '' && target !== 'TODO',
    target || 'no slot',
  );
  checks.check(
    'let go, it lands in that column and stays',
    status === target,
    `${status} ${target}`,
  );
}

/**
 * Above the columns on a phone, their names: a tap on Done scrolls the
 * columns along to it, and it is marked as the one in view.
 */
async function jumpToColumn(checks: Checks, page: Page, board: string) {
  await page.goto(`${WEB}${board}`);
  const done = `[...document.querySelectorAll('nav[aria-label="Columns"] button')].find((b) => b.textContent.startsWith('Done'))`;
  await page.waitFor(`!!${done}`, WAIT_MS);
  await page.eval(`${done}.click()`);
  const shown = await page
    .waitFor(
      `(() => { const b = document.querySelector('[data-column="DONE"]').getBoundingClientRect(); return b.left >= 0 && b.right <= window.innerWidth + 1; })()`,
      5000,
    )
    .then(() => true)
    .catch(() => false);
  await Bun.sleep(300);
  const marked = await page.eval<boolean>(`${done}.getAttribute('aria-current') === 'true'`);
  checks.check('a tap on a column’s name scrolls the columns to it', shown);
  checks.check('and marks it as the one in view', marked);
  // Away and back: the column you were on is still the one in view.
  await Bun.sleep(400);
  await page.goto(`${WEB}/workspaces`);
  await page.goto(`${WEB}${board}`);
  const kept = await page
    .waitFor(
      `(() => { const c = document.querySelector('[data-column="DONE"]'); if (!c) return false; const b = c.getBoundingClientRect(); return b.left >= 0 && b.right <= window.innerWidth + 1; })()`,
      5000,
    )
    .then(() => true)
    .catch(() => false);
  checks.check('coming back to the board, the column you were on is still in view', kept);
  // Back to the first column, and kept there, for the steps after this one.
  await page.eval(`document.querySelector('[data-column]').parentElement.scrollLeft = 0`);
  await Bun.sleep(400);
}

/**
 * The issue peek, swiped back to its edge with a finger, closes; a short
 * nudge springs it back instead.
 */
async function swipePeekAway(checks: Checks, page: Page, board: string, issueId: string) {
  await page.goto(`${WEB}${board}?issue=${issueId}`);
  await page.waitFor(`!!document.querySelector('[data-peek]')`, WAIT_MS);
  await Bun.sleep(700);
  const box = await page.eval<{ x: number; y: number; width: number }>(`(() => {
    const b = document.querySelector('[data-peek]').getBoundingClientRect();
    // Near its top, by the issue's key, clear of the fields a swipe leaves alone.
    return { x: b.left + 40, y: b.top + 30, width: b.width };
  })()`);
  let midway = '';
  const swipe = async (distance: number, stepMs: number) => {
    await touch(page, 'touchStart', { x: box.x, y: box.y });
    for (let step = 1; step <= 8; step++) {
      await touch(page, 'touchMove', { x: box.x + (distance * step) / 8, y: box.y + step });
      await Bun.sleep(stepMs);
    }
    midway = await page.eval<string>(`(() => {
      const s = document.querySelector('[data-peek]');
      const under = document.elementFromPoint(${box.x}, ${box.y});
      return 'sheet at ' + (s?.style.translate || 'none') + ', under the finger ' + (under?.tagName ?? '?');
    })()`);
    await touch(page, 'touchEnd');
  };
  await swipe(40, 60);
  const nudged = midway;
  await Bun.sleep(500);
  // It followed the finger, then sprang back into place.
  const stayed = await page.eval<boolean>(
    `document.querySelector('[data-peek]')?.style.translate === ''`,
  );
  await swipe(box.width * 0.6, 20);
  const gone = await page
    .waitFor(`!document.querySelector('[data-peek]')`, 5000)
    .then(() => true)
    .catch(() => false);
  checks.check(
    'a short nudge moves the issue peek, then springs it back open',
    stayed && /sheet at \d/.test(nudged),
    nudged,
  );
  checks.check('swiped to its edge, the issue peek closes', gone, midway);
}

export async function phoneJourney(checks: Checks, port: number) {
  process.stdout.write('Every page on a phone\n');
  let someone: Person | undefined;
  try {
    someone = await person(port, 'phone');
    const { page, workspaceId } = someone;
    const projectId = await project(someone, 'Pocket');
    const { issue } = await api<{ issue: { id: string } }>(
      page,
      `/workspaces/${workspaceId}/projects/${projectId}/issues`,
      'POST',
      { title: 'Readable on a phone, with a long title that has to wrap rather than spill' },
    );
    const { document } = await api<{ document: { id: string } }>(
      page,
      `/workspaces/${workspaceId}/documents`,
      'POST',
      { title: 'Pocket notes' },
    );
    await asPhone(page);

    const ws = `/workspaces/${workspaceId}`;
    const pages: [string, string][] = [
      ['home', '/workspaces'],
      ['board', `${ws}/projects/${projectId}`],
      ['issue', `${ws}/issues/${issue.id}`],
      ['document', `${ws}/documents/${document.id}`],
      ['feed', `${ws}/feed`],
      ['meetings', `${ws}/meetings`],
      ['calendar', `${ws}/calendar`],
      ['activity', `${ws}/activity`],
      ['insights', `${ws}/insights`],
      ['releases', `${ws}/releases`],
      ['decisions', `${ws}/decisions`],
      ['new decision', `${ws}/decisions/new`],
      ['automations', `${ws}/automations`],
      ['people', `${ws}/people`],
      ['import', `${ws}/projects/${projectId}/import`],
      ['search', `${ws}/search?q=pocket`],
      ['account', '/account'],
      ['first run', '/first-run'],
      ['guide', `/guide/create_issue?w=${workspaceId}`],
      ['landing', '/'],
    ];
    const shots = process.env.PHONE_SHOTS;
    for (const [name, path] of pages) {
      process.stdout.write(`  … ${name}\n`);
      await page.goto(`${WEB}${path}`);
      await page.waitFor(
        `document.readyState === 'complete' && !!document.querySelector('main, h1')`,
        WAIT_MS,
      );
      await Bun.sleep(600);
      const spill = await overflow(page);
      checks.check(`${name} fits a phone`, spill <= SLACK, `${spill}px wider than the screen`);
      const broken = await page.eval<string[]>(BROKEN_LABELS);
      checks.check(
        `${name} keeps short labels on one line`,
        broken.length === 0,
        `broken over lines: ${broken.join(', ')}`,
      );
      if (shots) {
        const { data } = await page.send<{ data: string }>('Page.captureScreenshot', {
          format: 'png',
        });
        await Bun.write(
          `${shots}/phone-${name.replace(/\s+/g, '-')}.png`,
          Buffer.from(data, 'base64'),
        );
      }
    }
    // A document wears the app's frame: the tab bar shows under it on a phone.
    await page.goto(`${WEB}${ws}/documents/${document.id}`);
    checks.check(
      'a document on a phone shows the tab bar',
      await page
        .waitFor(
          `(() => { const bar = document.querySelector('.app-tabs'); return !!bar && bar.getBoundingClientRect().height > 0; })()`,
          WAIT_MS,
        )
        .then(
          () => true,
          () => false,
        ),
    );
    await dragByFinger(checks, page, `${ws}/projects/${projectId}`, issue.id);
    await swipePeekAway(checks, page, `${ws}/projects/${projectId}`, issue.id);
    await jumpToColumn(checks, page, `${ws}/projects/${projectId}`);
    await holdForMenu(checks, page, `${ws}/projects/${projectId}`, issue.id);
    await undoAMove(checks, page, `${ws}/projects/${projectId}`, issue.id);
    await swipeSheetsAway(checks, page, `${ws}/projects/${projectId}`);
    await onATablet(
      checks,
      page,
      pages.filter(([name]) =>
        ['home', 'board', 'issue', 'feed', 'calendar', 'people'].includes(name),
      ),
    );
  } finally {
    leave([someone]);
  }
}
