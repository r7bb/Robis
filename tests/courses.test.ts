import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, courseInstructors, courses, courseTeams, users } from '@robis/database';
import { COURSE_CONSENT_VERSION, COURSES_PER_PERSON_MAX } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * A course above team workspaces. An instructor makes a course and adds
 * co-instructors; a course mode team joins only when its owner says yes;
 * instructors then read the team exactly as its observer does, each look
 * in the team's activity, and nothing more. Everything is kept to the
 * course's own instructors.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const makeCourse = (actor: Actor, name = 'Software Studio') =>
  request('/courses', {
    method: 'POST',
    actor,
    payload: { name, term: 'Spring 2027', code: 'CS 410' },
  });

async function courseOf(actor: Actor, name?: string) {
  const made = await makeCourse(actor, name);
  expect(made.statusCode).toBe(201);
  return made.json().course.id as string;
}

/** A course mode team with five who said yes, one who did not, and its owner. */
async function team(name = 'Team Rocket') {
  const owner = await createActor('Olive Owner');
  const members = [];
  for (const who of ['Ada', 'Ben', 'Cy', 'Fay', 'Gil', 'Di']) members.push(await createActor(who));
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
    const answer = at < 5 ? 'yes' : 'no';
    const answered = await request(`${ws}/course/consent`, {
      method: 'PUT',
      actor: person,
      payload: { answer, version: COURSE_CONSENT_VERSION },
    });
    expect(answered.statusCode).toBe(200);
  }
  return { owner, members, workspace, ws };
}

/** Ask someone to teach the course, and have them say yes on their courses page. */
async function coInstructor(owner: Actor, courseId: string, person: Actor) {
  const asked = await request(`/courses/${courseId}/instructors`, {
    method: 'POST',
    actor: owner,
    payload: { email: person.email },
  });
  expect(asked.statusCode).toBe(202);
  const mine = await request('/courses', { actor: person });
  const invitation = (mine.json().invitations as { id: string }[])[0];
  if (!invitation) throw new Error('no invitation to teach');
  const yes = await request(`/courses/invitations/${invitation.id}`, {
    method: 'POST',
    actor: person,
  });
  expect(yes.statusCode).toBe(200);
}

/** Ask a team to join and have its owner say yes. */
async function link(instructor: Actor, courseId: string, t: Awaited<ReturnType<typeof team>>) {
  const asked = await request(`/courses/${courseId}/teams`, {
    method: 'POST',
    actor: instructor,
    payload: { workspace: `https://robis.me/workspaces/${t.workspace.id}/issues` },
  });
  expect(asked.statusCode).toBe(202);
  const yes = await request(`${t.ws}/course/link/${courseId}`, {
    method: 'PUT',
    actor: t.owner,
    payload: { accept: true },
  });
  expect(yes.statusCode).toBe(200);
}

describe('making a course', () => {
  test('a confirmed person makes one and owns it; it is listed for them alone', async () => {
    const ines = await createActor('Ines Instructor');
    const other = await createActor('Otto Other');
    const courseId = await courseOf(ines);

    const mine = await request('/courses', { actor: ines });
    expect(mine.json()).toMatchObject({
      mayCreate: true,
      courses: [{ id: courseId, name: 'Software Studio', code: 'CS 410', role: 'owner', teams: 0 }],
    });
    expect((await request('/courses', { actor: other })).json().courses).toEqual([]);
    expect((await request(`/courses/${courseId}`, { actor: other })).statusCode).toBe(404);
    const detail = await request(`/courses/${courseId}`, { actor: ines });
    expect(detail.json().instructors).toEqual([
      { userId: ines.id, name: 'Ines Instructor', role: 'owner' },
    ]);
  });

  test('an unconfirmed account, a sandbox and an agent cannot make one', async () => {
    const unconfirmed = await createActor('Una', { unconfirmed: true });
    const refused = await makeCourse(unconfirmed);
    expect(refused.statusCode).toBe(403);
    expect((await request('/courses', { actor: unconfirmed })).json().mayCreate).toBe(false);

    const visitor = await createActor('Visitor');
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(users)
      .set({ sandboxUntil: new Date(Date.now() + 3_600_000) })
      .where(eq(users.id, visitor.id));
    const sandbox = await makeCourse(visitor);
    expect(sandbox.statusCode).toBe(403);
    expect(sandbox.json().error).toBe('sandbox_refused');

    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const agent = await request(`/workspaces/${workspace.id}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Helper', role: 'MEMBER' },
    });
    const secret = agent.json().token.secret as string;
    const byAgent = await request('/courses', {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}` },
      payload: { name: 'Agent course', term: 'Now' },
    });
    expect([401, 403]).toContain(byAgent.statusCode);
    expect(await ownerDb.select().from(courses)).toHaveLength(0);
  });

  test('a course needs a name and a term', async () => {
    const ines = await createActor('Ines');
    const empty = await request('/courses', {
      method: 'POST',
      actor: ines,
      payload: { name: '  ', term: 'Spring' },
    });
    expect(empty.statusCode).toBe(400);
  });
});

