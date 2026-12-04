/**
 * Trying Robis without an account, end to end in Chrome: the sign-in page
 * offers it, the try page asks the age and terms question, and starting
 * lands on the demo board with the sandbox banner. Inviting someone is
 * refused, and "End it now" asks once more, removes the sandbox and goes
 * back to the front page, signed out. `SANDBOX_SHOTS=<dir>` saves screenshots.
 */

import { DEMO_WORKSPACE } from '@robis/shared';
import type { Page } from '../capture/cdp.ts';
import { startChrome, WEB } from '../smoke/browser-session.ts';
import type { Checks } from './checks.ts';
import { statusOf } from './people.ts';

async function shot(page: Page, name: string) {
  const dir = process.env.SANDBOX_SHOTS;
  if (!dir) return;
  await Bun.sleep(1200);
  const { data } = await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
  await Bun.write(`${dir}/${name}.png`, Buffer.from(data, 'base64'));
}

const path = (page: Page) => page.eval<string>('location.pathname');

export async function sandboxJourney(checks: Checks, port: number) {
  const { page, stop } = await startChrome(port, 'journey-sandbox');
  try {
    await page.goto(`${WEB}/login`);
    await page.waitForText('Try Robis first', 10000);
    checks.check('the sign-in page offers a try without an account', true);
    await page.clickText('a', 'Try Robis first');
    await page.waitForText('Start trying', 10000);
    await shot(page, '1-try');

    await page.eval<void>(`document.querySelector('input[type=checkbox]').click()`);
    await page.clickText('button', 'Start trying');
    await page.waitFor(`location.pathname.includes('/projects/')`, 20000);
    await page.waitForText('You are trying Robis', 10000);
    await page.waitForText(DEMO_WORKSPACE.issues[0]!.title, 10000);
    checks.check('starting lands on the demo board, with the banner', true);
    await shot(page, '2-board');

    const workspaceId = (await path(page)).split('/')[2];
    const invited = await statusOf(page, `/workspaces/${workspaceId}/members`, 'POST', {
      username: 'someone',
      role: 'MEMBER',
    });
    checks.check('inviting someone is refused', invited === 403, String(invited));

    await page.clickText('button', 'End it now');
    await page.waitForText('Remove everything now?', 5000);
    const focused = await page.eval<string>('document.activeElement?.textContent ?? ""');
    checks.check('ending asks first, with Keep it under the keyboard', focused.includes('Keep it'));
    await shot(page, '3-ending');
    await page.clickText('button', 'Yes, end it');
    await page.waitFor(`location.pathname === '/'`, 15000);
    const me = await statusOf(page, '/auth/me');
    checks.check('ending it removes the sandbox and signs out', me === 401, String(me));
  } finally {
    stop();
  }
}
