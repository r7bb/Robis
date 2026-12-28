import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  courseRoster,
  courses,
  courseTeams,
  workspaceInvitations,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { ROSTER_MAX } from '@robis/shared';
import { eq, inArray } from 'drizzle-orm';
import {
  type Actor,
  closeHarness,
  createActor,
  getHarness,
  getMailer,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Forming a course's teams: a roster read, every bad line reported by its
 * number and nothing kept; teams proposed within the sizes; then made, a
 * course mode workspace a team, everyone invited by address through the
 * ordinary invitation, and the roster deleted. The first student in owns
 * the team; the instructor never has a seat in it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function course(instructor: Actor) {
  const made = await request('/courses', {
    method: 'POST',
    actor: instructor,
    payload: { name: 'Studio', term: 'Spring 2027' },
  });
  expect(made.statusCode).toBe(201);
  return made.json().course.id as string;
}

const student = (i: number) => `student${i}@uni.test`;

/** A roster of `people`, skills and free times varied, with a column never read. */
function roster(people: number) {
  const lines = Array.from(
    { length: people },
    (_, i) =>
      `Student ${i},${student(i)},${['design', 'code', 'writing'][i % 3]},${['Mon', 'Wed'][i % 2]} 9-12,${i % 2 ? 'F' : 'M'}`,
  );
  return ['name,email,skills,free,gender', ...lines].join('\n');
}

const propose = (actor: Actor, courseId: string, csv: string, min = 3, max = 4) =>
  request(`/courses/${courseId}/roster`, { method: 'POST', actor, payload: { csv, min, max } });

describe('proposing teams', () => {
  test('bad lines are reported by number and nothing is kept', async () => {
    const ines = await createActor('Ines');
    const courseId = await course(ines);
    const answer = await propose(
      ines,
      courseId,
      'name,email\nAda,ada@uni.test\n,nobody@uni.test\nBen,not-an-address\nAda Again,ada@uni.test',
    );
    expect(answer.statusCode).toBe(200);
    expect(answer.json()).toMatchObject({
      proposal: null,
      problems: [
        { line: 3, problem: 'missing_name' },
        { line: 4, problem: 'bad_email' },
        { line: 5, problem: 'duplicate_email' },
      ],
    });
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(courseRoster)).toEqual([]);
    expect(
      (await request(`/courses/${courseId}/roster`, { actor: ines })).json().proposal,
    ).toBeNull();
  });

  test('a roster too big, or sizes that cannot be met, propose nothing', async () => {
    const ines = await createActor('Ines');
    const courseId = await course(ines);
    const big = await propose(ines, courseId, roster(ROSTER_MAX + 1));
    expect(big.json().problems).toEqual([{ line: ROSTER_MAX + 2, problem: 'too_many_people' }]);
    const tight = await propose(ines, courseId, roster(7), 4, 5);
    expect(tight.json()).toMatchObject({ proposal: null, unformed: 'sizes', problems: [] });
  });

  test('teams within the sizes, from skills and free times only; kept for the course alone', async () => {
    const ines = await createActor('Ines');
    const stranger = await createActor('Stranger');
    const courseId = await course(ines);
    const answer = (await propose(ines, courseId, roster(10))).json();
    expect(answer.ignored).toEqual(['gender']);
    const proposal = answer.proposal;
    expect(proposal.min).toBe(3);
    expect(proposal.people).toHaveLength(10);
    expect(proposal.teams.map((team: string[]) => team.length).sort()).toEqual([3, 3, 4]);
    // The column it did not read is kept nowhere.
    const { ownerDb } = await getHarness();
    const stored = await ownerDb.select().from(courseRoster);
    expect(JSON.stringify(stored)).not.toMatch(/"[FM]"/);
    expect((await request(`/courses/${courseId}/roster`, { actor: ines })).json().proposal).toEqual(
      proposal,
    );
    expect((await request(`/courses/${courseId}/roster`, { actor: stranger })).statusCode).toBe(
      404,
    );
    expect((await propose(stranger, courseId, roster(4))).statusCode).toBe(404);
  });
});

/** Propose from a roster and make the teams as proposed. */
async function formed(ines: Actor, courseId: string, people = 6) {
  const proposal = (await propose(ines, courseId, roster(people), 3, 3)).json().proposal;
  const made = await request(`/courses/${courseId}/roster/teams`, {
    method: 'POST',
    actor: ines,
    payload: {
      timeZone: 'Europe/London',
      teams: proposal.teams.map((people: string[], at: number) => ({
        name: `Studio Team ${at + 1}`,
        people,
      })),
    },
  });
  return { proposal, made };
}

