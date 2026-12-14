/**
 * Safari's engine against a running stack: `bun run smoke:webkit`.
 *
 * The journeys drive Chrome over its DevTools protocol, and their phone runs
 * are Chrome pretending to be an iPhone. This is the same app in WebKit, the
 * engine every iPhone browser uses, through Playwright: once as an iPhone 15
 * (touch, its screen and user agent) and once as desktop Safari. On each,
 * the landing page, the Get started tour and What's new, then a board, must
 * load with no uncaught error, not scroll sideways and not break a short
 * label over two lines. The chat opens; on the iPhone a finger held on a
 * message opens its menu, and on the desktop a right click on a card opens
 * the card's.
 *
 * It signs in to a visitor sandbox through `/try`, which brings a demo
 * board, and posts one chat message there if the room is empty; with
 * SMOKE_WEBKIT_EMAIL and SMOKE_WEBKIT_PASSWORD it signs in to that account
 * instead and changes nothing. SMOKE_WEB_URL and SMOKE_IGNORE_CERT_ERRORS
 * work as they do for the other browser smoke tests. Needs WebKit installed
 * once: `bunx playwright install webkit` (`--with-deps` on Linux).
 */

import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  devices,
  type Locator,
  type Page,
  webkit,
} from 'playwright';
import { BROKEN_LABELS } from '../journeys/broken-labels.ts';
import { Checks } from '../journeys/checks.ts';
import { WEB, WEB_API } from './browser-session.ts';

/** How long a page, a board or a menu may take to appear. */
const WAIT_MS = 20_000;
/** Time for a page to hydrate and settle after it loads. */
const SETTLE_MS = 1500;
/** Longer than the 480 ms a finger rests on a message before its menu opens. */
const HOLD_MS = 900;
const PUBLIC_PAGES = ['/', '/start', '/whats-new'] as const;
const CHAT = 'aside[aria-label="Chat"]';
const MESSAGE_ROW = `${CHAT} [data-message-row]`;
const MENU = '[role="menu"]';

type Kind = 'iPhone' | 'desktop';
type Session = { board: string; throwaway: boolean };
/** A session signed in on one device, carried to the next. */
type Carried = { session: Session; state: Awaited<ReturnType<BrowserContext['storageState']>> };

const CONTEXTS: Record<Kind, BrowserContextOptions> = {
  iPhone: devices['iPhone 15'],
  desktop: devices['Desktop Safari'],
};

/** Uncaught errors on a page, handed over and forgotten each time they are read. */
function errorsOf(page: Page) {
  let errors: string[] = [];
  page.on('pageerror', (error) => {
    errors = [...errors, error.message];
  });
  return () => {
    const seen = errors;
    errors = [];
    return seen;
  };
}

/** The three things every page must get right, in this engine. */
async function pageHealth(checks: Checks, page: Page, label: string, errors: () => string[]) {
  const thrown = errors();
  checks.check(`${label}: no uncaught errors`, thrown.length === 0, thrown.join(' | '));
  const overflow = await page.evaluate<number>(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  );
  checks.check(`${label}: no sideways scroll`, overflow <= 1, `${overflow}px too wide`);
  const broken = await page.evaluate<string[]>(BROKEN_LABELS);
  checks.check(`${label}: no label broken over lines`, broken.length === 0, broken.join(', '));
}

