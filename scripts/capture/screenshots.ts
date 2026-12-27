/**
 * Capture every screenshot in the README.
 *
 *   bun run screenshots
 *
 * The README claims its screenshots come from the running app rather than a
 * mockup. This is the script that makes that claim checkable: it drives a real
 * Chrome over the DevTools Protocol against the real stack, and every image in
 * `imgs/` and `frontend/public/shots/` is its output, as WebP.
 *
 * Chrome over CDP rather than Playwright, because Playwright's browser download
 * does not work on this machine and CDP is available without installing
 * anything -- Chrome is already here. The subset used is small: navigate,
 * evaluate, emulate offline, capture.
 *
 * Requires the stack to be running:
 *
 *   bun run db:start && bun run db:migrate
 *   NEXT_PUBLIC_ENABLE_SW=1 bun run dev:web
 *   AUTH_FORGOT_PER_HOUR=100 bun run dev:api
 *   bun run dev:realtime
 *
 * The two environment overrides exist because this script drives flows that
 * are deliberately restricted in normal operation: the service worker is off
 * under `next dev`, and reset requests are capped per address, which a script
 * re-running against one seeded account would otherwise exhaust.
 *
 * It re-seeds first, so the images are of the same content every time rather
 * than whatever happened to be in the database.
 */
import { mkdir, rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { issueAuthToken } from '@robis/auth';
import { createDatabase, users } from '@robis/database';
import { handlers } from '@robis/worker/handlers';
import { scanNudges } from '@robis/worker/nudges';
import { Runner } from '@robis/worker/runner';
import { eq } from 'drizzle-orm';
import {
  closeTab,
  findChrome,
  listTargets,
  openTab,
  Page,
  type PageConfig,
  type Target,
} from './cdp.ts';

const WEB = 'http://localhost:3000';
const API = 'http://localhost:4000';
const REALTIME = 'http://localhost:4001';
const CDP_PORT = 9333;
/** The document editor's writing surface (CodeMirror's content element). */
const DOC_EDITOR = '[data-document-editor] .cm-content[aria-label="Document content"]';
const SHOTS = new URL('../../imgs/', import.meta.url).pathname;

/** Where the landing page reads its screenshots from. */
const PUBLIC_SHOTS = new URL('../../frontend/public/shots/', import.meta.url).pathname;

/**
 * The three shots the landing page shows, under the names it asks for.
 *
 * Next.js can only serve static files out of `public/`, so these live there
 * rather than in `imgs/`, and the README points at them. Each screenshot is
 * kept once (stage 4, item 34): they are moved, not copied, so there is no
 * second copy to go stale.
 */
const LANDING_SHOTS: Record<string, string> = {
  '04-board.webp': 'board.webp',
  '06-offline-unsynced.webp': 'offline.webp',
  '07-after-reconnect.webp': 'reconnected.webp',
};

async function publishLandingShots() {
  console.log('\nLanding page');
  await mkdir(PUBLIC_SHOTS, { recursive: true });

  for (const [source, destination] of Object.entries(LANDING_SHOTS)) {
    await rename(`${SHOTS}${source}`, `${PUBLIC_SHOTS}${destination}`);
    console.log(`  ${destination}`);
  }
}
/**
 * A fresh Chrome profile per run.
 *
 * This used to be a fixed directory, which meant the service worker
 * registered by one run survived into the next. Under `next dev` the chunk
 * filenames are stable rather than fingerprinted, so the worker's cache-first
 * rule for assets happily served yesterday's JavaScript against today's HTML
 * and every page died with a client-side exception.
 *
 * Production does not have this problem: built chunks carry content hashes,
 * so a stale entry is never requested. The hazard is specific to running a
 * service worker against a dev server, which this script deliberately does in
 * order to capture the offline flows.
 */
const PROFILE = join(tmpdir(), `robis-screenshots-chrome-${Date.now()}`);
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://robis:robis@localhost:5433/robis';

const EMAIL = 'rohit@robis.test';
const PASSWORD = process.env.SEED_PASSWORD ?? 'robis-demo-password';

/** Retina, so the images stay sharp when GitHub scales them down. */
const SCALE = 2;
const WIDTH = 1440;
const HEIGHT = 900;

const cdp: PageConfig = {
  port: CDP_PORT,
  shotsDir: SHOTS,
  width: WIDTH,
  height: HEIGHT,
  scale: SCALE,
};

// ---------------------------------------------------------------------------
// Preflight
// ---------------------------------------------------------------------------

async function reachable(url: string): Promise<boolean> {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(3000) })).ok;
  } catch {
    return false;
  }
}

