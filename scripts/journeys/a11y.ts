/**
 * Accessibility on every page the screenshot script captures (C9), checked
 * with axe-core (MPL 2.0, see THIRD_PARTY_NOTICES.md): the WCAG 2.1 A and AA
 * rules and WCAG 2.2 AA (target size: a sidebar toggle 16px high got past
 * without it), and any serious or critical finding fails the check, naming the
 * rule and where it was found. Pages are checked signed out, signed in, and
 * on the light and a dark theme, since contrast is a matter of theme. Each
 * page is also checked for focus marks its boxes cut off (focus-clip.ts).
 */

import type { Page } from '../capture/cdp.ts';
import { WAIT_MS } from '../smoke/browser-input.ts';
import { startChrome, WEB } from '../smoke/browser-session.ts';
import type { Checks } from './checks.ts';
import { FOCUS_CLIPPED } from './focus-clip.ts';
import { api, join, leave, type Person, person, project } from './people.ts';

const AXE = await Bun.file(Bun.resolveSync('axe-core/axe.min.js', import.meta.dir)).text();

type Finding = { id: string; impact: string; help: string; targets: string[] };

/** The serious and critical findings on the page as it stands. */
async function audit(page: Page): Promise<Finding[]> {
  const loaded = await page.eval<boolean>('typeof window.axe === "object"');
  if (!loaded) await page.eval(`${AXE};true`);
  return page.eval<Finding[]>(`(async () => {
    const result = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      resultTypes: ['violations'],
    });
    return result.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
      }));
  })()`);
}

const describe = (findings: Finding[]) =>
  findings.map((f) => `${f.id} (${f.impact}): ${f.help} at ${f.targets.join(' | ')}`).join('; ');

async function check(checks: Checks, page: Page, name: string, path: string, ready = 'main, h1') {
  await page.goto(`${WEB}${path}`);
  await page.waitFor(
    `document.readyState === 'complete' && !!document.querySelector(${JSON.stringify(ready)})`,
    WAIT_MS,
  );
  // Let entrances finish: a half-faded element is measured at its passing colour.
  await Bun.sleep(900);
  const findings = await audit(page);
  checks.check(
    `${name} has no serious accessibility problems`,
    findings.length === 0,
    describe(findings),
  );
  // After axe: focusing every control can open or close things on the page.
  const clipped = await page.eval<string[]>(FOCUS_CLIPPED);
  checks.check(`${name} keeps every focus mark whole`, clipped.length === 0, clipped.join('; '));
}

/** The page as it stands, after something on it was opened. */
async function checkHere(checks: Checks, page: Page, name: string) {
  await Bun.sleep(700);
  const findings = await audit(page);
  checks.check(
    `${name} has no serious accessibility problems`,
    findings.length === 0,
    describe(findings),
  );
}

/** A script that is true once a button starting with `text` is on the page. */
const BUTTON_SAYING = (text: string) =>
  `[...document.querySelectorAll('button')].some((b) => b.textContent.trim().startsWith(${JSON.stringify(text)}))`;

const click = (page: Page, text: string) =>
  page.eval(
    `[...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(${JSON.stringify(text)}))?.click()`,
  );

/** The tile board's tiles as drawn now: which tile is in which lane. */
const TILES = `JSON.stringify([...document.querySelectorAll('[data-board-tile]')].map((tile) => tile.dataset.id + ' ' + tile.dataset.lane))`;

/**
 * Bring the tile board into full view: it only moves while it can be seen.
 * On a wide screen it sits on the opening's pinned stage, whole once the
 * promise has come up (78% of the way through the opening, `hero.css`), so
 * scroll to 85%, before the stage is let go; elsewhere the page reads top
 * to bottom and the board itself is scrolled to.
 */
const TO_BOARD = `(() => {
  const stage = document.querySelector('[data-opening-stage]');
  const opening = document.querySelector('[data-opening]');
  if (stage && opening && getComputedStyle(stage).position === 'sticky') {
    const box = opening.getBoundingClientRect();
    window.scrollTo(0, window.scrollY + box.top + 0.85 * (box.height - window.innerHeight));
  } else {
    document.querySelector('[data-board]')?.scrollIntoView({ block: 'center' });
  }
})()`;

/** How many of the tile board's tiles move lane, arrive or leave in four seconds. */
async function tilesChangedIn(page: Page): Promise<number> {
  const before = new Set(JSON.parse(await page.eval<string>(TILES)) as string[]);
  await Bun.sleep(4000);
  const after = JSON.parse(await page.eval<string>(TILES)) as string[];
  return after.filter((tile) => !before.has(tile)).length;
}

/**
 * The landing page's moving tiles under reduced motion (C9): with motion
 * they change every couple of seconds, turning reduced motion on with the
 * page open stills them, and with it on from the start they never move.
 */
