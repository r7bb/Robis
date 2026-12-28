/**
 * A course team's workspace (D4, D5), seeded beside the others: three
 * students on a usability study and their tutor as a guest. Course mode
 * has been on for a few weeks, so the first check in round is over with
 * the team's answers in it; the team's charter is chosen, agreed to by two
 * of them so far; the tutor is the observer; and the team has decisions.
 * Its first fortnight is over, looked back on in a retrospective, and the
 * team met two days ago: the meeting's notes record a decision and made
 * an issue. Proof of work pages are on, and once the workspace is saved
 * the owner publishes one, when the seed has a signing key.
 * All through the API's own writes (`@robis/api/demo-course` and its
 * neighbours), so the audit trail and the decided decisions verify. People
 * not seeded (no `--team`) are left out, and with them their answers,
 * cards and votes, and the observer.
 */

import { fillDemoCourse } from '@robis/api/demo-course';
import { addDemoDecisions } from '@robis/api/demo-decisions';
import { addDemoPastMeeting, type DemoPastMeeting } from '@robis/api/demo-meeting';
import { addDemoRetro, type DemoRetroCard } from '@robis/api/demo-retro';
import { publishProof, setProofPages } from '@robis/api/proof-publish';
import { proofKeysFrom } from '@robis/api/proof-signing';
import { cycles, type Database, issues, recordAudit, type Tx } from '@robis/database';
import { addDays, type CheckinAnswer, dayIn, instantOf, shiftDay, wallOf } from '@robis/shared';
import { and, eq, inArray } from 'drizzle-orm';
import { COURSE_DECISIONS } from './seed-decisions.ts';
import type { ExtraWorkspace, SeedEnv, SeededWorkspace } from './seed-extra.ts';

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

/** The fortnight just over, which the retrospective looks back on, with the work done in it. */
export const COURSE_CYCLE = {
  name: 'First fortnight',
  /** Days back from today to its first and last days. */
  startedDaysAgo: 16,
  endedDaysAgo: 3,
  issues: ['Book the room for the sessions', 'Build the clickable prototype'],
};

/** The meeting two days ago, at five, as the charter says. */
export const COURSE_MEETING: DemoPastMeeting & { daysAgo: number; hour: number } = {
  title: 'Thursday check-in',
  agenda: 'The test script, recruitment and the room for the sessions. A demo meeting.',
  durationMinutes: 30,
  daysAgo: 2,
  hour: 17,
  notes: [
    'All three of us; our tutor sent apologies.',
    '- Test script: tasks one and two are done, task three needs rewording.',
    '- Recruitment: two people booked so far, from the library’s noticeboard.',
    'Decision: One of us leads each session and another takes notes',
    '- [ ] Ask the library for a second room as a backup',
    'TODO: Send the consent form to everyone booked',
  ],
  decisionLine: 3,
  issueLine: 4,
};

/** The retrospective on the fortnight: cards by email, one turned into a decision. */
export const COURSE_RETRO_CARDS: readonly DemoRetroCard[] = [
  {
    column: 'went_well',
    body: 'The prototype was ready a day early, so we could try it on two phones.',
    author: 'alex@robis.test',
    votes: [OWNER, 'john@robis.test'],
  },
  {
    column: 'went_well',
    body: 'Meetings stayed short because we kept to the agenda.',
    author: 'john@robis.test',
  },
  {
    column: 'went_badly',
    body: 'The recruitment post went out late and we lost most of a week.',
    author: 'john@robis.test',
    votes: [OWNER],
  },
  {
    column: 'went_badly',
    body: 'Nobody could be booked until the consent form came back.',
    author: OWNER,
  },
  {
    column: 'try_next',
    body: 'Send anything our tutor must sign off by the Monday of the week before.',
    author: OWNER,
    votes: ['alex@robis.test'],
    toDecision: true,
  },
  {
    column: 'try_next',
    body: 'Pair up on recruitment, so it never rests on one person.',
    author: 'alex@robis.test',
  },
];

/** The owner's proof of work page covers the last four weeks. */
const PROOF_DAYS = 28;

