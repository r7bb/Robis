/**
 * Browser journeys against a running stack (E1): `bun run journeys`.
 *
 * Whole journeys, each in real headless Chrome against the compose stack,
 * as people would take them: sign-up with email verification through the
 * mail sink, an offline board write and reconnect, two people editing one
 * document, chat delivery, a meeting reschedule clearing answers, a guest
 * seeing no write controls, someone outside the workspace getting not
 * found, the empty views (C5) moving to the field that fills them, the
 * demo workspace opening from the first run, and a workspace export
 * downloaded once and a CSV imported once (C6), every page fitting a
 * phone's width, an issue read and commented on offline, and a photo and
 * link shared to Robis (C8), and axe on every captured page and every
 * dialog by keyboard (C9), and the account: a photo uploaded, the picture
 * changed from Account, a workspace deleted through its dialog, signing out,
 * and a board rewound to before a card moved and back (R5).
 * Against a production copy (a Cloudflare tunnel, say), SMOKE_WEB_URL,
 * SMOKE_API_URL and SMOKE_INVITE_CODE point them at it.
 * Each journey's people get Chromes of their own and fresh accounts, never
 * the demo ones. Run in CI on every push and pull request.
 *
 * Only Bun and the repository's CDP helper. `JOURNEY=offline` (a name from
 * the list below) runs just one, for working on it.
 */

import { WEB } from '../smoke/browser-session.ts';
import { a11yJourney } from './a11y.ts';
import { accountJourney } from './account.ts';
import { awayJourney } from './away.ts';
import { Checks } from './checks.ts';
import { decisionsJourney } from './decisions.ts';
import { demoWorkspaceJourney, emptyViewsJourney } from './empty-views.ts';
import { exportJourney } from './export.ts';
import { followingJourney } from './following.ts';
import { handoverJourney } from './handover.ts';
import { importJourney } from './import.ts';
import { issueFilesJourney } from './issue-files.ts';
import { keyboardDialogsJourney } from './keyboard-dialogs.ts';
import { languagesJourney } from './languages.ts';
import { guestJourney, meetingJourney, strangerJourney } from './meetings-access.ts';
import { offlineBoardJourney } from './offline-board.ts';
import { offlineIssueJourney } from './offline-issue.ts';
import { phoneJourney } from './phone.ts';
import { rewindJourney } from './rewind.ts';
import { sandboxJourney } from './sandbox.ts';
import { shareJourney } from './share.ts';
import { signupJourney } from './signup.ts';
import { spacesJourney } from './spaces.ts';
import { chatJourney, documentJourney } from './together.ts';
import { whiteboardJourney } from './whiteboard.ts';
import { yearReviewJourney } from './year-review.ts';

/** Debugging ports, one per Chrome, clear of the smoke tests' 9487 and 9488. */
const FIRST_PORT = Number(process.env.JOURNEY_CDP_PORT ?? 9500);
const pair = (n: number) => [FIRST_PORT + n * 2, FIRST_PORT + n * 2 + 1] as const;

const JOURNEYS: Record<string, (checks: Checks) => Promise<void>> = {
  signup: (checks) => signupJourney(checks, FIRST_PORT),
  offline: (checks) => offlineBoardJourney(checks, FIRST_PORT + 1),
  document: (checks) => documentJourney(checks, pair(1)),
  chat: (checks) => chatJourney(checks, pair(2)),
  meeting: (checks) => meetingJourney(checks, pair(3)),
  guest: (checks) => guestJourney(checks, pair(4)),
  stranger: (checks) => strangerJourney(checks, pair(5)),
  empty: (checks) => emptyViewsJourney(checks, FIRST_PORT + 12),
  demo: (checks) => demoWorkspaceJourney(checks, FIRST_PORT + 13),
  export: (checks) => exportJourney(checks, FIRST_PORT + 14),
  import: (checks) => importJourney(checks, FIRST_PORT + 15),
  phone: (checks) => phoneJourney(checks, FIRST_PORT + 16),
  'offline-issue': (checks) => offlineIssueJourney(checks, FIRST_PORT + 17),
  share: (checks) => shareJourney(checks, FIRST_PORT + 18),
  a11y: (checks) => a11yJourney(checks, [FIRST_PORT + 19, FIRST_PORT + 20, FIRST_PORT + 21]),
  keyboard: (checks) => keyboardDialogsJourney(checks, FIRST_PORT + 22),
  account: (checks) => accountJourney(checks, FIRST_PORT + 28),
  spaces: (checks) => spacesJourney(checks, [FIRST_PORT + 23, FIRST_PORT + 24]),
  languages: (checks) => languagesJourney(checks, FIRST_PORT + 25),
  following: (checks) => followingJourney(checks, [FIRST_PORT + 26, FIRST_PORT + 27]),
  whiteboard: (checks) => whiteboardJourney(checks, [FIRST_PORT + 29, FIRST_PORT + 30]),
  'year-review': (checks) => yearReviewJourney(checks, [FIRST_PORT + 31, FIRST_PORT + 32]),
  sandbox: (checks) => sandboxJourney(checks, FIRST_PORT + 33),
  'issue-files': (checks) => issueFilesJourney(checks, FIRST_PORT + 34),
  away: (checks) => awayJourney(checks, [FIRST_PORT + 35, FIRST_PORT + 36]),
  decisions: (checks) => decisionsJourney(checks, FIRST_PORT + 37),
  handover: (checks) => handoverJourney(checks, [FIRST_PORT + 38, FIRST_PORT + 39]),
  rewind: (checks) => rewindJourney(checks, FIRST_PORT + 40),
};

async function main() {
  process.stdout.write(`Browser journeys against ${WEB}\n`);
  const only = process.env.JOURNEY;
  if (only && !JOURNEYS[only]) throw new Error(`no journey named ${only}`);
  const checks = new Checks();
  for (const [name, journey] of Object.entries(JOURNEYS)) {
    if (only && name !== only) continue;
    try {
      await journey(checks);
    } catch (error) {
      checks.check(
        `${name} ran to the end`,
        false,
        error instanceof Error ? error.message : String(error),
      );
    }
  }
  if (checks.failures > 0) {
    process.stderr.write(`Browser journeys failed: ${checks.failures} check(s).\n`);
    process.exit(1);
  }
  process.stdout.write('Browser journeys passed.\n');
}

await main();
