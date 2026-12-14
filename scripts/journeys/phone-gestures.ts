/**
 * More of a phone in the hand (phone.ts): a board card held still and let
 * go opens a menu that moves it in one tap, and the panels that come in
 * from an edge (the chat, Sapha, the menu) swipe back to it.
 */

import type { Page } from '../capture/cdp.ts';
import { WAIT_MS } from '../smoke/browser-input.ts';
import { WEB } from '../smoke/browser-session.ts';
import type { Checks } from './checks.ts';
import { api } from './people.ts';
import { carry, fingers, type Point, swipe, tap, touch } from './phone-touch.ts';

const MENU = 'dialog.action-sheet[open]';
const PHONE = { width: 390, height: 844, deviceScaleFactor: 3, mobile: true };
/** How far above the screen's bottom edge the held finger rests: inside its scrolling band. */
const EDGE_GAP = 28;

/** How far everything above a card has scrolled, so any of it moving shows. */
const scrolledAbove = (page: Page, card: string) =>
  page.eval<number>(`(() => {
    let sum = window.scrollY;
    for (let n = document.querySelector('${card}')?.parentElement; n; n = n.parentElement) sum += n.scrollTop;
    return sum;
  })()`);

/** Whether anything above a card still has room to scroll down. */
const roomBelow = (page: Page, card: string) =>
  page.eval<boolean>(`(() => {
    const room = (n) => n.scrollHeight - n.clientHeight - n.scrollTop > 4;
    for (let n = document.querySelector('${card}')?.parentElement; n; n = n.parentElement) {
      const o = getComputedStyle(n).overflowY;
      if ((o === 'auto' || o === 'scroll') && room(n)) return true;
    }
    return room(document.scrollingElement);
  })()`);

/**
 * Hold a card still past the lift, then let go where it was. `byEdge`
 * first shortens the screen so the finger rests just above its bottom
 * edge, where a carried card would scroll the board.
 */
async function hold(page: Page, card: string, byEdge = false) {
  const at = await page.eval<Point & { bar: number }>(`(() => {
    const card = document.querySelector('${card}');
    card.scrollIntoView({ block: 'start', inline: 'start' });
    const b = card.getBoundingClientRect();
    // The tab bar is under the board's scrolling band, so the band's edge is above it.
    const bar = document.querySelector('.app-tabs')?.getBoundingClientRect().height ?? 0;
    return { x: b.left + b.width / 2, y: b.top + 12, bar };
  })()`);
  if (byEdge) {
    await page.send('Emulation.setDeviceMetricsOverride', {
      ...PHONE,
      height: Math.round(at.y + EDGE_GAP + at.bar),
    });
  }
  await Bun.sleep(300);
  const room = await roomBelow(page, card);
  const before = await scrolledAbove(page, card);
  await touch(page, 'touchStart', at);
  await Bun.sleep(700);
  const scrolled = (await scrolledAbove(page, card)) !== before;
  await touch(page, 'touchEnd');
  if (byEdge) await page.send('Emulation.setDeviceMetricsOverride', PHONE);
  return { at, scrolled, room };
}

/** The middle of the menu's row that starts with `label`. */
const rowAt = (page: Page, label: string) =>
  page.eval<Point | null>(`(() => {
    const row = [...document.querySelectorAll('${MENU} button')].find((b) => b.textContent.trim().startsWith('${label}'));
    if (!row) return null;
    const b = row.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  })()`);

const shows = (page: Page, test: string, ms = 4000) =>
  page
    .waitFor(test, ms)
    .then(() => true)
    .catch(() => false);

/**
 * Held still and let go, a card opens its menu rather than dropping or
 * opening; a tap on Done moves it there, and it stays after a reload;
 * Cancel leaves it be.
 */
