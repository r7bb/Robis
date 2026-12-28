import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { type DemoDecisionSet, RELAUNCH_DECISIONS } from '@robis/api/demo-decisions';
import {
  checkinResponses,
  checkinRounds,
  meetings,
  projects,
  publishedProofs,
  retros,
  workspaces,
} from '@robis/database';
import {
  COURSE_ANSWERS,
  COURSE_CHARTER,
  COURSE_CYCLE,
  COURSE_MEETING,
  COURSE_RETRO_CARDS,
  COURSE_WORKSPACE,
  publishCourseProof,
} from '@robis/scripts/db/seed-course.ts';
import {
  COURSE_DECISIONS,
  DECISIONS_BY_SLUG,
  ENGINEERING_DECISIONS,
  LAUNCH_DECISIONS,
} from '@robis/scripts/db/seed-decisions.ts';
import { type SeedEnv, seedExtraWorkspaces } from '@robis/scripts/db/seed-extra.ts';
import { type Caller, courseDay, makeDecisions } from '@robis/scripts/demo/day-decisions.ts';
import {
  DECISION_OPTION_LABEL_MAX,
  DECISION_OPTION_REASON_MAX,
  DECISION_RATIONALE_MAX,
  DECISION_STATEMENT_MAX,
  DECISION_TITLE_MAX,
  DEMO_WORKSPACE,
  RETRO_CARD_MAX,
  slugify,
} from '@robis/shared';
import { count, eq } from 'drizzle-orm';
import { expectPastMeeting, expectRetro } from './demo-past-checks.ts';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
  TEST_PROOF_SIGNING_KEY,
} from './harness.ts';

/**
 * Decisions and a course team in the demo data (ui-review-2, beyond the
 * screens 1): the seed's course workspace, made through the API's own
 * writes, has course mode on, a charter, a first check in round over with
 * answers, an observer and decisions; demo:day records a workspace's
 * decisions through the API once, and carries a course workspace's day on.
 * Every decided decision verifies against its signed record.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Summary = { id: string; title: string; status: string; revisitOn: string | null };

/** An actor as demo:day's runner calls the API, through the test app. */
const callerOf = (actor: Actor): Caller => ({
  userId: actor.id,
  call: async <T>(method: string, path: string, body?: unknown) => {
    const response = await request(path, {
      method: method as 'GET' | 'POST' | 'PUT',
      actor,
      payload: body,
    });
    if (response.statusCode >= 300) {
      throw new Error(`${method} ${path}: ${response.statusCode} ${response.body}`);
    }
    return (response.statusCode === 204 ? {} : response.json()) as T;
  },
});

/** A team as the seed has it: an owner, two members and a guest, on a board with #general. */
async function team() {
  // One at a time, as sign-ups are limited per network.
  const owner = await createActor('Rohit');
  const alex = await createActor('Alex');
  const john = await createActor('John');
  const mia = await createActor('Mia');
  const workspace = await createWorkspace(owner, 'Group project');
  await addMember(owner, workspace.id, alex, 'MEMBER');
  await addMember(owner, workspace.id, john, 'MEMBER');
  await addMember(owner, workspace.id, mia, 'GUEST');
  const project = await createProject(owner, workspace.id, 'Usability study');
  const { channels } = (
    await request(`/workspaces/${workspace.id}/channels`, { actor: owner })
  ).json() as { channels: { id: string; name: string }[] };
  const general = channels.find((channel) => channel.name === 'general')!;
  const idByEmail = new Map([
    ['rohit@robis.test', owner.id],
    ['alex@robis.test', alex.id],
    ['john@robis.test', john.id],
    ['mia@robis.test', mia.id],
  ]);
  return {
    owner,
    alex,
    john,
    mia,
    made: {
      workspaceId: workspace.id,
      projectId: project.id,
      channelId: general.id,
      ownerId: owner.id,
      idByEmail,
    },
  };
}

async function seedCourse() {
  const seeded = await team();
  const { db } = await getHarness();
  await db.transaction((tx) => COURSE_WORKSPACE.fill!(tx, seeded.made));
  return seeded;
}

/** The decisions listed, by title, and each decided one's verification. */
async function decisionsIn(actor: Actor, workspaceId: string) {
  const base = `/workspaces/${workspaceId}`;
  const listed = (await request(`${base}/decisions`, { actor })).json().decisions as Summary[];
  const verified = await Promise.all(
    listed
      .filter((decision) => decision.status !== 'proposed')
      .map(
        async (decision) =>
          (await request(`${base}/decisions/${decision.id}/verify`, { actor })).json()
            .state as string,
      ),
  );
  return { byTitle: new Map(listed.map((d) => [d.title, d])), count: listed.length, verified };
}

