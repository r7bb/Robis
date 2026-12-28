import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  auditEvents,
  courseScheduleAdds,
  courseSchedules,
  milestones,
  workspaces,
} from '@robis/database';
import { MILESTONES_PER_BOARD } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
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
} from './harness.ts';

/**
 * A course's schedule from its syllabus. Instructors preview and publish
 * it; each linked team's owners or admins see it and add it to a board of
 * their own, which is the only way anything reaches the team. Adding again
 * never makes a milestone twice, a changed schedule is offered and never
 * applied by itself, and nobody reaches another course or another team.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const SCHEDULE = [
  '# Software Studio, spring',
  '2027-02-01 Check in',
  '2027-02-03 Proposal',
  '2027-02-15 Check in',
  '17 Feb 2027 Prototype',
  '2027-03-01 Check in',
].join('\n');

async function courseOf(actor: Actor, name = 'Software Studio') {
  const made = await request('/courses', {
    method: 'POST',
    actor,
    payload: { name, term: 'Spring 2027' },
  });
  expect(made.statusCode).toBe(201);
  return made.json().course.id as string;
}

/** A course mode team: its owner, an admin and a member, and one board. */
async function team(name = 'Team Rocket') {
  const owner = await createActor(`${name} Owner`);
  const admin = await createActor(`${name} Admin`);
  const member = await createActor(`${name} Member`);
  const workspace = await createWorkspace(owner, name);
  await addMember(owner, workspace.id, admin, 'ADMIN');
  await addMember(owner, workspace.id, member, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const on = await request(`${ws}/course`, {
    method: 'PUT',
    actor: owner,
    payload: { on: true, timeZone: 'Europe/London' },
  });
  expect(on.statusCode).toBe(200);
  const board = await createProject(owner, workspace.id, 'Studio');
  return { owner, admin, member, workspace, ws, board };
}
type Team = Awaited<ReturnType<typeof team>>;

/** Ask a team to join and have its owner say yes. */
async function link(instructor: Actor, courseId: string, t: Team) {
  const asked = await request(`/courses/${courseId}/teams`, {
    method: 'POST',
    actor: instructor,
    payload: { workspace: t.workspace.id },
  });
  expect(asked.statusCode).toBe(202);
  const yes = await request(`${t.ws}/course/link/${courseId}`, {
    method: 'PUT',
    actor: t.owner,
    payload: { accept: true },
  });
  expect(yes.statusCode).toBe(200);
}

const publish = (actor: Actor, courseId: string, text = SCHEDULE) =>
  request(`/courses/${courseId}/schedule`, { method: 'PUT', actor, payload: { text } });

const view = (t: Team, actor: Actor, projectId?: string) =>
  request(`${t.ws}/course/schedule${projectId ? `?projectId=${projectId}` : ''}`, { actor });

const add = (t: Team, actor: Actor, version: number, projectId = t.board.id) =>
  request(`${t.ws}/course/schedule`, {
    method: 'POST',
    actor,
    payload: { projectId, version, timeZone: 'Asia/Tokyo' },
  });

async function boardMilestones(t: Team) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({ name: milestones.name, targetOn: milestones.targetOn })
    .from(milestones)
    .where(eq(milestones.projectId, t.board.id))
    .orderBy(milestones.position);
}

async function trail(workspaceId: string, eventType: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ payload: auditEvents.payload, actorId: auditEvents.actorId })
    .from(auditEvents)
    .where(and(eq(auditEvents.workspaceId, workspaceId), eq(auditEvents.eventType, eventType)));
  // The payload is kept as the text that was hashed.
  return rows.map((row) => ({ ...row, payload: JSON.parse(row.payload) as unknown }));
}