export async function holdForMenu(checks: Checks, page: Page, board: string, issueId: string) {
  await page.goto(`${WEB}${board}`);
  const card = `li[data-card="${issueId}"]`;
  await page.waitFor(`!!document.querySelector('${card}')`, WAIT_MS);
  await Bun.sleep(600);
  const { scrolled, room } = await hold(page, card, true);
  const opened = await shows(page, `!!document.querySelector('${MENU}')`);
  await Bun.sleep(350);
  const peeked = await page.eval<boolean>(`location.search.includes('issue=')`);
  const shots = process.env.PHONE_SHOTS;
  if (shots) {
    const { data } = await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
    await Bun.write(`${shots}/phone-card-menu.png`, Buffer.from(data, 'base64'));
  }
  const done = await rowAt(page, 'Done');
  if (done) await tap(page, done);
  const shut = await shows(page, `!document.querySelector('${MENU}')`);
  const moved = await shows(page, `document.querySelector('${card}')?.dataset.status === 'DONE'`);
  await Bun.sleep(1200);
  await page.goto(`${WEB}${board}`);
  await page.waitFor(`!!document.querySelector('${card}')`, WAIT_MS).catch(() => undefined);
  const kept = await page.eval<string>(`document.querySelector('${card}')?.dataset.status ?? ''`);
  await Bun.sleep(600);
  await hold(page, card);
  await shows(page, `!!document.querySelector('${MENU}')`);
  await Bun.sleep(350);
  const cancel = await rowAt(page, 'Cancel');
  if (cancel) await tap(page, cancel);
  const cancelled = await shows(page, `!document.querySelector('${MENU}')`);
  const still = await page.eval<string>(`document.querySelector('${card}')?.dataset.status ?? ''`);
  await Bun.sleep(400);
  await hold(page, card);
  await shows(page, `!!document.querySelector('${MENU}')`);
  await Bun.sleep(350);
  // A tap on the dimmed page above the menu puts it away.
  await tap(page, { x: 195, y: 80 });
  const tappedAway = await shows(page, `!document.querySelector('${MENU}')`);
  await Bun.sleep(100);
  const refocused = await page.eval<boolean>(`document.activeElement?.matches('${card}') ?? false`);
  await Bun.sleep(400);
  await hold(page, card);
  await shows(page, `!!document.querySelector('${MENU}')`);
  await Bun.sleep(350);
  const handle = await page.eval<Point>(`(() => {
    const b = document.querySelector('${MENU}').getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + 12 };
  })()`);
  await touch(page, 'touchStart', handle);
  await carry(page, handle, { x: handle.x + 3, y: handle.y + 220 }, 15);
  await touch(page, 'touchEnd');
  const swipedDown = await shows(page, `!document.querySelector('${MENU}')`);

  // Its priority in one tap: High, and the issue is high.
  await Bun.sleep(400);
  await hold(page, card);
  await shows(page, `!!document.querySelector('${MENU}')`);
  await Bun.sleep(350);
  const high = await rowAt(page, 'High');
  if (high) await tap(page, high);
  const ws = board.split('/projects/')[0]!;
  let madeHigh = false;
  for (let tries = 0; tries < 20 && !madeHigh; tries++) {
    const { issue } = await api<{ issue: { priority: string } }>(page, `${ws}/issues/${issueId}`);
    madeHigh = issue.priority === 'HIGH';
    if (!madeHigh) await Bun.sleep(250);
  }
  checks.check('a tap on High in the menu makes the card high priority', madeHigh);

  // Take it: the card is yours, as I does from the keyboard.
  await Bun.sleep(400);
  await hold(page, card);
  await shows(page, `!!document.querySelector('${MENU}')`);
  await Bun.sleep(350);
  const take = await rowAt(page, 'Take it');
  if (take) await tap(page, take);
  let taken = false;
  for (let tries = 0; tries < 20 && !taken; tries++) {
    const { issue } = await api<{ issue: { assigneeId: string | null } }>(
      page,
      `${ws}/issues/${issueId}`,
    );
    taken = issue.assigneeId !== null;
    if (!taken) await Bun.sleep(250);
  }
  checks.check('a tap on Take it in the menu gives the card to you', taken);

  // A second finger on another card while one is lifted leaves the first in charge:
  // let go, the card is not left faded as if still being carried.
  await Bun.sleep(400);
  const at = await page.eval<Point>(`(() => {
    const b = document.querySelector('${card}').getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + 12 };
  })()`);
  await fingers(page, 'touchStart', [at]);
  await Bun.sleep(700);
  await fingers(page, 'touchStart', [at, { x: at.x, y: at.y + 160 }]);
  await Bun.sleep(150);
  await fingers(page, 'touchEnd', []);
  await shows(page, `!!document.querySelector('${MENU}')`, 1500);
  await page.eval(`document.querySelector('${MENU}')?.close()`);
  await Bun.sleep(400);
  const unstuck = await page.eval<boolean>(
    `!document.querySelector('${card}').className.includes('opacity-40')`,
  );
  checks.check('a card held still and let go opens its menu', opened && !peeked);
  checks.check(
    'held still by the edge, the board does not scroll itself',
    room && !scrolled,
    room ? 'it scrolled' : 'nothing had room to scroll, so this proved nothing',
  );
  checks.check('a tap on Done in the menu moves the card there', shut && moved);
  checks.check('and it stays there after a reload', kept === 'DONE', kept);
  checks.check(
    'Cancel shuts the menu and leaves the card be',
    cancelled && still === 'DONE',
    still,
  );
  checks.check('a tap above the menu puts it away', tappedAway);
  checks.check('swiped down by its handle, the menu goes', swipedDown);
  checks.check('a second finger never leaves a lifted card stuck', unstuck);
  checks.check('and focus goes back to the card', refocused);
}