async function visit(page: Page, path: string) {
  await page.goto(`${WEB}${path}`, { waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForTimeout(SETTLE_MS);
}

async function publicPages(checks: Checks, page: Page, kind: Kind, errors: () => string[]) {
  for (const path of PUBLIC_PAGES) {
    await visit(page, path);
    await pageHealth(checks, page, `${kind} ${path}`, errors);
  }
}

/** A visitor sandbox, started as a visitor would: the age and terms box, then the button. */
async function startSandbox(page: Page): Promise<Session> {
  await visit(page, '/try');
  await page.locator('form input[type="checkbox"]').first().check();
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForURL(/\/projects\//, { timeout: WAIT_MS });
  return { board: new URL(page.url()).pathname, throwaway: true };
}

/** Call the API from the page, so the session cookie is the browser's. */
function pageCall<T>(page: Page, path: string, method = 'GET', body?: unknown) {
  return page.evaluate<{ status: number; json: T }>(`fetch(${JSON.stringify(`${WEB_API}${path}`)}, {
    method: ${JSON.stringify(method)}, credentials: 'include',
    headers: { 'content-type': 'application/json' },
    ${body === undefined ? '' : `body: ${JSON.stringify(JSON.stringify(body))},`}
  }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }))`);
}

/** An existing account, signed in from the page; its first board, read and nothing written. */
async function signInAs(page: Page, email: string, password: string): Promise<Session> {
  await visit(page, '/login');
  const login = await pageCall(page, '/auth/login', 'POST', { email, password });
  if (login.status !== 200) throw new Error(`sign-in as ${email}: ${login.status}`);
  const { json: mine } = await pageCall<{ workspaces: { id: string }[] }>(page, '/workspaces');
  const workspace = mine.workspaces[0]?.id;
  if (!workspace) throw new Error(`${email} has no workspace`);
  const { json: held } = await pageCall<{ projects: { id: string; archived: boolean }[] }>(
    page,
    `/workspaces/${workspace}/projects`,
  );
  const project = held.projects.find((p) => !p.archived)?.id;
  if (!project) throw new Error(`${email} has no open project`);
  return { board: `/workspaces/${workspace}/projects/${project}`, throwaway: false };
}

function signIn(page: Page) {
  const email = process.env.SMOKE_WEBKIT_EMAIL;
  const password = process.env.SMOKE_WEBKIT_PASSWORD;
  return email && password ? signInAs(page, email, password) : startSandbox(page);
}

async function openBoard(checks: Checks, page: Page, kind: Kind, board: string) {
  await visit(page, board);
  const shown = await page
    .locator('[data-card]')
    .first()
    .waitFor({ timeout: WAIT_MS })
    .then(() => true)
    .catch(() => false);
  checks.check(`${kind} board: its cards show`, shown);
  await page.waitForTimeout(SETTLE_MS);
}

/** The chat, opened from the top bar unless it is open already; false when it will not open. */
async function openChat(page: Page) {
  const chat = page.locator(CHAT);
  if ((await chat.count()) > 0) return true;
  const toggle = page.locator('[data-chat-toggle]').first();
  if ((await toggle.count()) === 0) return false;
  await toggle.evaluate((el) => (el as unknown as { click(): void }).click());
  return chat
    .waitFor({ timeout: WAIT_MS })
    .then(() => true)
    .catch(() => false);
}

/** A message to hold: one already there, or, in a throwaway sandbox, one posted now. */
async function someMessage(page: Page, throwaway: boolean): Promise<Locator | null> {
  const rows = page.locator(MESSAGE_ROW);
  await rows
    .first()
    .waitFor({ timeout: SETTLE_MS * 2 })
    .catch(() => undefined);
  if ((await rows.count()) > 0) return rows.last();
  if (!throwaway) return null;
  const box = page.locator(`${CHAT} textarea[aria-label^="Message #"]`).first();
  await box.fill('Checking Safari');
  await box.press('Enter');
  return rows
    .first()
    .waitFor({ timeout: WAIT_MS })
    .then(() => rows.last())
    .catch(() => null);
}

/** Some menu on screen; closed ones stay in the page, hidden, so only a shown one counts. */
const menuShows = (page: Page) =>
  page
    .locator(MENU)
    .filter({ visible: true })
    .first()
    .waitFor({ state: 'visible', timeout: WAIT_MS / 4 })
    .then(() => true)
    .catch(() => false);

/**
 * A finger held on a message. Playwright gives WebKit no touch hold, so the
 * pointer events a finger makes are dispatched as the screen would order
 * them: down, a rest past the hold time, up.
 */
async function holdOnMessage(checks: Checks, page: Page, message: Locator) {
  await message.scrollIntoViewIfNeeded();
  const box = await message.boundingBox();
  if (!box) {
    checks.check('iPhone: a finger held on a chat message opens its menu', false, 'not on screen');
    return;
  }
  const finger = {
    pointerType: 'touch',
    isPrimary: true,
    pointerId: 1,
    clientX: box.x + 24,
    clientY: box.y + box.height / 2,
  };
  await message.dispatchEvent('pointerdown', finger);
  await page.waitForTimeout(HOLD_MS);
  await message.dispatchEvent('pointerup', finger);
  checks.check('iPhone: a finger held on a chat message opens its menu', await menuShows(page));
  await page.keyboard.press('Escape');
}

async function rightClickCard(checks: Checks, page: Page) {
  await page.locator('[data-card]').first().click({ button: 'right' });
  checks.check('desktop: a right click on a card opens its menu', await menuShows(page));
  await page.keyboard.press('Escape');
}

async function chatChecks(checks: Checks, page: Page, kind: Kind, session: Session) {
  const opened = await openChat(page);
  checks.check(`${kind}: the chat opens`, opened);
  if (!opened || kind !== 'iPhone') return;
  const message = await someMessage(page, session.throwaway);
  if (message) await holdOnMessage(checks, page, message);
  else process.stdout.write('  --  iPhone: no chat message to hold, skipped\n');
}

/** One device's run: public pages, then the board, its menus and the chat. */
async function runOn(browser: Browser, kind: Kind, checks: Checks, carried?: Carried) {
  const context = await browser.newContext({
    ...CONTEXTS[kind],
    ignoreHTTPSErrors: process.env.SMOKE_IGNORE_CERT_ERRORS === '1',
    storageState: carried?.state,
  });
  try {
    const page = await context.newPage();
    const errors = errorsOf(page);
    await publicPages(checks, page, kind, errors);
    const signedIn = carried?.session ?? (await signIn(page));
    await openBoard(checks, page, kind, signedIn.board);
    await pageHealth(checks, page, `${kind} board`, errors);
    if (kind === 'desktop') await rightClickCard(checks, page);
    await chatChecks(checks, page, kind, signedIn);
    await pageHealth(checks, page, `${kind} board with the chat`, errors);
    return { session: signedIn, state: await context.storageState() };
  } finally {
    await context.close();
  }
}

async function main() {
  process.stdout.write(`WebKit smoke test against ${WEB}\n`);
  const checks = new Checks();
  const browser = await webkit.launch();
  try {
    // The desktop signs in; the iPhone carries on in the same session.
    const desktop = await runOn(browser, 'desktop', checks);
    await runOn(browser, 'iPhone', checks, desktop);
  } catch (error) {
    checks.check('the WebKit run finished', false, (error as Error).message);
  } finally {
    await browser.close();
  }
  process.stdout.write(checks.failures ? `${checks.failures} failed\n` : 'All passed\n');
  process.exit(checks.failures ? 1 : 0);
}

await main();