/**
 * Each part of the set in the state it plays, and every decided one intact;
 * `more` decisions beside the set, of which `moreDecided` are decided.
 */
function expectStates(
  found: Awaited<ReturnType<typeof decisionsIn>>,
  set: DemoDecisionSet,
  { more, moreDecided }: { more: number; moreDecided: number } = { more: 0, moreDecided: 0 },
) {
  expect(found.count).toBe(5 + more);
  expect(found.byTitle.get(set.decided.title)?.status).toBe('decided');
  expect(found.byTitle.get(set.superseded.title)?.status).toBe('superseded');
  expect(found.byTitle.get(set.replacement.title)?.status).toBe('decided');
  expect(found.byTitle.get(set.revisit.title)?.status).toBe('decided');
  expect(found.byTitle.get(set.revisit.title)?.revisitOn).toEqual(expect.any(String));
  expect(found.byTitle.get(set.fromMessage.title)?.status).toBe('proposed');
  expect(found.verified).toEqual(Array(4 + moreDecided).fill('intact'));
}

describe("the seed's course workspace", () => {
  test('course mode is on, with a charter two have agreed to and a guest observing', async () => {
    const { owner, mia, made } = await seedCourse();
    const course = (
      await request(`/workspaces/${made.workspaceId}/course`, { actor: owner })
    ).json();
    expect(course).toMatchObject({ on: true, checkinsOn: true });
    expect(course.charterDocumentId).toEqual(expect.any(String));
    expect(course.observers).toEqual([expect.objectContaining({ userId: mia.id })]);
    const charter = (
      await request(
        `/workspaces/${made.workspaceId}/documents/${course.charterDocumentId}/charter`,
        { actor: owner },
      )
    ).json();
    expect(charter.charter.title).toBe(COURSE_CHARTER.title);
    const agreed = (charter.charter.people as { agreedVersion: string | null }[]).filter(
      (person) => person.agreedVersion === charter.charter.version,
    );
    expect(agreed).toHaveLength(2);
    expect(charter.charter.people).toHaveLength(3);
  });

  test('its first check in round is over, answered by the three of them', async () => {
    const { owner, mia, made } = await seedCourse();
    const { ownerDb } = await getHarness();
    const rounds = await ownerDb
      .select()
      .from(checkinRounds)
      .where(eq(checkinRounds.workspaceId, made.workspaceId));
    expect(rounds).toHaveLength(1);
    expect(rounds[0]!.closedAt).not.toBeNull();
    expect(rounds[0]!.closesAt.getTime()).toBeLessThanOrEqual(Date.now());
    const answers = await ownerDb
      .select()
      .from(checkinResponses)
      .where(eq(checkinResponses.workspaceId, made.workspaceId));
    expect(answers).toHaveLength(Object.keys(COURSE_ANSWERS).length);
    for (const answer of answers) {
      expect(answer.submittedAt.getTime()).toBeGreaterThanOrEqual(rounds[0]!.opensAt.getTime());
      expect(answer.submittedAt.getTime()).toBeLessThan(rounds[0]!.closesAt.getTime());
    }

    const results = (
      await request(`/workspaces/${made.workspaceId}/checkins/results`, { actor: owner })
    ).json();
    expect(results.round?.opensOn).toBe(rounds[0]!.opensOn);
    const observed = (
      await request(`/workspaces/${made.workspaceId}/observer/checkins`, { actor: mia })
    ).json();
    expect(observed.rounds).toEqual([
      expect.objectContaining({ opensOn: rounds[0]!.opensOn, agreed: 3 }),
    ]);
  });

  test('the team has its decisions, each decided one intact, and the trail verifies', async () => {
    const { owner, mia, made } = await seedCourse();
    // Beside the set: one recorded and decided at the meeting, one from the retrospective.
    expectStates(await decisionsIn(owner, made.workspaceId), COURSE_DECISIONS, {
      more: 2,
      moreDecided: 1,
    });
    const observed = (
      await request(`/workspaces/${made.workspaceId}/observer/decisions`, { actor: mia })
    ).json();
    expect(observed.decisions).toHaveLength(7);
    const chain = (
      await request(`/workspaces/${made.workspaceId}/audit/verify?full=1`, {
        method: 'POST',
        actor: owner,
      })
    ).json();
    expect(chain).toMatchObject({ ok: true, broken: null });
  });
});

const WITH_KEY: SeedEnv = {
  webOrigin: 'http://localhost:3000',
  proofSigningKey: TEST_PROOF_SIGNING_KEY,
};

/** What the seed prints while the test runs, kept rather than shown. */
async function printed<T>(run: () => Promise<T>): Promise<{ result: T; lines: string[] }> {
  const lines: string[] = [];
  const log = console.log;
  console.log = (...words: unknown[]) => lines.push(words.join(' '));
  try {
    return { result: await run(), lines };
  } finally {
    console.log = log;
  }
}