describe('an instructor previews and publishes', () => {
  test('a preview reads items by line with problems, keeps nothing, and is for instructors only', async () => {
    const ines = await createActor('Ines Instructor');
    const other = await createActor('Otto Other');
    const courseId = await courseOf(ines);

    const preview = await request(`/courses/${courseId}/schedule/preview`, {
      method: 'POST',
      actor: ines,
      payload: { text: `${SCHEDULE}\nsoon Demo\n2027-02-30 Nope` },
    });
    expect(preview.statusCode).toBe(200);
    expect(preview.json()).toMatchObject({
      items: [
        { line: 2, on: '2027-02-01', kind: 'checkin', title: 'Check in' },
        { line: 3, on: '2027-02-03', kind: 'milestone', title: 'Proposal' },
        { line: 4, on: '2027-02-15', kind: 'checkin' },
        { line: 5, on: '2027-02-17', kind: 'milestone', title: 'Prototype' },
        { line: 6, on: '2027-03-01', kind: 'checkin' },
      ],
      problems: [
        { line: 7, problem: 'no_date' },
        { line: 8, problem: 'bad_date' },
      ],
      checkins: { since: '2027-02-01', weekday: 1, everyWeeks: 2, exact: true },
    });
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(courseSchedules)).toEqual([]);

    for (const path of ['schedule/preview', 'schedule']) {
      const method = path === 'schedule' ? 'PUT' : 'POST';
      const refused = await request(`/courses/${courseId}/${path}`, {
        method,
        actor: other,
        payload: { text: SCHEDULE },
      });
      expect(refused.statusCode).toBe(404);
    }
    expect((await request(`/courses/${courseId}/schedule`, { actor: other })).statusCode).toBe(404);
  });

  test('publishing refuses any problem, keeps the same items as one version, and counts up on change', async () => {
    const ines = await createActor('Ines Instructor');
    const courseId = await courseOf(ines);

    const bad = await publish(ines, courseId, `${SCHEDULE}\nsoon Demo`);
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBe('bad_schedule');
    expect((await publish(ines, courseId, '# nothing yet')).statusCode).toBe(400);

    const first = await publish(ines, courseId);
    expect(first.statusCode).toBe(200);
    expect(first.json().schedule).toMatchObject({
      version: 1,
      items: [
        { on: '2027-02-01', kind: 'checkin', title: 'Check in' },
        { on: '2027-02-03', kind: 'milestone', title: 'Proposal' },
        { on: '2027-02-15', kind: 'checkin', title: 'Check in' },
        { on: '2027-02-17', kind: 'milestone', title: 'Prototype' },
        { on: '2027-03-01', kind: 'checkin', title: 'Check in' },
      ],
    });
    expect((await publish(ines, courseId, `${SCHEDULE}\n\n`)).json().schedule.version).toBe(1);
    const changed = await publish(ines, courseId, `${SCHEDULE}\n2027-03-10 Demo`);
    expect(changed.json().schedule.version).toBe(2);

    const read = await request(`/courses/${courseId}/schedule`, { actor: ines });
    expect(read.json()).toMatchObject({
      schedule: { version: 2 },
      teams: { linked: 0, added: 0 },
    });
  });

  test('each linked team’s activity says a schedule was published; other teams hear nothing', async () => {
    const ines = await createActor('Ines Instructor');
    const courseId = await courseOf(ines);
    const linked = await team('Linked');
    const asked = await team('Asked');
    await link(ines, courseId, linked);
    const ask = await request(`/courses/${courseId}/teams`, {
      method: 'POST',
      actor: ines,
      payload: { workspace: asked.workspace.id },
    });
    expect(ask.statusCode).toBe(202);

    expect((await publish(ines, courseId)).statusCode).toBe(200);
    // A quick fix soon after is a new version, but the team is not told twice.
    const fixed = await publish(ines, courseId, `${SCHEDULE}\n2027-03-10 Demo`);
    expect(fixed.json().schedule.version).toBe(2);
    expect(await trail(linked.workspace.id, 'course.schedule_published')).toEqual([
      { payload: { course: 'Software Studio', version: 1, items: 5 }, actorId: ines.id },
    ]);
    expect(await trail(asked.workspace.id, 'course.schedule_published')).toEqual([]);
    // Publishing put nothing on the team's board and left its check ins alone.
    expect(await boardMilestones(linked)).toEqual([]);
  });
});

