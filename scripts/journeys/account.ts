/**
 * The account, end to end, as the faults found at robis.me showed it
 * needed: a photo uploaded as a picture (not a pattern), the picture then
 * changed from Account, a workspace deleted through its dialog (seen whole,
 * closed with Escape, then confirmed with the password) and signing out.
 *
 * Runs against the local stack like the rest, and against a production
 * copy behind a Cloudflare tunnel with SMOKE_WEB_URL, SMOKE_API_URL,
 * SMOKE_MAIL_URL and SMOKE_INVITE_CODE set, which is where the faults were.
 */

import { join } from 'node:path';
import type { Page } from '../capture/cdp.ts';
import { press, WAIT_MS, waitUntil } from '../smoke/browser-input.ts';
import { passwordOf, WEB } from '../smoke/browser-session.ts';
import type { Checks } from './checks.ts';
import { chooseFile } from './import.ts';
import { api, leave, type Person, person, statusOf } from './people.ts';

/** A real PNG the app ships, so the upload is a photo the server decodes. */
const PHOTO = join(import.meta.dir, '../../frontend/public/icons/icon-192.png');

type Me = { user: { avatar: { kind: 'photo' | 'generated' } | null; username: string } };

const avatarKind = async (page: Page) =>
  (await api<Me>(page, '/auth/me')).user.avatar?.kind ?? 'none';

/** The dialog drawn whole in the window, and on top where its middle is. */
const dialogInView = `(() => {
  const dialog = document.querySelector('[role=alertdialog]');
  if (!dialog) return false;
  const box = dialog.getBoundingClientRect();
  const inside = box.top >= 0 && box.left >= 0 && box.bottom <= innerHeight && box.right <= innerWidth;
  const top = document.elementFromPoint(box.left + box.width / 2, box.top + 12);
  return inside && dialog.contains(top);
})()`;

async function picture(checks: Checks, page: Page) {
  await page.goto(`${WEB}/account#picture`);
  const ready = await waitUntil(page, `!!document.querySelector('#picture input[type=file]')`);
  if (!checks.check('Account has a Profile picture section', ready)) return;

  await chooseFile(page, '#picture input[type=file]', PHOTO);
  // A chosen photo opens in the editor first; using it saves it.
  checks.check(
    'a chosen photo opens in the editor',
    await waitUntil(page, `!!document.querySelector('#picture .photo-editor canvas[role="img"]')`),
  );
  await page.clickText('#picture .photo-editor button', 'Use this picture');
  const photo = await waitUntil(
    page,
    `!!document.querySelector('#picture img') && !document.body.innerText.includes('Saving…')`,
  );
  checks.check(
    'a photo uploads as the picture',
    photo && (await avatarKind(page)) === 'photo',
    await page.eval(`document.querySelector('#picture [role=alert]')?.textContent ?? ''`),
  );

  await page.clickText('#picture [role=tab]', 'Pick a pattern');
  await page.click('#picture button[data-pattern]');
  checks.check(
    'then changed to a pattern from Account',
    await waitUntil(
      page,
      `!!document.querySelector('#picture button[data-pattern][aria-pressed=true]')`,
    ),
  );
  checks.check('the change is saved', (await avatarKind(page)) === 'generated');
}

/** A status from the ready-made list, said back on Account; then cleared. */
async function status(checks: Checks, page: Page) {
  await page.goto(`${WEB}/account#status`);
  await waitUntil(page, `document.querySelector('#status')?.innerText.includes('Set a status')`);
  await page.clickText('#status button', 'Set a status');
  await waitUntil(page, `!!document.querySelector('dialog[open]')`);
  await page.clickText('dialog[open] button', 'In a meeting');
  await page.clickText('dialog[open] button', 'Save status');
  const said = await waitUntil(
    page,
    `!document.querySelector('dialog[open]') && document.querySelector('#status')?.innerText.includes('🗓️ In a meeting, until')`,
    WAIT_MS * 2,
  );
  const mine = await api<{ user: { status: { text: string } | null } }>(page, '/auth/me');
  checks.check(
    'a ready-made status is set from Account, said back with when it clears',
    said && mine.user.status?.text === 'In a meeting',
  );

  await page.clickText('#status button', 'Change status');
  await waitUntil(page, `!!document.querySelector('dialog[open]')`);
  await page.clickText('dialog[open] button', 'Clear status');
  checks.check(
    'and cleared again',
    await waitUntil(
      page,
      `!document.querySelector('dialog[open]') && document.querySelector('#status')?.innerText.includes('Set a status')`,
      WAIT_MS * 2,
    ),
  );
}