describe('making the teams', () => {
  test('a course mode workspace a team, linked, with nobody in it; each person invited by mail', async () => {
    const ines = await createActor('Ines');
    const courseId = await course(ines);
    const { made } = await formed(ines, courseId);
    expect(made.statusCode).toBe(201);
    const teams = made.json().teams as { workspaceId: string; name: string; courseMode: boolean }[];
    expect(teams.map((team) => team.name)).toEqual(['Studio Team 1', 'Studio Team 2']);
    expect(teams.every((team) => team.courseMode)).toBe(true);

    const { ownerDb } = await getHarness();
    const ids = teams.map((team) => team.workspaceId);
    expect(
      await ownerDb
        .select()
        .from(workspaceMembers)
        .where(inArray(workspaceMembers.workspaceId, ids)),
    ).toEqual([]);
    const invited = await ownerDb
      .select({
        email: workspaceInvitations.email,
        role: workspaceInvitations.role,
        by: workspaceInvitations.invitedBy,
      })
      .from(workspaceInvitations)
      .where(inArray(workspaceInvitations.workspaceId, ids));
    expect(invited.map((row) => row.email).sort()).toEqual(
      Array.from({ length: 6 }, (_, i) => student(i)).sort(),
    );
    expect(invited.every((row) => row.role === 'MEMBER' && row.by === ines.id)).toBe(true);
    const mailer = await getMailer();
    for (let i = 0; i < 6; i++) {
      expect(mailer.lastTo(student(i))?.text).toContain('Studio Team');
    }
    // The roster goes once the teams are made; only the invitations remain.
    expect(await ownerDb.select().from(courseRoster)).toEqual([]);
    const [sizes] = await ownerDb
      .select({ min: courses.formMin })
      .from(courses)
      .where(eq(courses.id, courseId));
    expect(sizes?.min).toBeNull();
    expect(
      (await request(`/courses/${courseId}/roster`, { actor: ines })).json().proposal,
    ).toBeNull();
    const linked = await ownerDb
      .select()
      .from(courseTeams)
      .where(eq(courseTeams.courseId, courseId));
    expect(linked.every((row) => row.state === 'linked')).toBe(true);
    const on = await ownerDb
      .select({ on: workspaces.courseMode })
      .from(workspaces)
      .where(inArray(workspaces.id, ids));
    expect(on.every((row) => row.on)).toBe(true);
  });

  test('refused unless every person is in exactly one team', async () => {
    const ines = await createActor('Ines');
    const courseId = await course(ines);
    const proposal = (await propose(ines, courseId, roster(6), 3, 3)).json().proposal;
    const [first, second] = proposal.teams as string[][];
    const attempt = (teams: { name: string; people: string[] }[]) =>
      request(`/courses/${courseId}/roster/teams`, {
        method: 'POST',
        actor: ines,
        payload: { teams },
      });
    const missing = await attempt([{ name: 'One', people: first! }]);
    expect(missing.json().error).toBe('teams_mismatch');
    const twice = await attempt([
      { name: 'One', people: first! },
      { name: 'Two', people: [...second!, first![0]!] },
    ]);
    expect(twice.json().error).toBe('teams_mismatch');
    // Moved by hand, sizes may change: the instructor's arrangement is made as given.
    const moved = await attempt([
      { name: 'One', people: first!.slice(1) },
      { name: 'Two', people: [...second!, first![0]!] },
    ]);
    expect(moved.statusCode).toBe(201);
  });

  test('the first student in owns the team, the next is a member; the instructor has no seat', async () => {
    const ines = await createActor('Ines');
    const courseId = await course(ines);
    const { proposal } = await formed(ines, courseId);
    const firstTeam = (proposal.teams as string[][])[0]!;
    const emails = (proposal.people as { id: string; email: string }[])
      .filter((person) => firstTeam.includes(person.id))
      .map((person) => person.email);
    const joined: { role: string; workspaceId: string }[] = [];
    for (const email of emails.slice(0, 2)) {
      const person = await createActor(email, { email });
      const mine = await request('/invitations', { actor: person });
      const [invitation] = mine.json().invitations;
      const accepted = await request(`/invitations/${invitation.id}/accept`, {
        method: 'POST',
        actor: person,
      });
      expect(accepted.statusCode).toBe(200);
      joined.push({ role: accepted.json().role, workspaceId: accepted.json().workspace.id });
    }
    expect(joined.map((one) => one.role)).toEqual(['OWNER', 'MEMBER']);
    const { ownerDb } = await getHarness();
    const seats = await ownerDb
      .select({ userId: workspaceMembers.userId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, joined[0]!.workspaceId));
    expect(seats.map((seat) => seat.userId)).not.toContain(ines.id);
    expect(seats).toHaveLength(2);
  });

  test('an invitation lapses once its sender no longer teaches the course', async () => {
    const ines = await createActor('Ines');
    const cora = await createActor('Cora');
    const courseId = await course(ines);
    await request(`/courses/${courseId}/instructors`, {
      method: 'POST',
      actor: ines,
      payload: { email: cora.email },
    });
    await formed(ines, courseId);
    await request(`/courses/${courseId}/instructors/${ines.id}`, { method: 'DELETE', actor: ines });
    const person = await createActor('Late', { email: student(0) });
    const [invitation] = (await request('/invitations', { actor: person })).json().invitations;
    const accepted = await request(`/invitations/${invitation.id}/accept`, {
      method: 'POST',
      actor: person,
    });
    expect(accepted.statusCode).toBe(404);
    expect(accepted.json().error).toBe('invitation_lapsed');
  });

  test('discarding the roster deletes it without making anything', async () => {
    const ines = await createActor('Ines');
    const courseId = await course(ines);
    await propose(ines, courseId, roster(6), 3, 3);
    const gone = await request(`/courses/${courseId}/roster`, { method: 'DELETE', actor: ines });
    expect(gone.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(courseRoster)).toEqual([]);
    expect(await ownerDb.select().from(courseTeams)).toEqual([]);
  });
});