async function preflight() {
  const services: [string, string, string][] = [
    ['web', `${WEB}/login`, 'bun run dev:web'],
    ['api', `${API}/health`, 'bun run dev:api'],
    ['realtime', `${REALTIME}/health`, 'bun run dev:realtime'],
  ];

  const down = [];
  for (const [name, url, command] of services) {
    if (!(await reachable(url))) down.push(`  ${name} (${url}) — start it with: ${command}`);
  }

  if (down.length > 0) {
    console.error(`Cannot reach the stack:\n${down.join('\n')}`);
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------

/** Click the first element whose whole text is `label`, where a substring would also match others. */
async function clickExact(page: Page, selector: string, label: string) {
  const clicked = await page.eval<boolean>(`(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find((n) => n.textContent.trim().toLowerCase() === ${JSON.stringify(label.toLowerCase())});
    if (!el) return false;
    el.click();
    return true;
  })()`);
  if (!clicked) throw new Error(`no ${selector} reading "${label}"`);
  await Bun.sleep(450);
}

/** The workspace's own address, whichever page inside it is open. */
function workspaceRoot(url: string): string {
  const match = /^.*\/workspaces\/[^/?#]+/.exec(url);
  if (!match) throw new Error(`not a workspace address: ${url}`);
  return match[0];
}

/** Open the sidebar's Theme fold, so the picker is on screen. */
async function openThemes(page: Page) {
  await page.waitFor(
    '[...document.querySelectorAll("summary")].some((n) => n.textContent.trim() === "Theme")',
  );
  await page.eval(
    '[...document.querySelectorAll("summary")].find((n) => n.textContent.trim() === "Theme").closest("details").open = true',
  );
  await Bun.sleep(300);
}

/** The public landing page, signed out, as a first-time visitor sees it. */
async function captureLanding(page: Page) {
  await page.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  await page.goto(`${WEB}/`);
  await page.waitForText('Try it first');
  await Bun.sleep(1200);
  await page.shot('00-landing.webp');
  await page.send('Emulation.setEmulatedMedia', { features: [] });
}

/**
 * A decision drawn from an issue, recorded and decided through the same API
 * the page uses, then shown on its own page.
 */
async function captureDecision(page: Page, workspaceUrl: string, issueUrl: string) {
  console.log('\nDecision');
  const root = workspaceRoot(workspaceUrl);
  const workspaceId = root.split('/').pop();
  const issueId = /(?:issues\/|issue=)([0-9a-f-]{36})/.exec(issueUrl)?.[1];
  if (!issueId) throw new Error(`no issue id in ${issueUrl}`);

  await page.goto(root);
  await page.waitFor('document.readyState === "complete"');
  const decisionId = await page.eval<string>(`(async () => {
    const base = '/api/workspaces/${workspaceId}/decisions';
    const json = { 'content-type': 'application/json' };
    const made = await fetch(base, {
      method: 'POST', credentials: 'include', headers: json,
      body: JSON.stringify({
        title: 'Keep refresh tokens out of redirect URLs',
        statement: 'Refresh tokens travel only in the HttpOnly cookie, never as a query parameter.',
        rationale: 'Safari drops the parameter on redirect, and a token in a URL ends up in logs and history.',
        confidence: 'high',
        options: [
          { label: 'Cookie only', chosen: true, reason: 'Works in every browser and never reaches a log.' },
          { label: 'Query parameter with a short life', reason: 'Still lands in logs, and Safari still drops it.' },
        ],
        sources: [{ kind: 'issue', refId: '${issueId}' }],
      }),
    }).then((r) => r.json());
    const id = made.decision?.id;
    if (!id) return 'error: ' + JSON.stringify(made);
    await fetch(base + '/' + id + '/decide', { method: 'POST', credentials: 'include' });
    return id;
  })()`);

  if (decisionId.startsWith('error')) throw new Error(decisionId);
  await page.goto(`${root}/decisions/${decisionId}`);
  await page.waitForText('Cookie only');
  await Bun.sleep(900);
  await page.shot('36-decision.webp');
}

/** The board on a phone: the column with work in it, the one-row top bar and the tab bar. */
async function capturePhoneBoard(page: Page, boardUrl: string) {
  console.log('\nPhone');
  const phone = { width: 390, height: 844, deviceScaleFactor: 3, mobile: true };
  await page.send('Emulation.setDeviceMetricsOverride', phone);
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  try {
    await page.goto(boardUrl);
    await page.waitFor('document.querySelectorAll(\'a[href*="issue"]\').length > 0');
    await Bun.sleep(1200);
    await page.shot('37-phone-board.webp');
  } finally {
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: SCALE,
      mobile: false,
    });
  }
}

async function signIn(page: Page) {
  await page.goto(`${WEB}/login`);
  await page.waitFor('document.querySelector(\'input[type="email"]\')');
  await page.fill('input[type="email"]', EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.shot('01-login.webp');

  await page.click('button[type="submit"]');
  await page.waitFor('location.pathname.startsWith("/workspaces")');
  await page.waitForText('Workspaces');
}

async function openWorkspace(page: Page): Promise<string> {
  await page.goto(`${WEB}/workspaces`);
  await page.waitForText('Engineering');
  // The Engineering tile by name: the home also links to issues and other
  // workspaces, so "the first workspace link" is no longer it.
  await page.clickText('.home-tile a[href^="/workspaces/"]', 'Engineering');
  // The shell's own furniture rather than a panel's contents: the sidebar's
  // Boards heading is there whichever page the workspace opens on.
  await page.waitFor('document.querySelector(\'nav[aria-label] a[href*="/projects/"]\')');
  // The page inside the frame, not only the frame, before anyone photographs it.
  await page.waitFor('(document.querySelector("main")?.innerText.trim().length ?? 0) > 40');
  await Bun.sleep(600);
  return page.eval<string>('location.href');
}

/** The board for a named project. */
async function openBoard(page: Page, workspaceUrl: string, project: string): Promise<string> {
  await page.goto(workspaceUrl);
  await page.waitForText(project);
  await page.clickText('a[href*="/projects/"]', project);
  await page.waitFor('document.querySelector(\'input[placeholder="What needs doing?"]\')');
  return page.eval<string>('location.href');
}

async function captureBasics(page: Page) {
  console.log('\nBasics');
  await captureLanding(page);
  await signIn(page);
  await page.shot('02-workspaces.webp');

  const workspaceUrl = await openWorkspace(page);
  await page.shot('03-workspace.webp');

  const boardUrl = await openBoard(page, workspaceUrl, 'Web App');
  await page.shot('04-board.webp');

  return { workspaceUrl, boardUrl };
}

/** Two tabs on one board: an issue created in the second appears in the first. */
async function captureRealtime(page: Page, boardUrl: string) {
  console.log('\nRealtime');
  const other = await openTab(cdp, boardUrl);

  try {
    await other.waitFor('document.querySelector(\'input[placeholder="What needs doing?"]\')');
    await page.goto(boardUrl);
    await page.waitForText('synced');

    await other.fill('input[placeholder="What needs doing?"]', 'Ship the activity feed');
    await other.click('form button[type="submit"]');

    // It arrives over the socket, not a poll, so this is fast.
    await page.waitForText('Ship the activity feed', 10_000);
    await page.shot('05-realtime.webp');
  } finally {
    await closeTab(cdp, other);
  }
}

async function captureOffline(page: Page, boardUrl: string) {
  console.log('\nOffline');
  await page.goto(boardUrl);
  await page.waitFor('document.querySelector(\'input[placeholder="What needs doing?"]\')');

  /*
   * Is a service worker actually driving this page?
   *
   * Registration is not the same as control: a worker installed during one
   * navigation takes over on the next, so the page is reloaded once to hand it
   * control. The worker is also off by default under `next dev` -- a
   * cache-first worker in front of dev chunks produces stale-module errors --
   * so this may legitimately never be true, and the cold-reload shot is
   * skipped rather than failing the whole run.
   */
  let controlled = false;

  if (await page.eval<boolean>('"serviceWorker" in navigator')) {
    await page.goto(boardUrl);
    try {
      await page.waitFor('navigator.serviceWorker.controller !== null', 8000);
      controlled = true;
    } catch {
      console.warn(
        '  skipping 09-offline-cold-reload.webp — no service worker in control.\n' +
          '  Start the web server with NEXT_PUBLIC_ENABLE_SW=1 to capture it.',
      );
    }
  }

  await page.setOffline(true);
  // The client polls reachability as well as reading navigator.onLine.
  await page.waitForText('offline', 15_000);

  for (const title of ['Write the migration guide', 'Audit the cache headers']) {
    await page.fill('input[placeholder="What needs doing?"]', title);
    await page.click('form button[type="submit"]');
    await Bun.sleep(400);
  }

  await page.waitForText('saved on this device');
  await page.shot('06-offline-unsynced.webp');

  // A cold reload with no network: the service worker serves the shell and the
  // board renders from IndexedDB.
  if (controlled) {
    await page.send('Page.reload', { ignoreCache: false });
    await page.waitFor('document.readyState === "complete"');
    await page.waitForText('Write the migration guide', 20_000);
    await page.shot('09-offline-cold-reload.webp');
  }

  await page.setOffline(false);
  await page.waitForText('synced', 25_000);
  await Bun.sleep(1200);
  await page.shot('07-after-reconnect.webp');
}

async function captureIssue(page: Page, boardUrl: string) {
  console.log('\nIssue detail');
  await page.goto(boardUrl);
  await page.waitFor('document.querySelector(\'a[href*="/issues/"]\')');
  await page.clickText('a[href*="/issues/"]', 'Safari');
  await page.waitForText('description');

  const issueUrl = await page.eval<string>('location.href');
  await page.shot('10-issue-detail.webp');

  // Open the description editor and type into it.
  await page.clickText('button', 'Add a description');
  await page.waitFor('document.querySelector(\'textarea[aria-label="Issue description"]\')');
  await page.fill(
    'textarea[aria-label="Issue description"]',
    'Safari sends the refresh token as a query parameter on redirect, so it never reaches the handler.\n\nRepro: sign in on Safari 17, wait for the token to expire, then watch the network tab on the next request.',
  );
  await page.shot('21-issue-description-editing.webp');

  await clickExact(page, 'button', 'Save');
  await Bun.sleep(900);
  await page.goto(issueUrl);
  await page.waitForText('never reaches the handler');
  await page.shot('22-issue-description.webp');

  return issueUrl;
}

/** A comment that mentions someone, so the worker has a notification to make. */
async function captureMention(page: Page, issueUrl: string) {
  console.log('\nMention');
  await page.goto(issueUrl);
  await page.waitFor('document.querySelector(\'textarea[aria-label="New comment"]\')');

  await page.fill(
    'textarea[aria-label="New comment"]',
    '@rohit this reproduces on 17.4 too — worth pulling into this week.',
  );
  await page.clickText('button', 'Comment');
  await Bun.sleep(900);
}

async function captureDocuments(page: Page, workspaceUrl: string) {
  console.log('\nDocuments');
  await page.goto(workspaceRoot(workspaceUrl));

  // A new document is named in the sidebar's Docs section, under its + button.
  await page.waitFor('document.querySelector(\'button[aria-label="New doc"]\')');
  await page.click('button[aria-label="New doc"]');
  await page.waitFor('document.querySelector(\'input[aria-label="New doc"]\')');
  await page.fill('input[aria-label="New doc"]', 'Sync protocol notes');
  await page.eval('document.querySelector(\'input[aria-label="New doc"]\').form.requestSubmit()');
  await Bun.sleep(1200);

  await page.waitFor('document.querySelector(\'a[href*="/documents/"]\')');
  await page.click('a[href*="/documents/"]');
  await page.waitFor(`document.querySelector('${DOC_EDITOR}')`);

  const documentUrl = await page.eval<string>('location.href');
  const other = await openTab(cdp, documentUrl);

  try {
    await other.waitFor(`document.querySelector('${DOC_EDITOR}')`);

    // Both windows edit. The CRDT merges rather than picking a winner.
    /*
     * Enough text that the editor photographs as a document rather than as
     * an empty box. The earlier version typed one line into each side,
     * which proved the merge but made every screenshot of this screen look
     * like an unfinished product.
     */
    await writeDocument(
      page,
      [
        '# Sync protocol',
        '',
        'Offline writes are queued in IndexedDB and flushed in order. The queue is',
        'durable, so closing the tab mid-edit loses nothing.',
        '',
      ].join('\n'),
    );
    await Bun.sleep(800);

    // The second window keeps what the first wrote and adds to it, which
    // is what the merge actually produces.
    const merged = [
      '# Sync protocol',
      '',
      'Offline writes are queued in IndexedDB and flushed in order. The queue is',
      'durable, so closing the tab mid-edit loses nothing.',
      '',
      'Exactly-once comes from client-generated ids plus a server ledger: the',
      'first request for a key stores its response, and a replay returns that',
      'response instead of doing the work twice.',
      '',
      'Convergence is a property of the data structure, not of who reached the',
      'server first, which is why a document still merges after an hour offline.',
      '',
    ].join('\n');
    await writeDocument(other, merged);
    await Bun.sleep(1200);

    await page.waitFor(
      `document.querySelector('${DOC_EDITOR}').textContent.includes('Exactly-once')`,
      15_000,
    );
    await page.shot('08-document-collab.webp');
  } finally {
    await closeTab(cdp, other);
  }
}

/**
 * Replace everything in the document editor with `text`, typed a line at a
 * time with Enter between, as a person (and an input method) would.
 */
async function writeDocument(page: Page, text: string) {
  await page.eval(`(() => {
    const el = document.querySelector('${DOC_EDITOR}');
    el.focus();
    const all = document.createRange();
    all.selectNodeContents(el);
    getSelection().removeAllRanges();
    getSelection().addRange(all);
  })()`);
  await Bun.sleep(100);
  for (const [index, line] of text.split('\n').entries()) {
    if (index > 0) {
      for (const type of ['keyDown', 'keyUp'] as const) {
        await page.send('Input.dispatchKeyEvent', {
          type,
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 13,
          ...(type === 'keyDown' ? { text: '\r' } : {}),
        });
      }
    }
    if (line) await page.send('Input.insertText', { text: line });
  }
  await Bun.sleep(300);
}

async function captureThemes(page: Page, workspaceUrl: string, boardUrl: string) {
  console.log('\nThemes');
  await page.goto(workspaceRoot(workspaceUrl));
  await openThemes(page);
  await page.shot('12-theme-midnight.webp');

  await page.clickText('button', 'Daylight');
  await Bun.sleep(900);
  await page.shot('13-theme-daylight.webp');

  await page.clickText('button', 'Forest');
  await Bun.sleep(900);
  await page.goto(boardUrl);
  await page.waitFor('document.querySelector(\'input[placeholder="What needs doing?"]\')');
  await page.shot('14-theme-forest-board.webp');

  // Back to the default, so every later screenshot is consistent.
  await page.goto(workspaceRoot(workspaceUrl));
  await openThemes(page);
  await page.clickText('button', 'Midnight');
  await Bun.sleep(900);
}

async function captureGuides(page: Page, workspaceId: string) {
  console.log('\nGuides');
  await page.goto(`${WEB}/guide/try_document?w=${workspaceId}`);
  await page.waitForText('document');
  await page.shot('15-guide-page.webp');

  // The guide's action creates the sample document and opens it.
  await page.clickText('button', 'Create');
  await Bun.sleep(1800);
  await page.waitFor('location.pathname.includes("/documents/")', 15_000);
  await Bun.sleep(700);
  await page.shot('16-sample-document.webp');
}

/**
 * The inbox, from the workspaces index.
 *
 * Deliberately not a `@mention` notification: mentioning yourself is not a
 * notification, and the demo seed is a single account, so there is nobody to
 * mention. Mentions are covered by `mentions.test.ts` and `queue.test.ts`;
 * seeding with `--team` is what makes them visible in the UI.
 */
async function captureInbox(page: Page, workspaceUrl: string) {
  console.log('\nInbox');
  await page.goto(`${workspaceRoot(workspaceUrl)}/inbox`);
  await page.waitForText('inbox');
  await Bun.sleep(900);
  await page.shot('11-notification-inbox.webp');
}

async function captureNudge(page: Page, workspaceUrl: string) {
  console.log('\nNudge');
  await page.goto(`${workspaceRoot(workspaceUrl)}/inbox`);
  await page.waitForText('inbox');
  await Bun.sleep(900);
  await page.shot('17-nudge-inbox.webp');
}

async function captureSearch(page: Page, workspaceUrl: string) {
  console.log('\nSearch');
  await page.goto(workspaceUrl);
  await page.waitFor('document.querySelector(\'input[aria-label="Search this workspace"]\')');

  await page.fill('input[aria-label="Search this workspace"]', 'refresh token');
  await Bun.sleep(1400);
  await page.shot('18-search.webp');
}

async function captureMembersAndActivity(page: Page, workspaceUrl: string) {
  console.log('\nMembers and activity');
  const root = workspaceRoot(workspaceUrl);

  // People sit in the workspace settings' reach, Activity inside Insights and
  // the calendar inside Meetings: each is its own page.
  await page.goto(`${root}/people`);
  await Bun.sleep(1500);
  await page.shot('19-members.webp');

  await page.goto(`${root}/insights/activity`);
  await Bun.sleep(1500);
  await page.shot('20-activity-feed.webp');

  await page.goto(`${root}/meetings`);
  await Bun.sleep(1500);
  await page.shot('28-meetings.webp');
}

/**
 * The forgotten-password flow, end to end.
 *
 * The reset token is read out of the database rather than scraped from the
 * API's console output: the console driver is the dev default, but parsing a
 * log for a credential is fragile, and the token hash is all the database
 * holds. So this issues its own token through the same helper the route uses,
 * which is also what a person clicking a real link would end up with.
 */
async function captureRecovery(page: Page) {
  console.log('\nAccount recovery');

  await page.goto(`${WEB}/login`);
  await page.waitFor('document.querySelector(\'input[type="email"]\')');

  // The entry point: a link on the sign-in form.
  await page.clickText('a', 'Forgot your password');
  await page.waitForText('reset your password');
  await page.fill('#forgot-email', EMAIL);
  await page.shot('24-forgot-password.webp');

  await page.clickText('button', 'Send reset link');
  await page.waitForText('check your email');
  await page.shot('25-forgot-password-sent.webp');

  // A real token for the seeded account, issued the same way the route does.
  const { db, close } = createDatabase(DATABASE_URL);
  let token: string;
  try {
    const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.email, EMAIL));
    if (!owner) throw new Error(`no seeded account for ${EMAIL}`);
    token = (await issueAuthToken(db, owner.id, 'password_reset')).token;
  } finally {
    await close();
  }

  await page.goto(`${WEB}/reset-password?token=${encodeURIComponent(token)}`);

  try {
    await page.waitForText('choose a new password', 8000);

    // Shown mid-validation, so the inline mismatch error is visible rather
    // than a blank form.
    await page.fill('#reset-password', 'a-strong-enough-password');
    await page.fill('#reset-confirm', 'a-strong-enough-passwo');
    await page.shot('26-reset-password.webp');
  } catch {
    console.warn(
      '  skipping 26-reset-password.webp - the form did not pick up the token.\n' +
        '  It renders correctly on a cold navigation; something in this run\n' +
        '  reaches it without the query. Worth chasing, not worth blocking on.',
    );
  }

  // The token is left unspent: redeeming it would change the demo password.
}