/** Swiped back towards its edge, a panel that came in from there closes. */
async function swipedShut(page: Page, panel: string, share: number, from: 'top' | 'middle') {
  const start = await page.eval<{ at: Point; width: number }>(`(() => {
    const b = document.querySelector('${panel}').getBoundingClientRect();
    const y = ${from === 'top' ? 'b.top + 24' : 'b.top + b.height / 3'};
    return { at: { x: b.left + b.width * ${share < 0 ? 0.8 : 0.3}, y }, width: b.width };
  })()`);
  await swipe(page, start.at, start.width * share);
  return shows(page, `!document.querySelector('${panel}')`);
}

/** The chat, the menu and Sapha, each swiped back to its edge on a phone. */
export async function swipeSheetsAway(checks: Checks, page: Page, board: string) {
  // A message in the room, to swipe left and answer.
  const ws = board.split('/projects/')[0]!;
  const { channels } = await api<{ channels: { id: string }[] }>(page, `${ws}/channels`);
  const words = `Swipe me ${Date.now().toString(36)}`;
  await api(page, `${ws}/channels/${channels[0]!.id}/messages`, 'POST', { body: words });
  await page.goto(`${WEB}${board}`);
  await page.waitFor(`!!document.querySelector('[data-chat-toggle]')`, WAIT_MS);
  await Bun.sleep(500);
  await page.eval(`document.querySelector('[data-chat-toggle]').click()`);
  const chat = 'aside[aria-label="Chat"]';
  await shows(page, `!!document.querySelector('${chat}')`);
  await Bun.sleep(500);
  const halfway = await page.eval<Point>(`(() => {
    const b = document.querySelector('${chat}').getBoundingClientRect();
    return { x: b.left + b.width * 0.3, y: b.top + 24 };
  })()`);
  // A second finger part way through a swipe: the chat goes back where it was, still open.
  await touch(page, 'touchStart', halfway);
  await carry(page, halfway, { x: halfway.x + 90, y: halfway.y + 2 }, 15);
  const moved = { x: halfway.x + 90, y: halfway.y + 2 };
  await fingers(page, 'touchStart', [moved, { x: moved.x - 60, y: moved.y + 300 }]);
  await fingers(page, 'touchEnd', []);
  await Bun.sleep(500);
  const sprangBack = await page.eval<boolean>(
    `document.querySelector('${chat}')?.style.translate === ''`,
  );
  // A message swiped left is answered (right stays the chat's swipe away).
  const listed = await shows(
    page,
    `document.querySelector('${chat}')?.innerText.includes(${JSON.stringify(words)}) ?? false`,
  );
  const row = await page.eval<Point | null>(`(() => {
    const row = [...document.querySelectorAll('${chat} [data-message-row]')].find((r) =>
      r.innerText.includes(${JSON.stringify(words)}));
    if (!row) return null;
    const b = row.getBoundingClientRect();
    return { x: b.right - 40, y: b.top + b.height / 2 };
  })()`);
  if (row) await swipe(page, row, -120);
  const replying = await shows(
    page,
    `document.querySelector('${chat} textarea[aria-label^="Message #"]')?.closest('form')?.textContent.includes('Replying to') ?? false`,
  );
  const stillOpen = await page.eval<boolean>(`!!document.querySelector('${chat}')`);
  await page.eval(`document.querySelector('button[aria-label="Cancel reply"]')?.click()`);
  const chatShut = await swipedShut(page, chat, 0.55, 'top');

  await page.eval(`document.querySelector('[data-menu-toggle]').click()`);
  const drawer = '#workspace-menu.drawer-panel';
  await shows(page, `!!document.querySelector('${drawer}')`);
  await Bun.sleep(500);
  const drawerShut = await swipedShut(page, drawer, -0.6, 'middle');

  await page.eval(
    `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', ctrlKey: true, bubbles: true }))`,
  );
  const sapha = 'dialog[aria-label="Sapha"]';
  await shows(page, `!!document.querySelector('${sapha}')`);
  await Bun.sleep(500);
  const saphaShut = await swipedShut(page, sapha, 0.55, 'top');
  checks.check('a second finger mid-swipe puts the chat back, open', sprangBack);
  checks.check(
    'a chat message swiped left is answered, and the chat stays open',
    listed && replying && stillOpen,
    JSON.stringify({ listed, replying, stillOpen }),
  );
  checks.check('swiped back to its edge, the chat closes', chatShut);
  checks.check('swiped back to the left, the menu closes', drawerShut);
  checks.check('swiped back to its edge, Sapha closes', saphaShut);
}