describe('a team adds the schedule', () => {
  async function setUp() {
    const ines = await createActor('Ines Instructor');
    const courseId = await courseOf(ines);
    const t = await team();
    await link(ines, courseId, t);
    expect((await publish(ines, courseId)).statusCode).toBe(200);
    return { ines, courseId, t };
  }

  test('owners and admins see it with a preview of the board; members see it and may not add', async () => {
    const { t } = await setUp();
    const { ownerDb } = await getHarness();
    await ownerDb.insert(milestones).values({
      workspaceId: t.workspace.id,
      projectId: t.board.id,
      name: 'prototype',
      targetOn: '2027-02-10',
    });

    const seen = await view(t, t.admin, t.board.id);
    expect(seen.statusCode).toBe(200);
    expect(seen.json()).toMatchObject({
      schedule: { version: 1, course: { name: 'Software Studio', term: 'Spring 2027' } },
      added: null,
      mayAdd: true,
      board: [
        { title: 'Proposal', on: '2027-02-03', change: 'new', from: null },
        { title: 'Prototype', on: '2027-02-17', change: 'moves', from: '2027-02-10' },
      ],
    });
    const asMember = await view(t, t.member, t.board.id);
    expect(asMember.json()).toMatchObject({ mayAdd: false, board: null, schedule: { version: 1 } });
    expect((await add(t, t.member, 1)).statusCode).toBe(403);
  });

  test('adding places the milestones, sets the check in rhythm, and adding again changes nothing', async () => {
    const { ines, courseId, t } = await setUp();

    const added = await add(t, t.admin, 1);
    expect(added.statusCode).toBe(200);
    expect(added.json()).toMatchObject({
      added: { version: 1 },
      board: [
        { title: 'Proposal', change: 'same' },
        { title: 'Prototype', change: 'same' },
      ],
    });
    expect(await boardMilestones(t)).toEqual([
      { name: 'Proposal', targetOn: '2027-02-03' },
      { name: 'Prototype', targetOn: '2027-02-17' },
    ]);
    const settings = await request(`${t.ws}/checkins/settings`, { actor: t.owner });
    // Every two weeks on Mondays from 1 February; the clock already set is kept.
    expect(settings.json().settings).toMatchObject({
      everyWeeks: 2,
      weekday: 1,
      timeZone: 'Europe/London',
      nextOpensOn: '2027-02-01',
    });

    const again = await add(t, t.owner, 1);
    expect(again.statusCode).toBe(200);
    expect(await boardMilestones(t)).toHaveLength(2);
    expect(await trail(t.workspace.id, 'course.schedule_added')).toEqual([
      {
        payload: {
          course: 'Software Studio',
          version: 1,
          board: 'Studio',
          added: 2,
          moved: 0,
          checkins: true,
        },
        actorId: t.admin.id,
      },
    ]);
    const counts = await request(`/courses/${courseId}/schedule`, { actor: ines });
    expect(counts.json().teams).toEqual({ linked: 1, added: 1 });
  });

  test('a changed schedule is offered, never applied by itself, and adding it moves and adds without duplicates', async () => {
    const { ines, courseId, t } = await setUp();
    expect((await add(t, t.owner, 1)).statusCode).toBe(200);

    const next = SCHEDULE.replace('17 Feb 2027 Prototype', '24 Feb 2027 Prototype');
    expect((await publish(ines, courseId, `${next}\n2027-03-10 Demo`)).statusCode).toBe(200);
    // Nothing on the board changed until the team says so.
    expect(await boardMilestones(t)).toEqual([
      { name: 'Proposal', targetOn: '2027-02-03' },
      { name: 'Prototype', targetOn: '2027-02-17' },
    ]);
    const offered = await view(t, t.owner, t.board.id);
    expect(offered.json()).toMatchObject({
      schedule: { version: 2 },
      added: { version: 1 },
      board: [
        { title: 'Proposal', change: 'same' },
        { title: 'Prototype', change: 'moves', from: '2027-02-17', on: '2027-02-24' },
        { title: 'Demo', change: 'new' },
      ],
    });

    const stale = await add(t, t.owner, 1);
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error).toBe('schedule_changed');

    expect((await add(t, t.owner, 2)).statusCode).toBe(200);
    expect(await boardMilestones(t)).toEqual([
      { name: 'Proposal', targetOn: '2027-02-03' },
      { name: 'Prototype', targetOn: '2027-02-24' },
      { name: 'Demo', targetOn: '2027-03-10' },
    ]);
  });

  test('a board without room for the new milestones is refused whole', async () => {
    const { t } = await setUp();
    const { ownerDb } = await getHarness();
    await ownerDb.insert(milestones).values(
      Array.from({ length: MILESTONES_PER_BOARD - 1 }, (_, at) => ({
        workspaceId: t.workspace.id,
        projectId: t.board.id,
        name: `Ours ${at}`,
        position: at,
      })),
    );
    const full = await add(t, t.owner, 1);
    expect(full.statusCode).toBe(409);
    expect(full.json().error).toBe('too_many');
    expect(await boardMilestones(t)).toHaveLength(MILESTONES_PER_BOARD - 1);
    expect(await ownerDb.select().from(courseScheduleAdds)).toEqual([]);
  });
});

