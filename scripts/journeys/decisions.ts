/**
 * Decisions (A6): a person files a decision from the Decisions page,
 * decides it, sees the check that its words are as decided, records a
 * concern on it (X1), then supersedes it with a second one, whose form
 * shows that concern first, and which marks the first superseded and
 * links the two both ways. Then (Rewind, R6) a decision kept on a board
 * is decided: its timeline shows it proposed and decided, and See the
 * board when this was decided opens the board rewound to that moment,
 * with a card where it was then though it moved after. Last, the list at
 * a phone's width fits.
 */

import { WAIT_MS, waitUntil } from '../smoke/browser-input.ts';
import { WEB } from '../smoke/browser-session.ts';
import type { Checks } from './checks.ts';
import { api, leave, type Person, person, project } from './people.ts';

const PHONE = { width: 390, height: 844, deviceScaleFactor: 3, mobile: true };
const FORM = 'form[aria-label="The decision"]';

const hasText = (text: string) => `document.body.innerText.includes(${JSON.stringify(text)})`;

/** A button or link whose words are exactly `label`, pressed. */
const press = (label: string) =>
  `(() => {
    const el = [...document.querySelectorAll('button, a')].find((n) => n.textContent.trim() === ${JSON.stringify(label)});
    if (!el) return false;
    el.click();
    return true;
  })()`;

/** Fill in the decision form and propose it; the new decision's page opens. */
async function fileDecision(page: Person['page'], title: string, statement: string) {
  await page.waitFor(`!!document.querySelector(${JSON.stringify(FORM)})`, WAIT_MS);
  await page.fill(`${FORM} input[id$="-title"]`, title);
  await page.fill(`${FORM} textarea[id$="-statement"]`, statement);
  await page.eval(press('Propose'));
}

/** The rewound card's column, or '' when it is not on the rewound board. */
const rewoundColumn = (id: string) =>
  `(document.querySelector('[data-rewind-card="${id}"]')?.closest('[data-column]')?.dataset.column ?? '')`;

/**
 * A decision on a board, decided, then a card on the board moved: the
 * decision's link opens the board as it was when it was decided.
 */
async function boardWhenDecided(checks: Checks, someone: Person) {
  const { page, workspaceId } = someone;
  const ws = `/workspaces/${workspaceId}`;
  const boardId = await project(someone, 'Release board');
  const { issue } = await api<{ issue: { id: string } }>(
    page,
    `${ws}/projects/${boardId}/issues`,
    'POST',
    { title: 'Write the release notes' },
  );
  const { decision } = await api<{ decision: { id: string } }>(page, `${ws}/decisions`, 'POST', {
    title: 'Notes before the release',
    statement: 'Release notes are written before we ship',
    projectId: boardId,
  });
  await page.goto(`${WEB}${ws}/decisions/${decision.id}`);
  await waitUntil(page, hasText('Notes before the release'));
  await page.eval(press('Decide'));
  const link = `document.querySelector('[data-decision-board-moment]')`;
  checks.check(
    'a decided decision shows its timeline, proposed then decided, and a link to its board then',
    await waitUntil(
      page,
      `${hasText('Timeline')} && ${hasText('Proposed')} && ${hasText('Decided')} && !!${link}`,
      WAIT_MS * 2,
    ),
  );
  await api(page, `${ws}/issues/${issue.id}`, 'PATCH', { status: 'DONE' });
  const { boardWhenDecided: moment } = await api<{ boardWhenDecided: { at: string } }>(
    page,
    `${ws}/decisions/${decision.id}`,
  );
  const href = await page.eval<string>(`${link}.getAttribute('href')`);
  checks.check(
    'the link carries the decided moment in the address, to paste into chat',
    Date.parse(new URL(href, WEB).searchParams.get('at') ?? '') === Date.parse(moment.at),
    `${href} for ${moment.at}`,
  );
  await page.eval(`${link}.click()`);
  checks.check(
    'it opens the board rewound to then, the card where it was before it moved',
    await waitUntil(
      page,
      `${hasText('Board as it was on')} && ${rewoundColumn(issue.id)} === 'TODO'`,
      WAIT_MS * 2,
    ),
    await page.eval<string>(rewoundColumn(issue.id)),
  );
}

