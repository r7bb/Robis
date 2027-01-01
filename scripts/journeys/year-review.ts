/**
 * Your year in review, end to end in Chrome: after finishing an issue and
 * sending a message, your own profile offers "Your <year>", which opens
 * the slides; the right arrow moves through them, the work slide counts
 * the issue, the last slide offers the picture, and Escape closes it and
 * gives focus back to the button. In January it is the year just finished,
 * quiet for a new account, with today's issue left out. Someone else's profile has no such
 * button, and the palette's link (#year) opens the year at once. `YEAR_SHOTS=<dir>` also saves a screenshot of each slide.
 */

import type { Page } from '../capture/cdp.ts';
import { WEB } from '../smoke/browser-session.ts';
import type { Checks } from './checks.ts';
import { api, join, leave, type Person, person } from './people.ts';

const DIALOG = 'dialog[open][aria-labelledby]';
// The year the profile offers: this one, except in January, when it is the
// year just finished (reviewYear in year-review-model.ts). Then the work
// done here today falls in next year's review, and a minutes-old account
// looks back on a quiet year: two slides and no picture.
const january = new Date().getMonth() === 0;
const year = january ? new Date().getFullYear() - 1 : new Date().getFullYear();

async function shot(page: Page, name: string) {
  const dir = process.env.YEAR_SHOTS;
  if (!dir) return;
  await Bun.sleep(1200);
  const { data } = await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
  await Bun.write(`${dir}/${name}.png`, Buffer.from(data, 'base64'));
}

/** With YEAR_SHOTS set, also save the picture there, to look at. */
async function savePicture(page: Page) {
  const dir = process.env.YEAR_SHOTS;
  if (!dir) return;
  await page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
  await page.clickText('button', 'Save as a picture');
  await Bun.sleep(2000);
}

const dialogText = (page: Page) =>
  page.eval<string>(`document.querySelector('${DIALOG}')?.innerText ?? ''`);

async function key(page: Page, name: string) {
  const code = name === 'Escape' ? 27 : 39;
  for (const type of ['keyDown', 'keyUp']) {
    await page.send('Input.dispatchKeyEvent', {
      type,
      key: name,
      code: name,
      windowsVirtualKeyCode: code,
    });
  }
  await Bun.sleep(350);
}

/** Make the year something: one issue finished and one message sent. */
async function doSomeWork(someone: Person) {
  const ws = `/workspaces/${someone.workspaceId}`;
  const { project } = await api<{ project: { id: string } }>(
    someone.page,
    `${ws}/projects`,
    'POST',
    {
      name: 'Launch',
    },
  );
  await api(someone.page, `${ws}/projects/${project.id}/issues`, 'POST', {
    title: 'Ship the year in review',
    status: 'DONE',
    assigneeId: someone.userId,
  });
  const { channel } = await api<{ channel: { id: string } }>(
    someone.page,
    `${ws}/channels`,
    'POST',
    {
      name: 'year-chat',
    },
  );
  await api(someone.page, `${ws}/channels/${channel.id}/messages`, 'POST', { body: 'Done!' });
}

export async function yearReviewJourney(checks: Checks, ports: readonly [number, number]) {
  let ada: Person | undefined;
  let ben: Person | undefined;
  try {
    ada = await person(ports[0], 'yearada');
    ben = await person(ports[1], 'yearben');
    await join(ada, ben, 'MEMBER');
    await doSomeWork(ada);
    const { page } = ada;

    await page.goto(`${WEB}/workspaces/${ada.workspaceId}/people/${ada.userId}`);
    await page.waitForText(`Your ${year}`);
    await page.clickText('button', `Your ${year}`);
    await page.waitFor(`!!document.querySelector('${DIALOG}')`, 8000);
    await page.waitFor(`document.querySelector('${DIALOG}').innerText.includes('${year}')`, 8000);
    checks.check('your own profile opens your year', (await dialogText(page)).includes('review'));
    await shot(page, '1-intro');

    const seen: string[] = [];
    for (let step = 0; step < 6; step += 1) {
      await key(page, 'ArrowRight');
      const text = await dialogText(page);
      seen.push(text);
      await shot(page, `${step + 2}-slide`);
      if (text.includes('Save as a picture')) break;
    }
    if (january) {
      checks.check(
        'in January the year just finished is quiet, without today’s issue',
        seen.some((text) => text.includes('A quiet year')) &&
          !seen.some((text) => /issue done/.test(text)),
        seen.join(' | ').slice(0, 300),
      );
    } else {
      checks.check(
        'the work slide counts the finished issue',
        seen.some((text) => /\b1\b[\s\S]*issue done/.test(text)),
        seen.join(' | ').slice(0, 300),
      );
      checks.check(
        'the last slide offers the picture',
        seen.at(-1)?.includes('Save as a picture') ?? false,
      );
      await savePicture(page);
    }

    await key(page, 'Escape');
    await page.waitFor(`!document.querySelector('${DIALOG}')`, 5000);
    const focused = await page.eval<string>('document.activeElement?.textContent ?? ""');
    checks.check('Escape closes it and focus goes back', focused.includes(`Your ${year}`), focused);

    // At the year's turn the feed offers it, but only to someone there for
    // the year: Ada's account is minutes old, so her feed holds no card.
    if (new Date().getMonth() === 11 || new Date().getMonth() === 0) {
      await page.goto(`${WEB}/workspaces/${ada.workspaceId}/feed`);
      await page.waitForText('What the team has been sharing', 10000);
      await Bun.sleep(1500);
      checks.check(
        'a new account’s feed does not offer a year it was not there for',
        !(await page.eval<boolean>(
          `document.body.innerText.toLowerCase().includes('in review is ready')`,
        )),
      );
    }
    // The palette's link, like the card's, opens the profile with the year open.
    await page.goto(`${WEB}/workspaces/${ada.workspaceId}/people/${ada.userId}#year`);
    await page.waitFor(`!!document.querySelector('${DIALOG}')`, 8000).catch(() => undefined);
    checks.check(
      'the palette’s link opens your year straight away',
      await page.eval<boolean>(`!!document.querySelector('${DIALOG}')`),
    );
    await key(page, 'Escape');

    await ben.page.goto(`${WEB}/workspaces/${ada.workspaceId}/people/${ada.userId}`);
    await ben.page.waitForText(ada.username);
    const offered = await ben.page.eval<boolean>(
      `[...document.querySelectorAll('button')].some((b) => b.textContent.includes('Your ${year}'))`,
    );
    checks.check('someone else’s profile has no year to open', !offered);
  } finally {
    leave([ada, ben]);
  }
}