describe("the course workspace's meeting, retrospective and proof", () => {
  test('the meeting two days ago recorded a decision and made an issue from its notes', async () => {
    const { owner, made } = await seedCourse();
    await expectPastMeeting(owner, made.workspaceId, COURSE_MEETING, 3);
  });

  test('the fortnight just ended has a retrospective, one card a decision waiting to be decided', async () => {
    const { owner, made } = await seedCourse();
    const cycles = (
      await request(`/workspaces/${made.workspaceId}/projects/${made.projectId}/cycles`, {
        actor: owner,
      })
    ).json().cycles as { name: string; endsOn: string }[];
    expect(cycles.map((cycle) => cycle.name)).toEqual([COURSE_CYCLE.name]);
    await expectRetro(owner, made.workspaceId, made.projectId, COURSE_RETRO_CARDS, made.idByEmail);
  });

  test('pages are on; with a key the owner’s page is published, opens and checks', async () => {
    const { owner, made } = await seedCourse();
    const mine = await request(`/workspaces/${made.workspaceId}/proof`, { actor: owner });
    expect(mine.json()).toMatchObject({ page: null, allowed: true });
    const { db } = await getHarness();
    expect((await printed(() => publishCourseProof(db, made, WITH_KEY))).result).toBe(true);

    const page = (await request(`/workspaces/${made.workspaceId}/proof`, { actor: owner })).json()
      .page as { slug: string; path: string };
    expect(page.path).toBe(`/proof/${page.slug}`);
    const open = await request(`/public/proofs/${page.slug}`);
    expect(open.statusCode).toBe(200);
    const shown = open.json() as {
      summary: { person: { name: string }; workspace: { name: string }; categories: unknown[] };
      file: unknown;
    };
    expect(shown.summary.workspace.name).toBe('Group project');
    expect(shown.summary.categories.length).toBeGreaterThan(0);
    const checked = await request('/public/proofs/check', {
      method: 'POST',
      payload: { file: shown.file },
    });
    expect(checked.json()).toMatchObject({ ok: true });
  });

  test('without a key, or with one that is not a key, it says so and publishes nothing', async () => {
    const { made } = await seedCourse();
    const { db, ownerDb } = await getHarness();
    for (const proofSigningKey of ['', 'not-a-key']) {
      const run = await printed(() =>
        publishCourseProof(db, made, { ...WITH_KEY, proofSigningKey }),
      );
      expect(run.result).toBe(false);
      expect(run.lines).toEqual([
        expect.stringContaining('Group project: no proof of work page published'),
      ]);
      expect(run.lines.join('')).not.toContain(proofSigningKey || 'unset');
    }
    const pages = await ownerDb
      .select({ n: count() })
      .from(publishedProofs)
      .where(eq(publishedProofs.workspaceId, made.workspaceId));
    expect(pages[0]!.n).toBe(0);
  });

  test('seeding again adds nothing: one meeting, one retrospective, one page', async () => {
    const owner = await createActor('Rohit');
    const alex = await createActor('Alex');
    const idByEmail = new Map([
      ['rohit@robis.test', owner.id],
      ['alex@robis.test', alex.id],
    ]);
    const { db, ownerDb } = await getHarness();
    const first = await printed(() => seedExtraWorkspaces(db, owner.id, idByEmail, WITH_KEY));
    expect(first.result).toContain(COURSE_WORKSPACE.name);
    const again = await printed(() => seedExtraWorkspaces(db, owner.id, idByEmail, WITH_KEY));
    expect(again.result).toEqual([]);

    const [course] = await ownerDb
      .select({ id: workspaces.id, proofs: workspaces.proofPagesEnabled })
      .from(workspaces)
      .where(eq(workspaces.slug, slugify(COURSE_WORKSPACE.name)));
    expect(course!.proofs).toBe(true);
    const howMany = async (table: typeof meetings | typeof retros | typeof publishedProofs) =>
      (
        await ownerDb.select({ n: count() }).from(table).where(eq(table.workspaceId, course!.id))
      )[0]!.n;
    expect(await howMany(meetings)).toBe(1);
    expect(await howMany(retros)).toBe(1);
    expect(await howMany(publishedProofs)).toBe(1);
    // Only the owner and Alex seeded: John's cards and +1s are left out, and the trail verifies.
    await expectRetro(owner, course!.id, await boardOf(course!.id), COURSE_RETRO_CARDS, idByEmail);
    const chain = (
      await request(`/workspaces/${course!.id}/audit/verify?full=1`, {
        method: 'POST',
        actor: owner,
      })
    ).json();
    expect(chain).toMatchObject({ ok: true, broken: null });
  });
});