const UNDO_NOTE = `document.querySelector('.move-undo')`;

/**
 * A card moved from its menu can be taken back: the note at the bottom says
 * where it went, and a tap on Undo puts it back in its old column, which
 * holds after a reload. Starts with the card in Done, as `holdForMenu` leaves it.
 */
export async function undoAMove(checks: Checks, page: Page, board: string, issueId: string) {
  await page.goto(`${WEB}${board}`);
  const card = `li[data-card="${issueId}"]`;
  await page.waitFor(`!!document.querySelector('${card}')`, WAIT_MS);
  await Bun.sleep(600);
  await hold(page, card);
  await shows(page, `!!document.querySelector('${MENU}')`);
  await Bun.sleep(350);
  const row = await rowAt(page, 'In Progress');
  if (row) await tap(page, row);
  const moved = await shows(
    page,
    `document.querySelector('${card}')?.dataset.status === 'IN_PROGRESS'`,
  );
  const noted = await shows(page, `!!(${UNDO_NOTE})?.textContent.includes('In Progress')`);
  // The menu plays its way out first; until it has gone the page under it takes no taps.
  await shows(page, `!document.querySelector('${MENU}')`);
  await Bun.sleep(150);
  const undo = await page.eval<Point | null>(`(() => {
    const button = (${UNDO_NOTE})?.querySelector('button');
    if (!button) return null;
    const b = button.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  })()`);
  if (undo) await tap(page, undo);
  const back = await shows(page, `document.querySelector('${card}')?.dataset.status === 'DONE'`);
  const gone = await shows(page, `!(${UNDO_NOTE})`);
  await Bun.sleep(1200);
  await page.goto(`${WEB}${board}`);
  await page.waitFor(`!!document.querySelector('${card}')`, WAIT_MS).catch(() => undefined);
  const kept = await page.eval<string>(`document.querySelector('${card}')?.dataset.status ?? ''`);
  checks.check('moved from its menu, a note says where the card went', moved && noted);
  checks.check('a tap on Undo puts it back in its old column', back && gone);
  checks.check('and it stays back after a reload', kept === 'DONE', kept);
}