describe('consent and reach', () => {
  test('an instructor has no way to add into a team, even one linked to their course', async () => {
    const ines = await createActor('Ines Instructor');
    const courseId = await courseOf(ines);
    const t = await team();
    await link(ines, courseId, t);
    expect((await publish(ines, courseId)).statusCode).toBe(200);

    const tried = await add(t, ines, 1);
    expect([403, 404]).toContain(tried.statusCode);
    expect((await view(t, ines)).statusCode).not.toBe(200);
    expect(await boardMilestones(t)).toEqual([]);
  });

  test('a team not linked (only asked) has no schedule to add', async () => {
    const ines = await createActor('Ines Instructor');
    const courseId = await courseOf(ines);
    const t = await team();
    const ask = await request(`/courses/${courseId}/teams`, {
      method: 'POST',
      actor: ines,
      payload: { workspace: t.workspace.id },
    });
    expect(ask.statusCode).toBe(202);
    expect((await publish(ines, courseId)).statusCode).toBe(200);

    expect((await view(t, t.owner)).json()).toMatchObject({ schedule: null, added: null });
    const refused = await add(t, t.owner, 1);
    expect(refused.statusCode).toBe(404);
    expect(await boardMilestones(t)).toEqual([]);
  });

  test('a team adds only its own course’s schedule, onto only its own boards', async () => {
    const ines = await createActor('Ines Instructor');
    const olga = await createActor('Olga Other');
    const mine = await courseOf(ines, 'Mine');
    const theirs = await courseOf(olga, 'Theirs');
    const ours = await team('Ours');
    const other = await team('Other');
    await link(ines, mine, ours);
    await link(olga, theirs, other);
    expect((await publish(ines, mine)).statusCode).toBe(200);

    // The other course's team sees no schedule, as its own course has none.
    expect((await view(other, other.owner)).json().schedule).toBeNull();
    expect((await add(other, other.owner, 1)).statusCode).toBe(404);
    // Nor can another course's instructor read or publish this one.
    expect((await request(`/courses/${mine}/schedule`, { actor: olga })).statusCode).toBe(404);
    expect((await publish(olga, mine)).statusCode).toBe(404);

    // A board in another workspace is not one of this team's.
    const elsewhere = await add(ours, ours.owner, 1, other.board.id);
    expect(elsewhere.statusCode).toBe(404);
    expect((await view(ours, ours.owner, other.board.id)).statusCode).toBe(404);
    expect(await boardMilestones(other)).toEqual([]);
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(courseScheduleAdds)).toEqual([]);
  });

  test('leaving the course takes the schedule away, and joining again offers it afresh', async () => {
    const ines = await createActor('Ines Instructor');
    const courseId = await courseOf(ines);
    const t = await team();
    await link(ines, courseId, t);
    expect((await publish(ines, courseId)).statusCode).toBe(200);
    expect((await add(t, t.owner, 1)).statusCode).toBe(200);
    const { ownerDb } = await getHarness();
    // Check ins as course mode set them, so the schedule's own are seen to stay.
    await ownerDb
      .update(workspaces)
      .set({ checkinEveryWeeks: 4 })
      .where(eq(workspaces.id, t.workspace.id));
    const left = await request(`${t.ws}/course/link`, { method: 'DELETE', actor: t.owner });
    expect(left.statusCode).toBe(200);
    expect((await view(t, t.owner)).json().schedule).toBeNull();
    expect((await add(t, t.owner, 1)).statusCode).toBe(404);

    // Joining again, an add from before counts as never made.
    await link(ines, courseId, t);
    expect((await view(t, t.owner)).json()).toMatchObject({
      schedule: { version: 1 },
      added: null,
    });
    const [row] = await ownerDb
      .select({ everyWeeks: workspaces.checkinEveryWeeks })
      .from(workspaces)
      .where(eq(workspaces.id, t.workspace.id));
    // Leaving changes nothing the team set.
    expect(row?.everyWeeks).toBe(4);
  });
});
