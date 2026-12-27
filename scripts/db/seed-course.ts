/**
 * A course team's workspace (D4, D5), seeded beside the others: three
 * students on a usability study and their tutor as a guest. Course mode
 * has been on for a few weeks, so the first check in round is over with
 * the team's answers in it; the team's charter is chosen, agreed to by two
 * of them so far; the tutor is the observer; and the team has decisions.
 * All through the API's own writes (`@robis/api/demo-course`), so the
 * audit trail and the decided decisions verify. People not seeded (no
 * `--team`) are left out, and with them their answers and the observer.
 */

import { fillDemoCourse } from '@robis/api/demo-course';
import { addDemoDecisions } from '@robis/api/demo-decisions';
import type { Tx } from '@robis/database';
import { type CheckinAnswer, dayIn } from '@robis/shared';
import { COURSE_DECISIONS } from './seed-decisions.ts';
import type { ExtraWorkspace, SeededWorkspace } from './seed-extra.ts';

const OWNER = 'rohit@robis.test';
const TUTOR = 'mia@robis.test';
const ZONE = 'Europe/London';

export const COURSE_CHARTER = {
  title: 'Team charter',
  body: `# Team charter

## How we work
- We meet on Tuesdays and Thursdays at five, online when someone cannot be there in person.
- The work lives on the board: if it is not an issue, nobody is doing it.
- Anyone stuck for more than a day says so in #general.

## How we decide
Small things: whoever is doing the work. Anything that changes the study: a decision in Robis, so the reasons stay with it.

## When things go wrong
If someone misses two meetings in a row, we talk to them first, then to our tutor.

This is a demo charter.
`,
};

/** Who has agreed to the charter so far; the rest are asked to. */
const AGREED = [OWNER, 'alex@robis.test'];

type Answer = {
  did: string;
  blockedBy: string;
  ratings: Record<string, { answer: CheckinAnswer; note?: string }>;
};

/** Each student's answer to the first round, with how each teammate did, by email. */
export const COURSE_ANSWERS: Record<string, Answer> = {
  [OWNER]: {
    did: 'Wrote the test script’s first two tasks and booked the room for the sessions.',
    blockedBy: 'Waiting on the consent form before I can book anyone.',
    ratings: {
      'alex@robis.test': { answer: 'yes', note: 'Had the prototype ready a day early.' },
      'john@robis.test': { answer: 'partly', note: 'The recruitment post went out late.' },
    },
  },
  'alex@robis.test': {
    did: 'Built the clickable prototype for the three tasks and tried it on two phones.',
    blockedBy: 'Nothing this round.',
    ratings: {
      [OWNER]: { answer: 'yes' },
      'john@robis.test': { answer: 'partly', note: 'Needed a nudge on the recruitment post.' },
    },
  },
  'john@robis.test': {
    did: 'Drafted the recruitment post and the consent form, and sent the form to our tutor.',
    blockedBy: 'Had two deadlines in another module the same week.',
    ratings: {
      [OWNER]: { answer: 'yes', note: 'Kept the meetings short and on time.' },
      'alex@robis.test': { answer: 'yes' },
    },
  },
};

/** The charter, the closed round and the observer, then the team's decisions. */
async function fillCourse(tx: Tx, made: SeededWorkspace) {
  const idOf = (email: string) => made.idByEmail.get(email);
  const students = Object.keys(COURSE_ANSWERS).filter((email) => idOf(email));
  const now = new Date();
  await fillDemoCourse(tx, {
    workspaceId: made.workspaceId,
    owner: { id: made.ownerId },
    timeZone: ZONE,
    now,
    team: students.map((email) => ({ id: idOf(email)! })),
    charter: COURSE_CHARTER,
    agreed: AGREED.flatMap((email) => idOf(email) ?? []),
    answers: students.map((email) => {
      const { ratings, ...words } = COURSE_ANSWERS[email]!;
      return {
        userId: idOf(email)!,
        answer: {
          ...words,
          ratings: Object.entries(ratings).flatMap(([ratee, rating]) => {
            const rateeId = idOf(ratee);
            return rateeId ? [{ rateeId, answer: rating.answer, note: rating.note ?? null }] : [];
          }),
        },
      };
    }),
    observerId: idOf(TUTOR) ?? null,
  });
  await addDemoDecisions(
    tx,
    {
      workspaceId: made.workspaceId,
      projectId: made.projectId,
      channelId: made.channelId,
      decider: { id: made.ownerId, role: 'OWNER' },
      messageAuthorId: idOf('john@robis.test') ?? made.ownerId,
      today: dayIn(now, ZONE),
    },
    COURSE_DECISIONS,
  );
}

export const COURSE_WORKSPACE: ExtraWorkspace = {
  name: 'Group project',
  theme: 'paper',
  roles: {
    [OWNER]: 'OWNER',
    'alex@robis.test': 'MEMBER',
    'john@robis.test': 'MEMBER',
    [TUTOR]: 'GUEST',
  },
  project: {
    key: 'UX',
    name: 'Usability study',
    description: 'Our course project: test the library app with five new people and write it up.',
    issues: [
      {
        title: 'Write the test script',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        assignee: OWNER,
        daysAgo: 2,
      },
      {
        title: 'Recruit five participants from outside the course',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        assignee: 'john@robis.test',
        daysAgo: 4,
      },
      {
        title: 'Book the room for the sessions',
        status: 'DONE',
        priority: 'MEDIUM',
        assignee: OWNER,
        daysAgo: 9,
      },
      {
        title: 'Build the clickable prototype',
        status: 'DONE',
        priority: 'HIGH',
        assignee: 'alex@robis.test',
        daysAgo: 12,
      },
      {
        title: 'Write up the first round’s findings',
        status: 'TODO',
        priority: 'MEDIUM',
        assignee: 'alex@robis.test',
        daysAgo: 1,
      },
    ],
  },
  fill: fillCourse,
};
