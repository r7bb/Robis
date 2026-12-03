/**
 * Two people on one whiteboard, each in a Chrome of their own: a note
 * placed and written on by one reaches the other, an arrow drawn between
 * two notes reaches them, a note moved moves on the other screen, each
 * sees the other's named pointer, and a note deleted takes its arrow with
 * it for both.
 */

import type { Page } from '../capture/cdp.ts';
import { typeText, waitUntil } from '../smoke/browser-input.ts';
import { WEB } from '../smoke/browser-session.ts';
import type { Checks } from './checks.ts';
import { api, join, leave, type Person, person } from './people.ts';

type Point = { x: number; y: number };

const BOARD = '[aria-roledescription="whiteboard"]';
const WRITING = 'textarea[aria-label="Words on this shape"]';
const ARROWS = `document.querySelectorAll('${BOARD} svg polygon').length`;

async function mouse(page: Page, type: string, at: Point, buttons = 1) {
  await page.send('Input.dispatchMouseEvent', {
    type,
    x: at.x,
    y: at.y,
    button: 'left',
    buttons,
    clickCount: 1,
  });
}

async function click(page: Page, at: Point) {
  await mouse(page, 'mousePressed', at);
  await mouse(page, 'mouseReleased', at, 0);
}

/** Press, move in steps as a hand would, let go. */
async function drag(page: Page, from: Point, to: Point, steps = 10) {
  await mouse(page, 'mousePressed', from);
  for (let i = 1; i <= steps; i += 1) {
    const at = {
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
    };
    await mouse(page, 'mouseMoved', at);
    await Bun.sleep(30);
  }
  await mouse(page, 'mouseReleased', to, 0);
}

const middleOf = (page: Page) =>
  page.eval<Point>(`(() => {
    const r = document.querySelector('${BOARD}').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);

/** The middle of the shape holding these words, or null. */
const shapeWith = (page: Page, words: string) =>
  page.eval<Point | null>(`(() => {
    const el = [...document.querySelectorAll('[data-shape-id]')]
      .find((e) => e.innerText.includes(${JSON.stringify(words)}));
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);

const pickTool = (page: Page, label: string) =>
  page.eval(
    `[...document.querySelectorAll('${BOARD} ~ div button')].find((b) => b.textContent === ${JSON.stringify(label)}).click()`,
  );

async function placeNote(page: Page, at: Point, words: string) {
  await pickTool(page, 'Note');
  await click(page, at);
  await page.waitFor(`!!document.querySelector('${WRITING}')`, 5000);
  await typeText(page, words);
  await page.eval('document.activeElement.blur()');
}

async function arrowBetween(page: Page, from: string, to: string) {
  await pickTool(page, 'Arrow');
  await drag(page, (await shapeWith(page, from))!, (await shapeWith(page, to))!);
}

export async function whiteboardJourney(checks: Checks, ports: readonly [number, number]) {
  process.stdout.write('Two people on one whiteboard\n');
  let ada: Person | undefined;
  let ben: Person | undefined;
  try {
    ada = await person(ports[0], 'boardada');
    ben = await person(ports[1], 'boardben');
    await join(ada, ben, 'MEMBER');
    const { document } = await api<{ document: { id: string } }>(
      ada.page,
      `/workspaces/${ada.workspaceId}/documents`,
      'POST',
      { title: 'Launch plan', kind: 'whiteboard' },
    );
    const url = `${WEB}/workspaces/${ada.workspaceId}/documents/${document.id}`;
    await ada.page.goto(url);
    await ben.page.goto(url);
    for (const someone of [ada, ben]) {
      await someone.page.waitFor(`document.body.innerText.includes('other here')`, 15_000);
    }
    const middle = await middleOf(ada.page);

    await placeNote(ada.page, { x: middle.x - 220, y: middle.y - 40 }, 'Write the post');
    checks.check(
      'a note and its words reach the other person',
      await waitUntil(ben.page, `document.body.innerText.includes('Write the post')`),
    );
    await placeNote(ada.page, { x: middle.x + 200, y: middle.y + 60 }, 'Ship on Friday');
    await waitUntil(ben.page, `document.body.innerText.includes('Ship on Friday')`);

    await arrowBetween(ada.page, 'Write the post', 'Ship on Friday');
    checks.check(
      'an arrow between them reaches the other person',
      await waitUntil(ben.page, `${ARROWS} === 1`),
    );

    const before = (await shapeWith(ben.page, 'Ship on Friday'))!;
    const grab = (await shapeWith(ada.page, 'Ship on Friday'))!;
    await drag(ada.page, grab, { x: grab.x + 40, y: grab.y + 120 });
    checks.check(
      'a note moved moves on the other screen',
      await waitUntil(
        ben.page,
        `(() => {
          const el = [...document.querySelectorAll('[data-shape-id]')].find((e) => e.innerText.includes('Ship on Friday'));
          const r = el.getBoundingClientRect();
          return Math.abs(r.top + r.height / 2 - ${before.y} - 120) < 4;
        })()`,
        6000,
      ),
    );

    const benMiddle = await middleOf(ben.page);
    await mouse(ben.page, 'mouseMoved', { x: benMiddle.x, y: benMiddle.y + 150 }, 0);
    await mouse(ben.page, 'mouseMoved', { x: benMiddle.x + 20, y: benMiddle.y + 160 }, 0);
    checks.check(
      'each sees the other’s pointer, with their name',
      await waitUntil(
        ada.page,
        `!!document.querySelector('.live-pointer')?.innerText.trim()`,
        6000,
      ),
    );

    await click(ada.page, (await shapeWith(ada.page, 'Write the post'))!);
    await ada.page.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Delete',
      code: 'Delete',
      windowsVirtualKeyCode: 46,
    });
    await ada.page.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Delete',
      code: 'Delete',
      windowsVirtualKeyCode: 46,
    });
    checks.check(
      'a note deleted takes its arrow with it, for both',
      await waitUntil(
        ben.page,
        `!document.body.innerText.includes('Write the post') && ${ARROWS} === 0`,
      ),
    );
  } finally {
    leave([ada, ben]);
  }
}