/** Pushes paused for an hour from Account, said back; then resumed. */
async function pausePushes(checks: Checks, page: Page, workspaceId: string) {
  // A link from when Account was one page lands on the tab that now holds it.
  await page.goto(`${WEB}/account#quiet-hours`);
  checks.check(
    'an old Account link lands on the tab holding its section',
    await waitUntil(
      page,
      `location.pathname === '/account/notifications' && document.querySelector('#quiet-hours')?.innerText.includes('Pause pushes for now')`,
    ),
  );
  await page.clickText('#quiet-hours button', '1 hour');
  const paused = await waitUntil(
    page,
    `document.querySelector('#quiet-hours')?.innerText.includes('Pushes paused until')`,
  );
  const answer = await api<{ pausedUntil: string | null }>(page, '/me/push-pause');
  checks.check(
    'pushes paused for an hour from Account, said back with until when',
    paused && answer.pausedUntil !== null,
  );
  // Beside the bell on a workspace page, Paused says so until it is resumed.
  await page.goto(`${WEB}/workspaces/${workspaceId}`);
  checks.check(
    'while paused, Paused shows beside the bell',
    await waitUntil(
      page,
      `[...document.querySelectorAll('a[href="/account/notifications#quiet-hours"]')].some((a) => a.textContent.trim() === 'Paused')`,
    ),
  );
  await page.goto(`${WEB}/account/notifications#quiet-hours`);
  await waitUntil(page, `document.querySelector('#quiet-hours')?.innerText.includes('Resume now')`);
  await page.clickText('#quiet-hours button', 'Resume now');
  checks.check(
    'and resumed',
    await waitUntil(
      page,
      `document.querySelector('#quiet-hours')?.innerText.includes('Pause pushes for now')`,
    ),
  );
}

/** A saved reply added on Account: a name and words, then listed. */
async function savedReply(checks: Checks, page: Page) {
  await page.goto(`${WEB}/account#saved-replies`);
  await waitUntil(
    page,
    `document.querySelector('#saved-replies')?.innerText.includes('Add a saved reply')`,
  );
  await page.clickText('#saved-replies button', 'Add a saved reply');
  await waitUntil(page, `!!document.querySelector('#saved-replies textarea')`);
  await page.fill('#saved-replies input', 'Repro steps');
  await page.fill('#saved-replies textarea', 'Could you share the steps to reproduce?');
  await page.clickText('#saved-replies button', 'Keep this reply');
  const listed = await waitUntil(
    page,
    `document.querySelector('#saved-replies')?.innerText.includes('Could you share the steps to reproduce?') && !document.querySelector('#saved-replies textarea')`,
  );
  const mine = await api<{ replies: { title: string }[] }>(page, '/me/saved-replies');
  checks.check(
    'a saved reply is added on Account and listed',
    listed && mine.replies.some((reply) => reply.title === 'Repro steps'),
  );
}

async function deleteWorkspace(checks: Checks, me: Person) {
  const { page } = me;
  await page.goto(`${WEB}/workspaces`);
  const trash = 'button[aria-label^="Delete workspace"]';
  if (
    !checks.check(
      'the workspace tile offers delete',
      await waitUntil(page, `!!document.querySelector('${trash}')`),
    )
  )
    return;

  await page.click(trash);
  checks.check(
    'the delete dialog is seen whole, above the tile',
    await waitUntil(page, dialogInView),
  );
  await press(page, 'Escape');
  checks.check(
    'Escape closes it',
    await waitUntil(page, `!document.querySelector('[role=alertdialog]')`),
  );
  checks.check(
    'and the tile is still there, not opened',
    (await page.eval<string>('location.pathname')) === '/workspaces',
  );

  await page.click(trash);
  await page.waitFor(
    `!!document.querySelector('[role=alertdialog] input[type=password]')`,
    WAIT_MS,
  );
  await page.fill('[role=alertdialog] input[type=password]', passwordOf(me.username));
  await page.clickText('[role=alertdialog] button', 'Delete');
  checks.check(
    'the workspace is deleted with the password',
    await waitUntil(
      page,
      `!document.querySelector('${trash}') && !document.querySelector('[role=alertdialog]')`,
    ),
  );
  const { workspaces } = await api<{ workspaces: unknown[] }>(page, '/workspaces');
  checks.check('and the server has none left', workspaces.length === 0);
}

async function signOut(checks: Checks, page: Page) {
  // Sign out sits in the menu behind your picture in the top bar.
  await page.waitFor(
    `!!document.querySelector('button[aria-haspopup="menu"][aria-label*="sign out" i]')`,
    WAIT_MS,
  );
  await page.eval(
    `document.querySelector('button[aria-haspopup="menu"][aria-label*="sign out" i]').click()`,
  );
  await page.waitFor(`!!document.querySelector('[role=menu]')`, WAIT_MS);
  await page.clickText('[role=menu] button', 'Sign out');
  checks.check(
    'signing out goes to the sign-in page',
    await waitUntil(page, `location.pathname === '/login'`),
  );
  checks.check('and the session is gone', (await statusOf(page, '/auth/me')) === 401);
}

export async function accountJourney(checks: Checks, port: number) {
  process.stdout.write(
    'Account: a photo, a changed picture, a status, paused pushes, a saved reply, a deleted workspace, signing out\n',
  );
  let me: Person | undefined;
  try {
    me = await person(port, 'account');
    await picture(checks, me.page);
    await status(checks, me.page);
    await pausePushes(checks, me.page, me.workspaceId);
    await savedReply(checks, me.page);
    await deleteWorkspace(checks, me);
    await signOut(checks, me.page);
  } finally {
    leave([me]);
  }
}