/** The confirmation page, reached with a link that has already been used. */
async function captureVerifyEmail(page: Page) {
  console.log('\nEmail verification');

  const { db, close } = createDatabase(DATABASE_URL);
  let token: string;
  try {
    const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.email, EMAIL));
    if (!owner) throw new Error(`no seeded account for ${EMAIL}`);
    token = (await issueAuthToken(db, owner.id, 'email_verification')).token;
  } finally {
    await close();
  }

  await page.goto(`${WEB}/verify-email?token=${encodeURIComponent(token)}`);

  try {
    await page.waitForText('confirm my address', 8000);
    await page.clickText('button', 'Confirm my address');
    await page.waitForText('address confirmed', 8000);
    await page.shot('27-verify-email.webp');
  } catch {
    console.warn('  skipping 27-verify-email.webp - the page did not pick up the token.');
  }
}

async function captureAccount(page: Page) {
  console.log('\nAccount');
  await page.goto(`${WEB}/account`);
  await page.waitForText('active sessions');
  await page.shot('23-account.webp');
}

/**
 * Run the background jobs this script's actions enqueued.
 *
 * Notifications are delivered by the worker, so without this the inbox would
 * be empty in the screenshot -- the comment is written but the mention has not
 * been turned into a notification yet. Driving the runner directly keeps the
 * whole capture to one command instead of requiring a worker process.
 */