async function reducedMotion(checks: Checks, page: Page) {
  const motion = (value: 'reduce' | 'no-preference') =>
    page.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value }],
    });
  await motion('no-preference');
  await page.goto(`${WEB}/`);
  await page.waitFor('!!document.querySelector("[data-board-tile]")', WAIT_MS);
  await page.eval(TO_BOARD);
  const moving = await tilesChangedIn(page);
  await motion('reduce');
  await Bun.sleep(500);
  const stilled = await tilesChangedIn(page);
  checks.check(
    'the landing tiles move, and stop when reduced motion is turned on',
    moving > 0 && stilled === 0,
    `${moving} tiles changed moving, ${stilled} after`,
  );
  await page.goto(`${WEB}/`);
  await page.waitFor('!!document.querySelector("[data-board-tile]")', WAIT_MS);
  await page.eval(TO_BOARD);
  const fromTheStart = await tilesChangedIn(page);
  checks.check(
    'and stay still when it was on from the start',
    fromTheStart === 0,
    `${fromTheStart} tiles changed`,
  );
  await motion('no-preference');
}

async function signedOut(checks: Checks, port: number) {
  const { page, stop } = await startChrome(port, 'a11y-out');
  try {
    await reducedMotion(checks, page);
    await check(checks, page, 'the landing page', '/');
    await check(checks, page, 'the status page', '/status', 'main li h2');
    await check(checks, page, 'sign in', '/login', 'form');
    await check(checks, page, 'trying it without an account', '/try', 'form');
    await check(checks, page, 'sign up', '/signup');
    await check(checks, page, 'a forgotten password', '/forgot-password');
    await check(checks, page, 'resetting a password', '/reset-password?token=not-a-real-token');
    await check(checks, page, 'verifying an address', '/verify-email?token=not-a-real-token');
  } finally {
    page.close();
    stop();
  }
}

