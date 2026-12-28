import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  checkinResponses,
  checkinRounds,
  courseConsents,
  decisions,
  projectMembers,
  projects,
} from '@robis/database';
import { COURSE_CONSENT_VERSION } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  recordQueries,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * A team's health as its instructors see it, at a glance: four signals
 * about the team as a whole (check in round missed, charter not agreed,
 * board quiet, no decisions lately), each a state and a date, never a
 * name. One query per signal for the whole course, kept to the course's
 * own instructors, and the team sees exactly the same on its own side.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 24 * 60 * 60 * 1000;
const dayOf = (at: Date | string) => new Date(at).toISOString().slice(0, 10);
const NAMES = ['Ada', 'Ben', 'Cy', 'Fay', 'Gil', 'Di'];

type Team = Awaited<ReturnType<typeof team>>;
type Health = {
  checkin: { state: string; on: string | null };
  charter: { state: string; on: string | null };
  board: { state: string; on: string | null };
  decisions: { state: string; on: string | null };
};

async function courseOf(actor: Actor) {
  const made = await request('/courses', {
    method: 'POST',
    actor,
    payload: { name: 'Software Studio', term: 'Spring 2027' },
  });
  expect(made.statusCode).toBe(201);
  return made.json().course.id as string;
}

/** A course mode team: its owner, five who said yes and one who said no. */
async function team(name = 'Team Rocket', names = NAMES) {
  const owner = await createActor(`${name} Owner`);
  const members: Actor[] = [];
  for (const who of names) members.push(await createActor(`${who} of ${name}`));
  const workspace = await createWorkspace(owner, name);
  for (const person of members) await addMember(owner, workspace.id, person, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const on = await request(`${ws}/course`, {
    method: 'PUT',
    actor: owner,
    payload: { on: true, timeZone: 'UTC' },
  });
  expect(on.statusCode).toBe(200);
  for (const [at, person] of members.entries()) {
    const answered = await request(`${ws}/course/consent`, {
      method: 'PUT',
      actor: person,
      payload: { answer: at < 5 ? 'yes' : 'no', version: COURSE_CONSENT_VERSION },
    });
    expect(answered.statusCode).toBe(200);
  }
  return { owner, members, workspace, ws };
}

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

async function linkedTeam(name?: string, names?: string[]) {
  const ines = await createActor('Ines Instructor');
  const courseId = await courseOf(ines);
  const t = await team(name, names);
  await link(ines, courseId, t);
  return { ines, courseId, t };
}

async function healthOf(instructor: Actor, courseId: string) {
  const response = await request(`/courses/${courseId}/health`, { actor: instructor });
  expect(response.statusCode).toBe(200);
  return response.json().teams as { workspaceId: string; health: Health }[];
}

async function oneHealth(instructor: Actor, courseId: string, workspaceId: string) {
  const found = (await healthOf(instructor, courseId)).find(
    (row) => row.workspaceId === workspaceId,
  );
  if (!found) throw new Error('team not in the health list');
  return found.health;
}

/** A check in round that is over, answered by the people given. */
async function closedRound(t: Team, answeredBy: Actor[], closesAt = new Date(Date.now() - DAY_MS)) {
  const { ownerDb } = await getHarness();
  const opensAt = new Date(closesAt.getTime() - 2 * DAY_MS);
  const [round] = await ownerDb
    .insert(checkinRounds)
    .values({
      workspaceId: t.workspace.id,
      opensOn: opensAt.toISOString().slice(0, 10),
      opensAt,
      closesAt,
      closedAt: closesAt,
    })
    .returning({ id: checkinRounds.id });
  if (!round) throw new Error('no round');
  for (const person of answeredBy) {
    await ownerDb
      .insert(checkinResponses)
      .values({ roundId: round.id, workspaceId: t.workspace.id, userId: person.id, did: 'Work' });
  }
  return round.id;
}

describe('the course’s health list', () => {
  test('a newly linked team reads as nothing yet, and the payload names nobody', async () => {
    const { ines, courseId, t } = await linkedTeam();
    const response = await request(`/courses/${courseId}/health`, { actor: ines });
    expect(response.statusCode).toBe(200);
    expect(response.json() as unknown).toEqual({
      teams: [
        {
          workspaceId: t.workspace.id,
          health: {
            checkin: { state: 'no_round', on: null },
            charter: { state: 'none', on: null },
            board: { state: 'quiet', on: null },
            decisions: { state: 'quiet', on: null },
          },
        },
      ],
    });
  });

  test('check in: missed when fewer than half who said yes answered the last round over', async () => {
    const { ines, courseId, t } = await linkedTeam();
    const [ada, ben, cy, , , di] = t.members as [Actor, Actor, Actor, Actor, Actor, Actor];
    const closesAt = new Date(Date.now() - DAY_MS);
    // Two of the five who said yes, and Di, who said no and so is not counted.
    const roundId = await closedRound(t, [ada, ben, di], closesAt);
    const { ownerDb } = await getHarness();
    // A round still open is not the last round over.
    await ownerDb.insert(checkinRounds).values({
      workspaceId: t.workspace.id,
      opensOn: new Date().toISOString().slice(0, 10),
      opensAt: new Date(),
      closesAt: new Date(Date.now() + DAY_MS),
    });

    const missed = await oneHealth(ines, courseId, t.workspace.id);
    // The day alone, never the time.
    expect(missed.checkin).toEqual({ state: 'missed', on: dayOf(closesAt) });

    await ownerDb
      .insert(checkinResponses)
      .values({ roundId, workspaceId: t.workspace.id, userId: cy.id, did: 'Work' });
    expect((await oneHealth(ines, courseId, t.workspace.id)).checkin).toEqual({
      state: 'answered',
      on: dayOf(closesAt),
    });
  });

  test('below the observer’s floor of people who said yes, every signal is too few to show', async () => {
    const { ines, courseId, t } = await linkedTeam();
    await closedRound(t, []);
    const { ownerDb } = await getHarness();
    // One of the five takes back their yes: four is under the floor.
    await ownerDb
      .update(courseConsents)
      .set({ answer: 'no' })
      .where(
        and(
          eq(courseConsents.workspaceId, t.workspace.id),
          eq(courseConsents.userId, t.members[0]!.id),
        ),
      );
    const tooFew = { state: 'too_few', on: null };
    expect(await oneHealth(ines, courseId, t.workspace.id)).toEqual({
      checkin: tooFew,
      charter: tooFew,
      board: tooFew,
      decisions: tooFew,
    });
  });

  test('charter: not agreed until everyone who said yes agrees to its words', async () => {
    const { ines, courseId, t } = await linkedTeam();
    const template = await request(`${t.ws}/document-templates`, {
      method: 'POST',
      actor: t.owner,
      payload: { name: 'Team charter', content: '# Team charter\n\nWe meet on Mondays.\n' },
    });
    expect(template.statusCode).toBe(201);
    const started = await request(
      `${t.ws}/document-templates/${template.json().template.id}/documents`,
      { method: 'POST', actor: t.owner, payload: {} },
    );
    const charter = `${t.ws}/documents/${started.json().document.id}/charter`;
    const chosen = await request(charter, { method: 'PUT', actor: t.owner });
    expect(chosen.statusCode).toBe(200);
    const { version, askedAt } = chosen.json().charter as { version: string; askedAt: string };

    const asked = await oneHealth(ines, courseId, t.workspace.id);
    expect(asked.charter).toEqual({ state: 'not_agreed', on: dayOf(askedAt) });

    // The five who said yes; the owner and Di, who did not, are not counted.
    for (const person of t.members.slice(0, 5)) {
      const agreed = await request(`${charter}/agree`, {
        method: 'POST',
        actor: person,
        payload: { version },
      });
      expect(agreed.statusCode).toBe(200);
    }
    const all = await oneHealth(ines, courseId, t.workspace.id);
    expect(all.charter.state).toBe('agreed');
    expect(all.charter.on).not.toBeNull();
  });

  test('board: quiet until someone who said yes moves a card on a board the whole team reads', async () => {
    const { ines, courseId, t } = await linkedTeam();
    const [ada] = t.members as [Actor];
    const { ownerDb } = await getHarness();
    const hidden = await createProject(t.owner, t.workspace.id, 'Hidden');
    await ownerDb.update(projects).set({ private: true }).where(eq(projects.id, hidden.id));
    await ownerDb
      .insert(projectMembers)
      .values({ projectId: hidden.id, userId: ada.id, workspaceId: t.workspace.id });
    const move = async (projectId: string, actor: Actor) => {
      const made = await request(`${t.ws}/projects/${projectId}/issues`, {
        method: 'POST',
        actor,
        payload: { title: 'Sketch the screens' },
      });
      expect(made.statusCode).toBe(201);
      const moved = await request(`${t.ws}/issues/${made.json().issue.id}`, {
        method: 'PATCH',
        actor,
        payload: { status: 'IN_PROGRESS' },
      });
      expect(moved.statusCode).toBe(200);
    };
    await move(hidden.id, ada);
    const open = await createProject(t.owner, t.workspace.id, 'Open');
    // The owner never said yes: their moves are not read.
    await move(open.id, t.owner);
    expect((await oneHealth(ines, courseId, t.workspace.id)).board).toEqual({
      state: 'quiet',
      on: null,
    });

    await move(open.id, ada);
    expect((await oneHealth(ines, courseId, t.workspace.id)).board).toEqual({
      state: 'moving',
      on: dayOf(new Date()),
    });
  });

  test('decisions: recent after one is proposed, quiet once it is over fourteen days old', async () => {
    const { ines, courseId, t } = await linkedTeam();
    const propose = (actor: Actor) =>
      request(`${t.ws}/decisions`, {
        method: 'POST',
        actor,
        payload: {
          title: 'Ship on Fridays',
          statement: 'We ship on Fridays',
          confidence: 'medium',
          ownerId: actor.id,
        },
      });
    // Proposed by the owner, who never said yes: not read.
    expect((await propose(t.owner)).statusCode).toBe(201);
    expect((await oneHealth(ines, courseId, t.workspace.id)).decisions.state).toBe('quiet');
    expect((await propose(t.members[0]!)).statusCode).toBe(201);
    expect((await oneHealth(ines, courseId, t.workspace.id)).decisions.state).toBe('recent');

    const { ownerDb } = await getHarness();
    const longAgo = new Date(Date.now() - 15 * DAY_MS);
    await ownerDb
      .update(decisions)
      .set({ createdAt: longAgo })
      .where(eq(decisions.workspaceId, t.workspace.id));
    expect((await oneHealth(ines, courseId, t.workspace.id)).decisions).toEqual({
      state: 'quiet',
      on: dayOf(longAgo),
    });
  });
});

describe('who sees it', () => {
  test('the team sees the same signals on its own side; with course mode off, nobody does', async () => {
    const { ines, courseId, t } = await linkedTeam();
    await closedRound(t, []);
    const instructors = await oneHealth(ines, courseId, t.workspace.id);
    const own = await request(`${t.ws}/course/link`, { actor: t.members[0]! });
    expect(own.statusCode).toBe(200);
    expect(own.json().course.health).toEqual(instructors);

    const off = await request(`${t.ws}/course`, {
      method: 'PUT',
      actor: t.owner,
      payload: { on: false },
    });
    expect(off.statusCode).toBe(200);
    expect(await healthOf(ines, courseId)).toEqual([]);
    const after = await request(`${t.ws}/course/link`, { actor: t.members[0]! });
    expect(after.json().course?.health ?? null).toBeNull();
  });

  test('kept to the course’s instructors, its own teams, and nobody’s name', async () => {
    const { ines, courseId, t } = await linkedTeam();
    const otto = await createActor('Otto Other');
    const ottoCourse = await courseOf(otto);
    const elsewhere = await team('Team Elsewhere', ['Hal']);
    await link(otto, ottoCourse, elsewhere);

    expect((await request(`/courses/${courseId}/health`, { actor: otto })).statusCode).toBe(404);
    expect((await request(`/courses/${courseId}/health`, { actor: t.owner })).statusCode).toBe(404);
    const mine = await request(`/courses/${courseId}/health`, { actor: ines });
    expect(mine.json().teams.map((row: { workspaceId: string }) => row.workspaceId)).toEqual([
      t.workspace.id,
    ]);
    const body = mine.body;
    for (const person of [t.owner, ...t.members]) {
      expect(body).not.toContain(person.id);
      expect(body).not.toContain(person.email);
    }
    for (const name of NAMES) expect(body).not.toContain(name);
    expect(body).not.toContain('Team Rocket');
  });

  test('one query per signal, however many teams', async () => {
    const { ines, courseId } = await linkedTeam('Team One', ['Ada']);
    const count = async () => {
      const stop = recordQueries();
      await healthOf(ines, courseId);
      return stop().length;
    };
    const withOne = await count();
    await link(ines, courseId, await team('Team Two', ['Ben']));
    await link(ines, courseId, await team('Team Three', ['Cy']));
    expect(await healthOf(ines, courseId)).toHaveLength(3);
    expect(await count()).toBe(withOne);
  });
});