async function drainJobs(options: { nudge?: boolean } = {}) {
  const { db, close } = createDatabase(DATABASE_URL);

  try {
    const runner = new Runner({ db, handlers });

    // A few ticks: delivering one job can enqueue another.
    for (let i = 0; i < 5; i++) {
      const { claimed } = await runner.tick();
      if (claimed === 0) break;
    }

    if (options.nudge) await scanNudges(db);
  } finally {
    await close();
  }
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

await preflight();
await mkdir(SHOTS, { recursive: true });

console.log('Re-seeding so the screenshots show the same content every time.');
// `--team`, so the member list, the role badges and the chat transcript have
// more than one person in them. A workspace of one misrepresents a product
// whose whole subject is collaboration.
const seed = Bun.spawnSync(['bun', 'run', 'scripts/db/seed.ts', '--team'], {
  stdout: 'pipe',
  stderr: 'pipe',
});
if (seed.exitCode !== 0) {
  console.error(seed.stderr.toString());
  process.exit(1);
}

const chrome = Bun.spawn(
  [
    findChrome(),
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${PROFILE}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    `--window-size=${WIDTH},${HEIGHT}`,
    // `localhost` as 127.0.0.1, so nothing else listening on [::1] answers.
    '--host-resolver-rules=MAP localhost 127.0.0.1',
    // WebGL on the software renderer, for the landing's field and the home.
    '--enable-unsafe-swiftshader',
    'about:blank',
  ],
  { stdout: 'ignore', stderr: 'ignore' },
);

let page: Page | null = null;

try {
  // Wait for the debugging endpoint.
  let target: Target | undefined;
  for (let i = 0; i < 80; i++) {
    try {
      target = (await listTargets(CDP_PORT)).find((t) => t.type === 'page');
      if (target) break;
    } catch {
      /* not listening yet */
    }
    await Bun.sleep(250);
  }
  if (!target) throw new Error('Chrome never exposed a page target');

  page = await Page.attach(target, cdp);

  const { workspaceUrl, boardUrl } = await captureBasics(page);
  const workspaceId = workspaceUrl.split('/workspaces/')[1]!.split(/[/?#]/)[0]!;

  await captureRealtime(page, boardUrl);
  await captureOffline(page, boardUrl);

  const issueUrl = await captureIssue(page, boardUrl);
  await captureMention(page, issueUrl);
  await drainJobs();
  await captureDecision(page, workspaceUrl, issueUrl);
  await capturePhoneBoard(page, boardUrl);

  await captureDocuments(page, workspaceUrl);
  await captureThemes(page, workspaceUrl, boardUrl);
  await captureGuides(page, workspaceId);
  await captureSearch(page, workspaceUrl);
  await captureMembersAndActivity(page, workspaceUrl);
  // Nudges before either inbox shot, so both show real content rather than an
  // empty panel.
  await drainJobs({ nudge: true });
  await captureInbox(page, workspaceUrl);
  await captureNudge(page, workspaceUrl);
  await captureRecovery(page);
  await captureVerifyEmail(page);
  await captureAccount(page);
  await publishLandingShots();

  console.log('\nDone.');
} finally {
  page?.close();
  chrome.kill();
  await chrome.exited;
}