export async function decisionsJourney(checks: Checks, port: number) {
  process.stdout.write('Decisions: file, decide, dissent and supersede\n');
  let someone: Person | undefined;
  try {
    someone = await person(port, 'decider');
    const { page, workspaceId } = someone;
    const ws = `${WEB}/workspaces/${workspaceId}`;

    await page.goto(`${ws}/decisions`);
    checks.check(
      'the Decisions page says there are none yet',
      await waitUntil(page, hasText('No decisions yet')),
    );
    await page.eval(press('New decision'));
    await fileDecision(page, 'Ship on Fridays', 'We ship on Fridays');
    checks.check(
      'proposing opens the decision, DEC-1, proposed',
      await waitUntil(
        page,
        `location.pathname.includes('/decisions/') && !location.pathname.endsWith('/new') && ${hasText('DEC-1')} && ${hasText('Proposed')}`,
        WAIT_MS * 2,
      ),
    );

    await page.eval(press('Decide'));
    checks.check(
      'its owner decides it, and the page says the words are as decided',
      await waitUntil(page, hasText('The words are as they were decided.'), WAIT_MS * 2),
    );
    const firstPath = await page.eval<string>('location.pathname');

    const DISSENT = 'form[aria-label="Add a concern"]';
    const concern = 'Fridays leave nobody to watch the release';
    await page.eval(press('Add a concern'));
    await page.waitFor(`!!document.querySelector(${JSON.stringify(DISSENT)})`, WAIT_MS);
    await page.fill(`${DISSENT} textarea`, concern);
    await page.eval(press('Record it'));
    checks.check(
      'a concern is recorded on the decision and shown under its title',
      await waitUntil(
        page,
        `${hasText('Dissent recorded')} && ${hasText(concern)} && !document.querySelector(${JSON.stringify(DISSENT)})`,
        WAIT_MS * 2,
      ),
    );

    await page.eval(press('Supersede'));
    checks.check(
      'Supersede starts a new decision naming the one it replaces, its dissent first',
      await waitUntil(
        page,
        `${hasText('This supersedes DEC-1')} && ${hasText('Dissent recorded on DEC-1')} && ${hasText(concern)}`,
      ),
    );
    await fileDecision(page, 'Ship on Thursdays', 'We ship on Thursdays');
    checks.check(
      'the new one is DEC-2, and says what it supersedes',
      await waitUntil(page, `${hasText('DEC-2')} && ${hasText('Supersedes')}`, WAIT_MS * 2),
    );
    await page.eval(press('Decide'));
    await waitUntil(page, hasText('The words are as they were decided.'), WAIT_MS * 2);

    await page.goto(`${WEB}${firstPath}`);
    checks.check(
      'deciding it marks the first superseded, linked to the second',
      await waitUntil(
        page,
        `${hasText('Superseded')} && ${hasText('Superseded by')} && ${hasText('DEC-2')}`,
      ),
    );

    const { decisions } = await api<{ decisions: { key: string; status: string }[] }>(
      page,
      `/workspaces/${workspaceId}/decisions`,
    );
    checks.check(
      'the API agrees: DEC-2 decided, DEC-1 superseded',
      JSON.stringify(decisions.map((d) => [d.key, d.status]).sort()) ===
        JSON.stringify([
          ['DEC-1', 'superseded'],
          ['DEC-2', 'decided'],
        ]),
      JSON.stringify(decisions),
    );

    await boardWhenDecided(checks, someone);

    await page.send('Emulation.setDeviceMetricsOverride', PHONE);
    await page.goto(`${ws}/decisions`);
    await waitUntil(page, hasText('DEC-2'));
    const spill = await page.eval<number>(
      'document.documentElement.scrollWidth - document.documentElement.clientWidth',
    );
    checks.check('the list fits a phone', spill <= 1, `${spill}px wider than the screen`);
  } finally {
    leave([someone]);
  }
}