describe('co-instructors', () => {
  test('an invitation to teach is taken once, and not by someone teaching their most courses', async () => {
    const ines = await createActor('Ines');
    const cora = await createActor('Cora Co');
    const courseId = await courseOf(ines);
    const ask = () =>
      request(`/courses/${courseId}/instructors`, {
        method: 'POST',
        actor: ines,
        payload: { email: cora.email },
      });
    await ask();
    const [asked] = (await request('/courses', { actor: cora })).json().invitations;
    const { ownerDb } = await getHarness();
    // Cora already teaches as many courses as anyone may.
    const theirs = await ownerDb
      .insert(courses)
      .values(
        Array.from({ length: COURSES_PER_PERSON_MAX }, (_, i) => ({
          name: `Other ${i}`,
          term: 'Spring 2027',
          createdBy: cora.id,
        })),
      )
      .returning({ id: courses.id });
    await ownerDb
      .insert(courseInstructors)
      .values(theirs.map((row) => ({ courseId: row.id, userId: cora.id, role: 'owner' as const })));
    const full = await request(`/courses/invitations/${asked.id}`, { method: 'POST', actor: cora });
    expect(full.statusCode).toBe(409);
    expect(full.json().error).toBe('too_many_courses');
    await ownerDb.delete(courseInstructors).where(eq(courseInstructors.userId, cora.id));
    const yes = await request(`/courses/invitations/${asked.id}`, { method: 'POST', actor: cora });
    expect(yes.statusCode).toBe(200);
    const again = await request(`/courses/invitations/${asked.id}`, {
      method: 'POST',
      actor: cora,
    });
    expect(again.statusCode).toBe(404);
  });

  test('asking is answered the same for any address; only their own yes makes them an instructor', async () => {
    const ines = await createActor('Ines');
    const cora = await createActor('Cora Co');
    const zed = await createActor('Zed');
    const courseId = await courseOf(ines);

    const nobody = await request(`/courses/${courseId}/instructors`, {
      method: 'POST',
      actor: ines,
      payload: { email: 'nobody@robis.test' },
    });
    const asked = await request(`/courses/${courseId}/instructors`, {
      method: 'POST',
      actor: ines,
      payload: { email: cora.email.toUpperCase() },
    });
    expect(nobody.statusCode).toBe(202);
    expect(asked.statusCode).toBe(202);
    expect(asked.json()).toEqual(nobody.json());
    // Asked is not added: Cora reads nothing of the course yet.
    expect((await request(`/courses/${courseId}`, { actor: cora })).statusCode).toBe(404);
    const detail = (await request(`/courses/${courseId}`, { actor: ines })).json();
    expect(detail.instructors.map((p: { name: string }) => p.name)).toEqual(['Ines']);
    expect(detail.invited.map((p: { email: string }) => p.email).sort()).toEqual(
      [cora.email.toLowerCase(), 'nobody@robis.test'].sort(),
    );

    // Only Cora sees her invitation, and nobody else can answer it.
    const hers = (await request('/courses', { actor: cora })).json().invitations;
    expect(hers).toHaveLength(1);
    expect(hers[0].course.name).toBe('Software Studio');
    expect((await request('/courses', { actor: zed })).json().invitations).toEqual([]);
    const stolen = await request(`/courses/invitations/${hers[0].id}`, {
      method: 'POST',
      actor: zed,
    });
    expect(stolen.statusCode).toBe(404);

    const yes = await request(`/courses/invitations/${hers[0].id}`, {
      method: 'POST',
      actor: cora,
    });
    expect(yes.statusCode).toBe(200);
    expect(yes.json() as unknown).toEqual({ courseId });
    expect((await request(`/courses/${courseId}`, { actor: cora })).json().course.role).toBe(
      'instructor',
    );
    const byCo = await request(`/courses/${courseId}/instructors`, {
      method: 'POST',
      actor: cora,
      payload: { email: zed.email },
    });
    expect(byCo.statusCode).toBe(403);
    // Nor remove the owner; leaving is theirs to do.
    const ousted = await request(`/courses/${courseId}/instructors/${ines.id}`, {
      method: 'DELETE',
      actor: cora,
    });
    expect(ousted.statusCode).toBe(403);
    const left = await request(`/courses/${courseId}/instructors/${cora.id}`, {
      method: 'DELETE',
      actor: cora,
    });
    expect(left.statusCode).toBe(204);
    expect((await request(`/courses/${courseId}`, { actor: cora })).statusCode).toBe(404);
  });

  test('a no forgets the invitation, and the owner can withdraw one', async () => {
    const ines = await createActor('Ines');
    const cora = await createActor('Cora');
    const courseId = await courseOf(ines);
    for (const email of [cora.email, 'later@robis.test']) {
      await request(`/courses/${courseId}/instructors`, {
        method: 'POST',
        actor: ines,
        payload: { email },
      });
    }
    const [hers] = (await request('/courses', { actor: cora })).json().invitations;
    const no = await request(`/courses/invitations/${hers.id}`, { method: 'DELETE', actor: cora });
    expect(no.statusCode).toBe(204);
    const later = (await request(`/courses/${courseId}`, { actor: ines })).json().invited;
    expect(later.map((p: { email: string }) => p.email)).toEqual(['later@robis.test']);
    const withdrawn = await request(`/courses/${courseId}/instructor-invitations/${later[0].id}`, {
      method: 'DELETE',
      actor: ines,
    });
    expect(withdrawn.statusCode).toBe(204);
    expect((await request(`/courses/${courseId}`, { actor: ines })).json().invited).toEqual([]);
    expect((await request(`/courses/${courseId}`, { actor: cora })).statusCode).toBe(404);
  });

  test('an owner who leaves hands the course on; the last to leave deletes it', async () => {
    const ines = await createActor('Ines');
    const cora = await createActor('Cora');
    const courseId = await courseOf(ines);
    await coInstructor(ines, courseId, cora);
    await request(`/courses/${courseId}/instructors/${ines.id}`, { method: 'DELETE', actor: ines });
    expect((await request(`/courses/${courseId}`, { actor: cora })).json().course.role).toBe(
      'owner',
    );
    await request(`/courses/${courseId}/instructors/${cora.id}`, { method: 'DELETE', actor: cora });
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(courses).where(eq(courses.id, courseId))).toHaveLength(0);
  });
});