/** The fortnight, planned as the cycles route plans one, with its finished work in it. */
async function addCycle(tx: Tx, made: SeededWorkspace, now: Date) {
  const today = dayIn(now, ZONE);
  const [cycle] = await tx
    .insert(cycles)
    .values({
      workspaceId: made.workspaceId,
      projectId: made.projectId,
      name: COURSE_CYCLE.name,
      startsOn: shiftDay(today, -COURSE_CYCLE.startedDaysAgo),
      endsOn: shiftDay(today, -COURSE_CYCLE.endedDaysAgo),
      timeZone: ZONE,
      createdBy: made.ownerId,
    })
    .returning({ id: cycles.id, name: cycles.name });
  await recordAudit(
    tx,
    { id: made.ownerId, kind: 'human' },
    {
      workspaceId: made.workspaceId,
      entityType: 'project',
      entityId: made.projectId,
      eventType: 'cycle.created',
      payload: { cycleId: cycle!.id, name: cycle!.name },
    },
  );
  await tx
    .update(issues)
    .set({ cycleId: cycle!.id })
    .where(
      and(
        eq(issues.workspaceId, made.workspaceId),
        eq(issues.projectId, made.projectId),
        inArray(issues.title, COURSE_CYCLE.issues),
      ),
    );
  return cycle!;
}

/** The meeting held two days ago, and the retrospective on the fortnight. */
async function addMeetingAndRetro(tx: Tx, made: SeededWorkspace, now: Date) {
  const idOf = (email: string) => made.idByEmail.get(email);
  const owner = { id: made.ownerId, role: 'OWNER' as const };
  const met = addDays(wallOf(now, ZONE), -COURSE_MEETING.daysAgo);
  await addDemoPastMeeting(
    tx,
    {
      workspaceId: made.workspaceId,
      projectId: made.projectId,
      organizer: owner,
      attendeeIds: Object.keys(COURSE_ANSWERS).flatMap((email) => idOf(email) ?? []),
      startsAt: instantOf({ ...met, hour: COURSE_MEETING.hour, minute: 0 }, ZONE),
      timeZone: ZONE,
      now,
    },
    COURSE_MEETING,
  );
  const cycle = await addCycle(tx, made, now);
  await addDemoRetro(
    tx,
    {
      workspaceId: made.workspaceId,
      projectId: made.projectId,
      cycle,
      starter: owner,
      people: made.idByEmail,
    },
    COURSE_RETRO_CARDS,
  );
  await setProofPages(tx, { id: made.ownerId, kind: 'human' }, made.workspaceId, true);
}

/**
 * The owner's proof of work page, signed with the seed's key: read from
 * the committed workspace, so it runs once that is saved. Without a key,
 * or with one that is not a key, it says so and publishes nothing; a key
 * is never made or written here.
 */
export async function publishCourseProof(
  db: Database,
  made: SeededWorkspace,
  env: SeedEnv,
): Promise<boolean> {
  const skip = (why: string) => {
    console.log(`Group project: no proof of work page published, ${why}.`);
    return false;
  };
  if (!env.proofSigningKey.trim()) {
    return skip('as PROOF_SIGNING_KEY is not set for the seed (bun run proof:key makes one)');
  }
  let signer: ReturnType<typeof proofKeysFrom>['signer'];
  try {
    signer = proofKeysFrom(env.proofSigningKey, '').signer;
  } catch {
    return skip('as PROOF_SIGNING_KEY is not a 32 byte Ed25519 seed in base64');
  }
  if (!signer) return skip('as there is no signing key');
  const now = new Date();
  const to = dayIn(now, ZONE);
  await publishProof(db, {
    workspaceId: made.workspaceId,
    actor: { id: made.ownerId, kind: 'human' },
    period: { from: shiftDay(to, 1 - PROOF_DAYS), to, timeZone: ZONE },
    listed: false,
    signer,
    issuer: env.webOrigin,
    now,
  });
  return true;
}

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
  await addMeetingAndRetro(tx, made, now);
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
  after: async (db, made, env) => {
    await publishCourseProof(db, made, env);
  },
};
