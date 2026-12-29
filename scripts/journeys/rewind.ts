/**
 * Rewind on the board (R5): a card is filed, then moved to Done. From the
 * board's More menu Rewind opens at now, its handle taking focus, read only
 * (no Move, no add box); a link with a moment before the move shows the
 * card where it was, verified, and Compare with now says it has moved
 * since; the arrow key steps back to the board's start, where the card was
 * not yet; Back to now brings the live board back with the card in Done.
 * Then at a phone's width: the date and time picker with Previous change
 * and Next change, Next change reaching the card in Done, and the page
 * fitting the screen.
 */

import { press, WAIT_MS, waitUntil } from '../smoke/browser-input.ts';
import { WEB } from '../smoke/browser-session.ts';
import type { Checks } from './checks.ts';
import { api, leave, type Person, person, project } from './people.ts';

const PHONE = { width: 390, height: 844, deviceScaleFactor: 3, mobile: true };
/** A second either side of the move, so a moment to the second falls clearly before it. */
const APART_MS = 1500;

const hasText = (text: string) => `document.body.innerText.includes(${JSON.stringify(text)})`;

/** A shown button (or menu item) whose words are exactly `label`, pressed. */
const pressButton = (label: string) =>
  `(() => {
    const el = [...document.querySelectorAll('button, a, [role="menuitem"]')].find(
      (n) => n.textContent.trim() === ${JSON.stringify(label)} && n.getClientRects().length > 0,
    );
    if (!el) return false;
    el.click();
    return true;
  })()`;

const atInAddress = `new URLSearchParams(location.search).get('at')`;
/** The rewound card's column, or '' when it is not on the rewound board. */
const columnOf = (id: string) =>
  `(document.querySelector('[data-rewind-card="${id}"]')?.closest('[data-column]')?.dataset.column ?? '')`;

async function desktop(
  checks: Checks,
  someone: Person,
  boardPath: string,
  issueId: string,
  before: string,
) {
  const { page } = someone;
  await page.goto(`${WEB}${boardPath}`);
  await waitUntil(page, `!!document.querySelector('[data-card="${issueId}"][data-status="DONE"]')`);
  await page.eval(
    `document.querySelector('[data-board-actions] button[aria-haspopup="menu"]').click()`,
  );
  await waitUntil(page, `!!document.querySelector('[role="menuitem"]')`);
  await page.eval(pressButton('Rewind'));
  checks.check(
    'Rewind from the board’s More menu puts the moment in the address and opens the timeline',
    await waitUntil(
      page,
      `!!${atInAddress} && !!document.querySelector('[data-rewind-handle]') && ${hasText('Board as it was on')}`,
    ),
  );
  checks.check(
    'its handle takes focus',
    await waitUntil(page, `document.activeElement?.hasAttribute('data-rewind-handle') === true`),
  );
  checks.check(
    'the rewound board is read only: no Move, no add box',
    await page.eval<boolean>(
      `!!document.querySelector('[data-rewind-card]') && !document.querySelector('[data-move], [data-card], form input[name="title"]')`,
    ),
  );

  // A pasted link to the moment before the move.
  await page.goto(`${WEB}${boardPath}?at=${before}`);
  checks.check(
    'a link with a moment before the move shows the card where it was',
    await waitUntil(page, `${columnOf(issueId)} === 'TODO'`),
    await page.eval<string>(columnOf(issueId)),
  );
  checks.check(
    'and says the record verified',
    await waitUntil(page, `!!document.querySelector('[data-rewind-verify="ok"]')`),
  );
  checks.check(
    'and says plainly what the record knows',
    await page.eval<boolean>(hasText('from the beginning')),
  );
  await page.eval(pressButton('Compare with now'));
  checks.check(
    'Compare with now marks the card as moved since',
    await waitUntil(
      page,
      `document.querySelector('[data-rewind-card="${issueId}"]')?.dataset.since === 'moved' && ${hasText('Now in Done')}`,
    ),
  );

  await page.eval(`document.querySelector('[data-rewind-handle]').focus()`);
  const was = await page.eval<string>(atInAddress);
  await press(page, 'ArrowLeft');
  checks.check(
    'the left arrow steps back to the board’s start, before the card was filed',
    await waitUntil(
      page,
      // Compare with now is still on, so a card filed later shows as added since.
      `${atInAddress} !== ${JSON.stringify(was)} && ${hasText('Board as it was on')} && (document.querySelector('[data-rewind-card="${issueId}"]')?.dataset.since ?? 'added') === 'added'`,
    ),
  );

  await page.eval(pressButton('Back to now'));
  checks.check(
    'Back to now takes the moment out and shows the live board, the card in Done',
    await waitUntil(
      page,
      `!${atInAddress} && !document.querySelector('[data-rewound]') && !!document.querySelector('[data-card="${issueId}"][data-status="DONE"]')`,
    ),
  );
}

async function phone(
  checks: Checks,
  someone: Person,
  boardPath: string,
  issueId: string,
  before: string,
) {
  const { page } = someone;
  await page.send('Emulation.setDeviceMetricsOverride', PHONE);
  await page.goto(`${WEB}${boardPath}?at=${before}`);
  checks.check(
    'on a phone the timeline is a date and time to pick, with Previous change and Next change',
    await waitUntil(
      page,
      `(() => {
        const shown = (el) => !!el && el.getClientRects().length > 0;
        return shown(document.querySelector('input[name="rewind-at"]')) &&
          !shown(document.querySelector('[data-rewind-handle]')) &&
          ${hasText('Previous change')} && ${hasText('Next change')};
      })()`,
    ),
  );
  checks.check(
    'and the card shows where it was',
    await waitUntil(page, `${columnOf(issueId)} === 'TODO'`),
  );
  await page.eval(pressButton('Next change'));
  checks.check(
    'Next change goes on to now, the card in Done',
    await waitUntil(page, `${columnOf(issueId)} === 'DONE'`, WAIT_MS * 2),
  );
  const spill = await page.eval<number>(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  );
  checks.check('the rewound board fits a phone', spill <= 1, `${spill}px wider than the screen`);
  await page.eval(pressButton('Back to now'));
  checks.check(
    'Back to now on a phone shows the live board',
    await waitUntil(page, `!${atInAddress} && !document.querySelector('[data-rewound]')`),
  );
}

export async function rewindJourney(checks: Checks, port: number) {
  process.stdout.write('Rewind: the board before a card moved, and back\n');
  let someone: Person | undefined;
  try {
    someone = await person(port, 'rewinder');
    const { page, workspaceId } = someone;
    const projectId = await project(someone, 'Rewound');
    // The board's start is a stop of its own: a second or more before the
    // pasted moment, which is cut to the second, or stepping back skips it.
    await Bun.sleep(APART_MS);
    const { issue } = await api<{ issue: { id: string } }>(
      page,
      `/workspaces/${workspaceId}/projects/${projectId}/issues`,
      'POST',
      { title: 'Move me later' },
    );
    await Bun.sleep(APART_MS);
    const before = `${new Date().toISOString().slice(0, 19)}Z`;
    await Bun.sleep(APART_MS);
    await api(page, `/workspaces/${workspaceId}/issues/${issue.id}`, 'PATCH', { status: 'DONE' });
    const boardPath = `/workspaces/${workspaceId}/projects/${projectId}`;

    await desktop(checks, someone, boardPath, issue.id, before);
    await phone(checks, someone, boardPath, issue.id, before);
  } finally {
    leave([someone]);
  }
}