describe('linking a team', () => {
  test('needs the team owner’s yes; asking alone links nothing', async () => {
    const ines = await createActor('Ines');
    const courseId = await courseOf(ines);
    const t = await team();
    const asked = await request(`/courses/${courseId}/teams`, {
      method: 'POST',
      actor: ines,
      payload: { workspace: t.workspace.id },
    });
    expect(asked.statusCode).toBe(202);

    const detail = (await request(`/courses/${courseId}`, { actor: ines })).json();
    expect(detail.teams).toEqual([]);
    // The address asked, never the team's name before it says yes.
    expect(detail.asked).toEqual([
      { workspaceId: t.workspace.id, requestedAt: expect.any(String) },
    ]);
    expect(JSON.stringify(detail)).not.toContain('Team Rocket');
    expect(
      (await request(`/courses/${courseId}/teams/${t.workspace.id}/observer`, { actor: ines }))
        .statusCode,
    ).toBe(404);

    // The owner sees who asks; a member sees no request and cannot answer.
    const ownerView = (await request(`${t.ws}/course/link`, { actor: t.owner })).json();
    expect(ownerView).toMatchObject({
      course: null,
      mayAnswer: true,
      requests: [{ id: courseId, name: 'Software Studio', instructors: [{ name: 'Ines' }] }],
    });
    const member = t.members[0]!;
    expect((await request(`${t.ws}/course/link`, { actor: member })).json().requests).toEqual([]);
    const byMember = await request(`${t.ws}/course/link/${courseId}`, {
      method: 'PUT',
      actor: member,
      payload: { accept: true },
    });
    expect(byMember.statusCode).toBe(403);

    const yes = await request(`${t.ws}/course/link/${courseId}`, {
      method: 'PUT',
      actor: t.owner,
      payload: { accept: true },
    });
    expect(yes.json().course).toMatchObject({ id: courseId, instructors: [{ name: 'Ines' }] });
    // Now the whole team sees who teaches it.
    expect((await request(`${t.ws}/course/link`, { actor: member })).json().course.name).toBe(
      'Software Studio',
    );
    const after = (await request(`/courses/${courseId}`, { actor: ines })).json();
    expect(after.teams).toMatchObject([{ workspaceId: t.workspace.id, name: 'Team Rocket' }]);
    expect(after.asked).toEqual([]);
    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ type: auditEvents.eventType, actor: auditEvents.actorId })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, t.workspace.id),
          eq(auditEvents.eventType, 'course.linked'),
        ),
      );
    expect(trail).toEqual([{ type: 'course.linked', actor: t.owner.id }]);
  });

  test('a no forgets the request; a team not in course mode, or unknown, is answered the same', async () => {
    const ines = await createActor('Ines');
    const courseId = await courseOf(ines);
    const t = await team();
    const plainOwner = await createActor('Plain');
    const plain = await createWorkspace(plainOwner, 'Not a course');
    for (const workspace of [plain.id, crypto.randomUUID()]) {
      const asked = await request(`/courses/${courseId}/teams`, {
        method: 'POST',
        actor: ines,
        payload: { workspace },
      });
      expect(asked.statusCode).toBe(202);
    }
    expect((await request(`/courses/${courseId}`, { actor: ines })).json().asked).toEqual([]);
    await request(`/courses/${courseId}/teams`, {
      method: 'POST',
      actor: ines,
      payload: { workspace: t.workspace.id },
    });
    const no = await request(`${t.ws}/course/link/${courseId}`, {
      method: 'PUT',
      actor: t.owner,
      payload: { accept: false },
    });
    expect(no.json().requests).toEqual([]);
    expect((await request(`/courses/${courseId}`, { actor: ines })).json().asked).toEqual([]);
  });

  test('five requests wait on a team at most; the asking is answered the same', async () => {
    const t = await team();
    for (let i = 0; i < 6; i++) {
      const teacher = await createActor(`Teacher ${i}`);
      const courseId = await courseOf(teacher, `Course ${i}`);
      const asked = await request(`/courses/${courseId}/teams`, {
        method: 'POST',
        actor: teacher,
        payload: { workspace: t.workspace.id },
      });
      expect(asked.statusCode).toBe(202);
    }
    const waiting = (await request(`${t.ws}/course/link`, { actor: t.owner })).json().requests;
    expect(waiting).toHaveLength(5);
  });

  test('twenty asks a day per person', async () => {
    const ines = await createActor('Ines');
    const courseId = await courseOf(ines);
    const ask = () =>
      request(`/courses/${courseId}/teams`, {
        method: 'POST',
        actor: ines,
        payload: { workspace: crypto.randomUUID() },
      });
    for (let i = 0; i < 20; i++) expect((await ask()).statusCode).toBe(202);
    expect((await ask()).statusCode).toBe(429);
  });

  test('a team is on one course at a time, and its owner can leave', async () => {
    const ines = await createActor('Ines');
    const ivan = await createActor('Ivan');
    const first = await courseOf(ines, 'First');
    const second = await courseOf(ivan, 'Second');
    const t = await team();
    await link(ines, first, t);
    await request(`/courses/${second}/teams`, {
      method: 'POST',
      actor: ivan,
      payload: { workspace: t.workspace.id },
    });
    expect((await request(`${t.ws}/course/link`, { actor: t.owner })).json().requests).toEqual([]);

    const left = await request(`${t.ws}/course/link`, { method: 'DELETE', actor: t.owner });
    expect(left.json().course).toBeNull();
    expect(
      (await request(`/courses/${first}/teams/${t.workspace.id}/observer`, { actor: ines }))
        .statusCode,
    ).toBe(404);
  });
});