export async function a11yJourney(checks: Checks, ports: readonly [number, number, number]) {
  process.stdout.write('Accessibility on every captured page\n');
  await signedOut(checks, ports[2]);
  let owner: Person | undefined;
  let member: Person | undefined;
  try {
    owner = await person(ports[0], 'axeowner');
    member = await person(ports[1], 'axemember');
    await join(owner, member, 'MEMBER');
    const { page, workspaceId } = owner;
    const projectId = await project(owner, 'Checked');
    const { issue } = await api<{ issue: { id: string } }>(
      page,
      `/workspaces/${workspaceId}/projects/${projectId}/issues`,
      'POST',
      { title: 'Every control has a name', priority: 'HIGH' },
    );
    await api(page, `/workspaces/${workspaceId}/issues/${issue.id}/comments`, 'POST', {
      body: `@${member.username} can you check the contrast?`,
    });
    const { document } = await api<{ document: { id: string } }>(
      page,
      `/workspaces/${workspaceId}/documents`,
      'POST',
      { title: 'Notes' },
    );
    const { document: whiteboard } = await api<{ document: { id: string } }>(
      page,
      `/workspaces/${workspaceId}/documents`,
      'POST',
      { title: 'Sketches', kind: 'whiteboard' },
    );
    const ws = `/workspaces/${workspaceId}`;
    // The board rewound to now (R5), once its banner has the record's answer.
    const rewound = `${ws}/projects/${projectId}?at=${new Date().toISOString().slice(0, 19)}Z`;
    const rewoundReady = '[data-rewind-banner] button[aria-pressed]';

    for (const theme of ['paper', 'midnight', 'daylight', 'mist', 'forest']) {
      await api(page, ws, 'PATCH', { theme });
      const on = `on ${theme}`;
      await check(checks, page, `home ${on}`, '/workspaces');
      await check(checks, page, `the board ${on}`, `${ws}/projects/${projectId}`);
      await check(checks, page, `the rewound board ${on}`, rewound, rewoundReady);
      await check(checks, page, `an issue ${on}`, `${ws}/issues/${issue.id}`);
    }
    // More contrast, as the system asks for it, strengthens words and lines on a light and a dark theme.
    await page.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-contrast', value: 'more' }],
    });
    for (const theme of ['paper', 'midnight']) {
      await api(page, ws, 'PATCH', { theme });
      await check(
        checks,
        page,
        `the rewound board on ${theme} with more contrast`,
        rewound,
        rewoundReady,
      );
    }
    await page.send('Emulation.setEmulatedMedia', { features: [] });
    await api(page, ws, 'PATCH', { theme: 'paper' });
    // As the screenshots show them: a description being written.
    await check(checks, page, 'an issue', `${ws}/issues/${issue.id}`);
    await click(page, 'Add a description');
    await checkHere(checks, page, 'an issue with its description being written');
    await check(checks, page, 'a document', `${ws}/documents/${document.id}`);
    await check(checks, page, 'a whiteboard', `${ws}/documents/${whiteboard.id}`);
    await check(checks, page, 'a guide', `/guide/try_document?w=${workspaceId}`);
    await check(checks, page, 'search', `${ws}/search?q=contrast`);
    await check(checks, page, 'people', `${ws}/people`);
    await check(checks, page, 'activity', `${ws}/activity`);
    await check(checks, page, 'meetings', `${ws}/meetings`);
    await check(checks, page, 'the feed', `${ws}/feed`);
    await check(checks, page, 'spaces', `${ws}/spaces`);
    await check(checks, page, 'the calendar', `${ws}/calendar`);
    await check(checks, page, 'insights', `${ws}/insights`);
    await check(checks, page, 'releases', `${ws}/releases`);
    await check(checks, page, 'automations', `${ws}/automations`);
    await check(checks, page, 'the welcome brief', `${ws}/welcome-brief`);
    // Seats and their dates are organization mode's (O8): on first, as an admin would.
    await api(page, `${ws}/organization`, 'PUT', { on: true });
    await check(checks, page, 'seats', `${ws}/seats`);
    await check(checks, page, 'the yearly dates', `${ws}/seats/dates`);
    // The dues record, with a period so its roster and buttons are there to check.
    await api(page, `${ws}/dues`, 'POST', {
      name: 'Dues 2026 to 2027',
      amountMinor: 1500,
      currency: 'GBP',
      dueOn: null,
    });
    await check(checks, page, 'the dues record', `${ws}/seats/dues`);
    // A term budget with spending and income lines, so the summary and both tables are there.
    const today = new Date().toISOString().slice(0, 10);
    await api(page, `${ws}/budgets`, 'POST', {
      name: 'Spring term',
      startsOn: today,
      endsOn: new Date(Date.now() + 120 * 86_400_000).toISOString().slice(0, 10),
      lines: [
        { name: 'Room hire', kind: 'spending', plannedMinor: 50_000 },
        { name: 'Membership dues', kind: 'income', plannedMinor: 80_000 },
      ],
    });
    await check(checks, page, 'the term budget', `${ws}/seats/budget`);
    // The attendance record with an expectation set, then its control opened, as a keeper reads it.
    await api(page, `${ws}/attendance-expectation`, 'PUT', { expectation: 60 });
    await check(checks, page, 'the attendance record', `${ws}/seats/attendance`);
    const expectationSummary = '[data-attendance-expectation] summary';
    await page.waitFor(`!!document.querySelector(${JSON.stringify(expectationSummary)})`, WAIT_MS);
    await page.eval(`document.querySelector(${JSON.stringify(expectationSummary)})?.click()`);
    await checkHere(checks, page, 'the attendance expectation, open');
    // Service hours with an entry logged and a goal set, so the totals, the goal's summary
    // and filter, and the decided tables are there to check.
    await api(page, `${ws}/service-hours-goal`, 'PUT', { hours: 20 });
    await api(page, `${ws}/service-hours`, 'POST', {
      servedOn: new Date().toISOString().slice(0, 10),
      hours: 1.5,
      what: 'Food bank shift',
    });
    await check(checks, page, 'service hours', `${ws}/seats/service-hours`);
    // Sign-up sheets with a sheet whose first shift the reader took, so the card's counts,
    // names, own place and every button are there to check.
    const { sheet } = await api<{ sheet: { id: string; shifts: { id: string }[] } }>(
      page,
      `${ws}/signup-sheets`,
      'POST',
      {
        title: 'Food bank morning',
        heldOn: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
        place: 'St Mary’s hall',
        shifts: [
          { label: 'Sorting tins', startsAt: '09:00', endsAt: '12:00', spots: 3, hours: 3 },
          { label: 'Packing boxes', startsAt: '11:00', endsAt: '13:00', spots: 2, hours: 2 },
          { label: 'Bring a cake', spots: 5, hours: 0.25 },
        ],
      },
    );
    await api(
      page,
      `${ws}/signup-sheets/${sheet.id}/shifts/${sheet.shifts[0]!.id}/signup`,
      'POST',
      {},
    );
    await check(checks, page, 'sign-up sheets', `${ws}/seats/signups`);
    // Self check-in, opened by the meeting's chair: the code shown large, with its buttons.
    // Motions, and so check-in, show where a voting seat is in use.
    await api(page, `${ws}/seats`, 'POST', { name: 'President', voting: true });
    await api(page, `${ws}/meetings`, 'POST', {
      title: 'Club night',
      startsAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    await check(checks, page, 'meetings in organization mode', `${ws}/meetings`);
    await page.waitFor(BUTTON_SAYING('Motions'), WAIT_MS);
    await click(page, 'Motions');
    await page.waitFor(BUTTON_SAYING('Open check-in'), WAIT_MS);
    await click(page, 'Open check-in');
    await page.waitFor(BUTTON_SAYING('Close check-in'), WAIT_MS);
    await checkHere(checks, page, 'a meeting with check-in open');
    await check(checks, page, 'account', '/account');
    await check(checks, page, 'account sign-in', '/account/sign-in');
    await check(checks, page, 'account notifications', '/account/notifications');
    await check(checks, page, 'account data', '/account/data');
    await check(checks, page, 'the first run', '/first-run');
    // The member's inbox, with the mention waiting in it.
    await member.page.goto(`${WEB}/workspaces`);
    await check(checks, member.page, 'home with a mention waiting', '/workspaces');
    await click(member.page, 'Inbox');
    await checkHere(checks, member.page, 'the inbox, open');
  } finally {
    leave([owner, member]);
  }
}