/** A workspace's one board. */
async function boardOf(workspaceId: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.workspaceId, workspaceId));
  return row!.id;
}

describe("demo:day's decisions and course day", () => {
  test('records a set through the API once: running again adds none', async () => {
    const { owner, alex, made } = await team();
    const owned = callerOf(owner);
    const made1 = await makeDecisions(
      owned,
      callerOf(alex),
      made.workspaceId,
      LAUNCH_DECISIONS,
      '2026-12-14',
    );
    expect(made1).toBe(5);
    const found = await decisionsIn(owner, made.workspaceId);
    expectStates(found, LAUNCH_DECISIONS);
    expect(found.byTitle.get(LAUNCH_DECISIONS.revisit.title)?.revisitOn).toBe('2027-01-13');
    const sources = (
      await request(
        `/workspaces/${made.workspaceId}/decisions/${found.byTitle.get(LAUNCH_DECISIONS.fromMessage.title)!.id}/sources`,
        { actor: owner },
      )
    ).json().sources;
    expect(sources).toEqual([
      expect.objectContaining({ kind: 'message', state: 'shown', title: '#general' }),
    ]);

    const again = await makeDecisions(
      owned,
      callerOf(alex),
      made.workspaceId,
      LAUNCH_DECISIONS,
      '2026-12-14',
    );
    expect(again).toBe(0);
    expect((await decisionsIn(owner, made.workspaceId)).count).toBe(5);
  });

  test('in the course workspace, the one still to agree agrees, and a guest observes if nobody is', async () => {
    const { owner, alex, john, mia, made } = await seedCourse();
    const people = [owner, alex, john].map(callerOf);
    await request(`/workspaces/${made.workspaceId}/course/observers/${mia.id}`, {
      method: 'PUT',
      actor: owner,
      payload: { observer: false },
    });

    expect(await courseDay(callerOf(owner), people, made.workspaceId)).toEqual({
      agreed: 1,
      observer: 1,
    });
    expect(await courseDay(callerOf(owner), people, made.workspaceId)).toEqual({
      agreed: 0,
      observer: 0,
    });
    const course = (
      await request(`/workspaces/${made.workspaceId}/course`, { actor: owner })
    ).json();
    expect(course.observers).toEqual([expect.objectContaining({ userId: mia.id })]);
  });

  test('a workspace not for a course has no course day', async () => {
    const { owner, made } = await team();
    expect(await courseDay(callerOf(owner), [callerOf(owner)], made.workspaceId)).toBeNull();
  });
});

describe('the demo decisions’ words', () => {
  const sets = { RELAUNCH_DECISIONS, ...DECISIONS_BY_SLUG };

  test('every seeded workspace with decisions has its own set', () => {
    expect(DECISIONS_BY_SLUG).toEqual({
      engineering: ENGINEERING_DECISIONS,
      launch: LAUNCH_DECISIONS,
      'group-project': COURSE_DECISIONS,
    });
  });

  test('fit the limits and keep the house rules: no long dashes, curly apostrophes', () => {
    // With the meetings' notes and the retrospectives' cards beside them.
    const words: string[] = [COURSE_CHARTER.body];
    for (const set of Object.values(sets)) {
      for (const decision of Object.values(set)) {
        expect(decision.title.length).toBeLessThanOrEqual(DECISION_TITLE_MAX);
        expect(decision.statement.length).toBeLessThanOrEqual(DECISION_STATEMENT_MAX);
        expect(decision.rationale.length).toBeLessThanOrEqual(DECISION_RATIONALE_MAX);
        words.push(decision.title, decision.statement, decision.rationale);
        for (const option of decision.options) {
          expect(option.label.length).toBeLessThanOrEqual(DECISION_OPTION_LABEL_MAX);
          expect((option.reason ?? '').length).toBeLessThanOrEqual(DECISION_OPTION_REASON_MAX);
          words.push(option.label, option.reason ?? '');
        }
      }
      words.push(set.fromMessage.message);
    }
    for (const answer of Object.values(COURSE_ANSWERS)) {
      words.push(
        answer.did,
        answer.blockedBy,
        ...Object.values(answer.ratings).map((r) => r.note ?? ''),
      );
    }
    const cards = [...COURSE_RETRO_CARDS, ...DEMO_WORKSPACE.retro.cards];
    for (const card of cards) expect(card.body.length).toBeLessThanOrEqual(RETRO_CARD_MAX);
    for (const meeting of [COURSE_MEETING, DEMO_WORKSPACE.pastMeeting]) {
      words.push(meeting.title, meeting.agenda, ...meeting.notes);
    }
    words.push(...cards.map((card) => card.body));
    for (const line of words) {
      expect(line).not.toMatch(/[–—]/);
      expect(line).not.toContain("'");
    }
  });
});