describe('what instructors read', () => {
  test('exactly what the team’s observer reads, each look in the team’s activity', async () => {
    const ines = await createActor('Ines');
    const courseId = await courseOf(ines);
    const t = await team();
    await link(ines, courseId, t);
    const guest = await createActor('Gus Guest');
    await addMember(t.owner, t.workspace.id, guest, 'GUEST');
    const made = await request(`${t.ws}/course/observers/${guest.id}`, {
      method: 'PUT',
      actor: t.owner,
      payload: { observer: true },
    });
    expect(made.statusCode).toBe(200);

    const base = `/courses/${courseId}/teams/${t.workspace.id}/observer`;
    const ada = t.members[0]!;
    for (const path of ['', '/checkins', '/decisions', `/people/${ada.id}`]) {
      const asInstructor = await request(`${base}${path}`, { actor: ines });
      const asObserver = await request(`${t.ws}/observer${path}`, { actor: guest });
      expect(asInstructor.statusCode).toBe(200);
      expect(asInstructor.json()).toEqual(asObserver.json());
    }
    const overview = (await request(base, { actor: ines })).json();
    expect(overview.agreed).toHaveLength(5);
    expect(overview.notYet).toEqual([{ name: 'Di' }, { name: 'Olive Owner' }]);
    const di = t.members[5]!;
    expect((await request(`${base}/people/${di.id}`, { actor: ines })).statusCode).toBe(404);

    const { ownerDb } = await getHarness();
    const looks = await ownerDb
      .select({ view: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, t.workspace.id),
          eq(auditEvents.actorId, ines.id),
          eq(auditEvents.eventType, 'observer.viewed'),
        ),
      );
    expect(looks.length).toBe(5);
  });

  test('nothing more: no seat in the team, and off the course once course mode is off', async () => {
    const ines = await createActor('Ines');
    const courseId = await courseOf(ines);
    const t = await team();
    await link(ines, courseId, t);
    for (const path of ['', '/members', '/course', '/projects', '/contribution']) {
      expect((await request(`${t.ws}${path}`, { actor: ines })).statusCode).toBe(404);
    }
    await request(`${t.ws}/course`, { method: 'PUT', actor: t.owner, payload: { on: false } });
    const off = await request(`/courses/${courseId}/teams/${t.workspace.id}/observer`, {
      actor: ines,
    });
    // Turning course mode off takes the team off the course: joining again needs its yes again.
    expect(off.statusCode).toBe(404);
    expect((await request(`/courses/${courseId}`, { actor: ines })).json().teams).toEqual([]);
    expect((await request(`${t.ws}/course/link`, { actor: t.owner })).json().course).toBeNull();
  });

  test('one course never reaches another’s teams', async () => {
    const ines = await createActor('Ines');
    const ivan = await createActor('Ivan');
    const mine = await courseOf(ines, 'Mine');
    const theirs = await courseOf(ivan, 'Theirs');
    const t = await team();
    await link(ines, mine, t);
    for (const path of ['', '/checkins', '/decisions']) {
      const viaOwn = await request(`/courses/${theirs}/teams/${t.workspace.id}/observer${path}`, {
        actor: ivan,
      });
      expect(viaOwn.statusCode).toBe(404);
      const viaOther = await request(`/courses/${mine}/teams/${t.workspace.id}/observer${path}`, {
        actor: ivan,
      });
      expect(viaOther.statusCode).toBe(404);
    }
    expect(
      (await request(`/courses/${mine}/teams/${t.workspace.id}`, { method: 'DELETE', actor: ivan }))
        .statusCode,
    ).toBe(404);
  });

  test('a personal token never reads as an instructor', async () => {
    const ines = await createActor('Ines');
    const courseId = await courseOf(ines);
    const t = await team();
    await link(ines, courseId, t);
    const token = await request('/me/tokens', {
      method: 'POST',
      actor: ines,
      payload: { name: 'Reader', write: false, lifetimeDays: 30, password: ACTOR_PASSWORD },
    });
    const headers = { authorization: `Bearer ${token.json().secret}` };
    const refused = await request(`/courses/${courseId}/teams/${t.workspace.id}/observer`, {
      headers,
    });
    expect(refused.statusCode).toBe(403);
  });
});

describe('leaving Robis', () => {
  test('an instructor who deletes their account stops teaching; a course with nobody goes', async () => {
    const ines = await createActor('Ines');
    const cora = await createActor('Cora');
    const shared = await courseOf(ines, 'Shared');
    const alone = await courseOf(ines, 'Alone');
    await coInstructor(ines, shared, cora);
    const t = await team();
    await link(ines, shared, t);
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: ines,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    expect(
      await ownerDb.select().from(courseInstructors).where(eq(courseInstructors.userId, ines.id)),
    ).toEqual([]);
    expect(await ownerDb.select().from(courses).where(eq(courses.id, alone))).toHaveLength(0);
    expect((await request(`/courses/${shared}`, { actor: cora })).json().course.role).toBe('owner');
    // The team stays linked, and stays the team's.
    expect(
      await ownerDb.select().from(courseTeams).where(eq(courseTeams.courseId, shared)),
    ).toHaveLength(1);
  });

  test('a team removed takes its link with it', async () => {
    const ines = await createActor('Ines');
    const courseId = await courseOf(ines);
    const t = await team();
    await link(ines, courseId, t);
    const removed = await request(t.ws, {
      method: 'DELETE',
      actor: t.owner,
      payload: { password: ACTOR_PASSWORD },
    });
    expect([200, 204]).toContain(removed.statusCode);
    expect((await request(`/courses/${courseId}`, { actor: ines })).json().teams).toEqual([]);
  });
});
