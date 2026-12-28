import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { courseRecipient, courseRecipientKeys } from '@robis/api/course-sends';
import { sweepCourses } from '@robis/api/course-sweep';
import {
  courseInviteSends,
  courseRoster,
  courses,
  courseTeams,
  jobs,
  users,
  workspaceInvitations,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { ROSTER_MAX } from '@robis/shared';
import { and, eq, inArray } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  closeHarness,
  createActor,
  createWorkspace,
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

const DAY_MS = 24 * 60 * 60 * 1000;

/** Make an account this many days old. */
async function age(actor: Actor, days: number) {
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(users)
    .set({ createdAt: new Date(Date.now() - days * DAY_MS) })
    .where(eq(users.id, actor.id));
}

/** An instructor whose account is old enough to make teams. */
async function teacher(name = 'Ines', days = 30) {
  const actor = await createActor(name);
  await age(actor, days);
  return actor;
}

const fingerprint = (email: string) => courseRecipientKeys(email).current;

/** Course invitations already on the record, as earlier runs would leave them. */
async function sent(rows: { senderId: string; recipient?: string; mailOn?: string | null }[]) {
  const { ownerDb } = await getHarness();
  await ownerDb.insert(courseInviteSends).values(
    rows.map((row, at) => ({
      senderId: row.senderId,
      recipient: row.recipient ?? fingerprint(`earlier${at}@uni.test`),
      mailOn: row.mailOn === undefined ? new Date().toISOString().slice(0, 10) : row.mailOn,
    })),
  );
}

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
  request(`/courses/${courseId}/roster`, {
    method: 'POST',
    actor,
    payload: { csv, min, max, allowed: true },
  });

describe('proposing teams', () => {
  test('bad lines are reported by number and nothing is kept', async () => {
    const ines = await teacher();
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

  test('read only with the instructor’s word that they may share it; never an instructor’s own address', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    const unticked = await request(`/courses/${courseId}/roster`, {
      method: 'POST',
      actor: ines,
      payload: { csv: roster(6), min: 3, max: 3 },
    });
    expect(unticked.statusCode).toBe(400);
    const csv = `name,email\nAda,ada@uni.test\nMe,${ines.email.toUpperCase()}\nBen,ben@uni.test`;
    const answer = (await propose(ines, courseId, csv, 2, 2)).json();
    expect(answer.proposal).toBeNull();
    expect(answer.problems).toEqual([{ line: 3, problem: 'instructor_email' }]);
  });

  test('a roster older than seven days is gone', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    await propose(ines, courseId, roster(6), 3, 3);
    const { ownerDb, db } = await getHarness();
    await ownerDb
      .update(courseRoster)
      .set({ createdAt: new Date(Date.now() - 8 * DAY_MS) })
      .where(eq(courseRoster.courseId, courseId));
    expect(
      (await request(`/courses/${courseId}/roster`, { actor: ines })).json().proposal,
    ).toBeNull();
    await sweepCourses(db);
    expect(await ownerDb.select().from(courseRoster)).toEqual([]);
  });

  test('a roster too big, or sizes that cannot be met, propose nothing', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    const big = await propose(ines, courseId, roster(ROSTER_MAX + 1));
    expect(big.json().problems).toEqual([{ line: ROSTER_MAX + 2, problem: 'too_many_people' }]);
    const tight = await propose(ines, courseId, roster(7), 4, 5);
    expect(tight.json()).toMatchObject({ proposal: null, unformed: 'sizes', problems: [] });
  });

  test('teams within the sizes, from skills and free times only; kept for the course alone', async () => {
    const ines = await teacher();
    const stranger = await teacher('Stranger');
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
      confirmInvitations: people,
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
    const ines = await teacher();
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
    const ines = await teacher();
    const courseId = await course(ines);
    const proposal = (await propose(ines, courseId, roster(6), 3, 3)).json().proposal;
    const [first, second] = proposal.teams as string[][];
    const attempt = (teams: { name: string; people: string[] }[]) =>
      request(`/courses/${courseId}/roster/teams`, {
        method: 'POST',
        actor: ines,
        payload: { teams, confirmInvitations: 6 },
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
    const ines = await teacher();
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

  test('an invitation stands on the course, not on whoever sent it', async () => {
    const ines = await teacher();
    const cora = await teacher('Cora');
    const courseId = await course(ines);
    await request(`/courses/${courseId}/instructors`, {
      method: 'POST',
      actor: ines,
      payload: { email: cora.email },
    });
    const [asked] = (await request('/courses', { actor: cora })).json().invitations;
    await request(`/courses/invitations/${asked.id}`, { method: 'POST', actor: cora });
    await formed(ines, courseId);
    // Ines leaves; the course, and its invitations, carry on.
    await request(`/courses/${courseId}/instructors/${ines.id}`, { method: 'DELETE', actor: ines });
    const first = await createActor('First', { email: student(0) });
    const [invitation] = (await request('/invitations', { actor: first })).json().invitations;
    const accepted = await request(`/invitations/${invitation.id}/accept`, {
      method: 'POST',
      actor: first,
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json().role).toBe('OWNER');
  });

  test('it lapses once the team leaves the course, or after thirty days', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    const { made, proposal } = await formed(ines, courseId);
    const [one, two] = made.json().teams as { workspaceId: string }[];
    const { ownerDb } = await getHarness();
    // Someone joins the first team, so taking it off the course keeps it.
    await joinFirst(proposal, 0);
    await request(`/courses/${courseId}/teams/${one!.workspaceId}`, {
      method: 'DELETE',
      actor: ines,
    });
    await ownerDb
      .update(workspaceInvitations)
      .set({ createdAt: new Date(Date.now() - 31 * DAY_MS) })
      .where(eq(workspaceInvitations.workspaceId, two!.workspaceId));
    const waiting = [...emailsOf(proposal, 0).slice(1), ...emailsOf(proposal, 1)];
    expect(waiting).toHaveLength(5);
    for (const [i, email] of waiting.entries()) {
      const person = await createActor(`Late ${i}`, { email });
      const [invitation] = (await request('/invitations', { actor: person })).json().invitations;
      const accepted = await request(`/invitations/${invitation.id}/accept`, {
        method: 'POST',
        actor: person,
      });
      expect(accepted.statusCode).toBe(404);
      expect(accepted.json().error).toBe('invitation_lapsed');
    }
  });

  test('someone who teaches the course never owns a team, and a student who joins sees whose it is', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    const { proposal } = await formed(ines, courseId);
    const team = (proposal.teams as string[][])[0]!;
    const [firstEmail, secondEmail] = (proposal.people as { id: string; email: string }[])
      .filter((person) => team.includes(person.id))
      .map((person) => person.email);
    // An instructor who later takes a student's address (changed after saying yes).
    const teaches = await teacher('Tess', 30);
    await request(`/courses/${courseId}/instructors`, {
      method: 'POST',
      actor: ines,
      payload: { email: teaches.email },
    });
    const [asked] = (await request('/courses', { actor: teaches })).json().invitations;
    await request(`/courses/invitations/${asked.id}`, { method: 'POST', actor: teaches });
    const { ownerDb } = await getHarness();
    await ownerDb.update(users).set({ email: firstEmail! }).where(eq(users.id, teaches.id));
    const join = async (actor: Actor) => {
      const [invitation] = (await request('/invitations', { actor })).json().invitations;
      const accepted = await request(`/invitations/${invitation.id}/accept`, {
        method: 'POST',
        actor,
      });
      expect(accepted.statusCode).toBe(200);
      return accepted.json() as { role: string; workspace: { id: string } };
    };
    expect((await join(teaches)).role).toBe('MEMBER');
    // Not owned by the instructor, and not by the next either: owners come only to an empty team.
    const next = await createActor('Next', { email: secondEmail });
    const joined = await join(next);
    expect(joined.role).toBe('MEMBER');
    const link = await request(`/workspaces/${joined.workspace.id}/course/link`, { actor: next });
    expect(link.json().course.owner).toBeNull();
  });

  test('the team’s course card names its owner for everyone in it', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    const { proposal } = await formed(ines, courseId);
    const team = (proposal.teams as string[][])[0]!;
    const emails = (proposal.people as { id: string; email: string }[])
      .filter((person) => team.includes(person.id))
      .map((person) => person.email);
    const people: Actor[] = [];
    let workspaceId = '';
    for (const [at, email] of emails.slice(0, 2).entries()) {
      const person = await createActor(at === 0 ? 'Olu Owner' : 'Mia Member', { email });
      const [invitation] = (await request('/invitations', { actor: person })).json().invitations;
      const accepted = await request(`/invitations/${invitation.id}/accept`, {
        method: 'POST',
        actor: person,
      });
      workspaceId = accepted.json().workspace.id;
      people.push(person);
    }
    const card = await request(`/workspaces/${workspaceId}/course/link`, { actor: people[1]! });
    expect(card.json().course.owner).toEqual({ name: 'Olu Owner' });
  });

  test('discarding the roster deletes it without making anything', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    await propose(ines, courseId, roster(6), 3, 3);
    const gone = await request(`/courses/${courseId}/roster`, { method: 'DELETE', actor: ines });
    expect(gone.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(courseRoster)).toEqual([]);
    expect(await ownerDb.select().from(courseTeams)).toEqual([]);
  });
});

describe('the limits on sending', () => {
  test('an account under three days old makes no teams, and is told from when', async () => {
    const ines = await teacher('Ines', 1);
    const courseId = await course(ines);
    const { made } = await formed(ines, courseId);
    expect(made.statusCode).toBe(403);
    expect(made.json().error).toBe('account_too_new');
    expect(made.json().message).toMatch(/\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/);
  });

  test('the number of invitations must be confirmed as shown', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    const proposal = (await propose(ines, courseId, roster(6), 3, 3)).json().proposal;
    const teams = (proposal.teams as string[][]).map((people, at) => ({
      name: `T${at}`,
      people,
    }));
    const wrong = await request(`/courses/${courseId}/roster/teams`, {
      method: 'POST',
      actor: ines,
      payload: { teams, confirmInvitations: 5 },
    });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error).toBe('confirm_mismatch');
    const none = await request(`/courses/${courseId}/roster/teams`, {
      method: 'POST',
      actor: ines,
      payload: { teams },
    });
    expect(none.statusCode).toBe(400);
  });

  test('a daily budget per account, smaller while it is new; the whole run is refused with what is left', async () => {
    const ines = await teacher('Ines', 5);
    const courseId = await course(ines);
    await sent(Array.from({ length: 96 }, () => ({ senderId: ines.id })));
    const { made } = await formed(ines, courseId);
    expect(made.statusCode).toBe(429);
    expect(made.json().error).toBe('invite_budget');
    expect(made.json().message).toContain('4 more');
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(courseTeams)).toEqual([]);
    expect(await ownerDb.select().from(workspaceInvitations)).toEqual([]);

    // An older account has the larger budget.
    await age(ines, 30);
    expect((await formed(ines, courseId)).made.statusCode).toBe(201);
  });

  test('one run a day per course', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    expect((await formed(ines, courseId)).made.statusCode).toBe(201);
    const again = await formed(ines, courseId);
    expect(again.made.statusCode).toBe(429);
    expect(again.made.json().error).toBe('teams_today');
  });

  test('mail past the day’s budget across Robis waits for the next day', async () => {
    const ines = await teacher();
    const other = await teacher('Other');
    const courseId = await course(ines);
    // 198 of the default 200 course invitation mails today are taken.
    await sent(Array.from({ length: 198 }, () => ({ senderId: other.id })));
    const { made } = await formed(ines, courseId);
    expect(made.statusCode).toBe(201);
    expect(made.json().mail).toEqual({ sent: 2, waiting: 4, held: 0 });
    const mailer = await getMailer();
    const mailed = Array.from({ length: 6 }, (_, i) => student(i)).filter((email) =>
      mailer.lastTo(email),
    );
    expect(mailed).toHaveLength(2);
    const { ownerDb } = await getHarness();
    const later = await ownerDb.select({ runAt: jobs.runAt }).from(jobs);
    const tomorrow = new Date(
      `${new Date(Date.now() + DAY_MS).toISOString().slice(0, 10)}T00:00:00Z`,
    );
    expect(later.filter((job) => job.runAt.getTime() === tomorrow.getTime())).toHaveLength(4);
  });

  test('an address gets two course invitation mails a week at most; the invitation still waits', async () => {
    const ines = await teacher();
    const other = await teacher('Other');
    const courseId = await course(ines);
    await sent([
      // The same mailbox, written two other ways.
      { senderId: other.id, recipient: fingerprint('Student0+spring@UNI.test') },
      { senderId: other.id, recipient: fingerprint(` ${student(0)}`) },
    ]);
    const { made } = await formed(ines, courseId);
    expect(made.json().mail).toEqual({ sent: 5, waiting: 0, held: 1 });
    const mailer = await getMailer();
    expect(mailer.lastTo(student(0))).toBeUndefined();
    expect(mailer.lastTo(student(1))).toBeDefined();
    const person = await createActor('Held', { email: student(0) });
    expect((await request('/invitations', { actor: person })).json().invitations).toHaveLength(1);
  });

  test('an address is kept as a keyed fingerprint of its mailbox, never a bare hash', () => {
    expect(courseRecipient(' Jo.Ann+course@Uni.TEST ')).toBe('jo.ann@uni.test');
    expect(courseRecipient('J.o.Ann+x@GoogleMail.com')).toBe('joann@gmail.com');
    expect(courseRecipient('joann@gmail.com')).toBe('joann@gmail.com');
    expect(courseRecipient('plain@uni.test')).toBe('plain@uni.test');
    const keys = courseRecipientKeys('J.o.Ann+x@GoogleMail.com');
    expect(keys.current).toBe(courseRecipientKeys('joann@gmail.com').current);
    expect(keys.current).toMatch(/^[0-9a-f]{64}$/);
    expect(keys.current).not.toBe(createHash('sha256').update('joann@gmail.com').digest('hex'));
    expect(keys.all[0]).toBe(keys.current);
  });

  test('course invitations do not count toward the cap on waiting invitations', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    const { made } = await formed(ines, courseId);
    const teamId = (made.json().teams as { workspaceId: string }[])[0]!.workspaceId;
    const { ownerDb } = await getHarness();
    await ownerDb.insert(workspaceInvitations).values(
      Array.from({ length: 50 }, (_, i) => ({
        workspaceId: teamId,
        email: `more${i}@uni.test`,
        invitedBy: ines.id,
        courseId,
      })),
    );
    const own = await createWorkspace(ines, 'Own team');
    const invite = await request(`/workspaces/${own.id}/members`, {
      method: 'POST',
      actor: ines,
      payload: { email: 'friend@uni.test', role: 'MEMBER' },
    });
    expect(invite.statusCode).toBe(202);
  });
});

describe('teams nobody joined', () => {
  test('the course’s owner deletes one nobody joined, never one someone has', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    const { made, proposal } = await formed(ines, courseId);
    const [one, two] = made.json().teams as { workspaceId: string; empty: boolean }[];
    expect(one!.empty).toBe(true);
    const gone = await request(`/courses/${courseId}/teams/${one!.workspaceId}/workspace`, {
      method: 'DELETE',
      actor: ines,
    });
    expect(gone.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    expect(
      await ownerDb.select().from(workspaces).where(eq(workspaces.id, one!.workspaceId)),
    ).toEqual([]);
    // Someone joins the other team: it is theirs now.
    const secondTeam = (proposal.teams as string[][])[1]!;
    const email = (proposal.people as { id: string; email: string }[]).find((person) =>
      secondTeam.includes(person.id),
    )!.email;
    const student0 = await createActor('Joiner', { email });
    const [invitation] = (await request('/invitations', { actor: student0 })).json().invitations;
    await request(`/invitations/${invitation.id}/accept`, { method: 'POST', actor: student0 });
    const kept = await request(`/courses/${courseId}/teams/${two!.workspaceId}/workspace`, {
      method: 'DELETE',
      actor: ines,
    });
    expect(kept.statusCode).toBe(409);
  });

  test('the sweep ends lapsed invitations, then removes a team left with nobody', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    const { made } = await formed(ines, courseId);
    const [one, two] = made.json().teams as { workspaceId: string }[];
    const { ownerDb, db } = await getHarness();
    await ownerDb
      .update(workspaceInvitations)
      .set({ createdAt: new Date(Date.now() - 31 * DAY_MS) })
      .where(eq(workspaceInvitations.workspaceId, one!.workspaceId));
    await sweepCourses(db);
    expect(
      await ownerDb.select().from(workspaces).where(eq(workspaces.id, one!.workspaceId)),
    ).toEqual([]);
    // The other team still has people invited, so it stays.
    expect(
      await ownerDb
        .select()
        .from(workspaceInvitations)
        .where(
          and(
            eq(workspaceInvitations.workspaceId, two!.workspaceId),
            eq(workspaceInvitations.courseId, courseId),
          ),
        ),
    ).toHaveLength(3);
    expect(
      await ownerDb.select().from(workspaces).where(eq(workspaces.id, two!.workspaceId)),
    ).toHaveLength(1);
  });
});

type Proposal = { teams: string[][]; people: { id: string; email: string }[] };

/** The addresses proposed for one team. */
const emailsOf = (proposal: Proposal, team: number) =>
  proposal.people
    .filter((person) => proposal.teams[team]!.includes(person.id))
    .map((person) => person.email);

/** The first person of a proposed team joins it; their actor and the team. */
async function joinFirst(proposal: Proposal, team: number) {
  const email = emailsOf(proposal, team)[0]!;
  const person = await createActor(`Joiner ${team}`, { email });
  const [invitation] = (await request('/invitations', { actor: person })).json().invitations;
  const accepted = await request(`/invitations/${invitation.id}/accept`, {
    method: 'POST',
    actor: person,
  });
  expect(accepted.statusCode).toBe(200);
  return { person, workspaceId: accepted.json().workspace.id as string };
}

async function workspaceThere(workspaceId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb.select().from(workspaces).where(eq(workspaces.id, workspaceId));
  return rows.length === 1;
}

describe('teams nobody joined, when the course goes', () => {
  test('deleting the course removes its teams nobody joined; a joined one stays its members’', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    const { made, proposal } = await formed(ines, courseId);
    const [one, two] = made.json().teams as { workspaceId: string }[];
    const joined = await joinFirst(proposal, 1);
    expect(joined.workspaceId).toBe(two!.workspaceId);
    const gone = await request(`/courses/${courseId}`, { method: 'DELETE', actor: ines });
    expect(gone.statusCode).toBe(204);
    expect(await workspaceThere(one!.workspaceId)).toBe(false);
    expect(await workspaceThere(two!.workspaceId)).toBe(true);
    const { ownerDb } = await getHarness();
    const members = await ownerDb
      .select({ userId: workspaceMembers.userId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, two!.workspaceId));
    expect(members.map((member) => member.userId)).toEqual([joined.person.id]);
  });

  test('taking a team nobody joined off the course removes it; a joined one only leaves', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    const { made, proposal } = await formed(ines, courseId);
    const [one, two] = made.json().teams as { workspaceId: string }[];
    await joinFirst(proposal, 1);
    for (const team of [one!, two!]) {
      const off = await request(`/courses/${courseId}/teams/${team.workspaceId}`, {
        method: 'DELETE',
        actor: ines,
      });
      expect(off.statusCode).toBe(204);
    }
    expect(await workspaceThere(one!.workspaceId)).toBe(false);
    expect(await workspaceThere(two!.workspaceId)).toBe(true);
    const { ownerDb } = await getHarness();
    expect(
      await ownerDb.select().from(courseTeams).where(eq(courseTeams.courseId, courseId)),
    ).toEqual([]);
  });

  test('the last instructor leaving Robis takes the teams nobody joined with the course', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    const { made, proposal } = await formed(ines, courseId);
    const [one, two] = made.json().teams as { workspaceId: string }[];
    await joinFirst(proposal, 1);
    const left = await request('/auth/me', {
      method: 'DELETE',
      actor: ines,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(left.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(courses).where(eq(courses.id, courseId))).toEqual([]);
    expect(await workspaceThere(one!.workspaceId)).toBe(false);
    expect(await workspaceThere(two!.workspaceId)).toBe(true);
  });

  test('a team someone joined is never swept, even once everyone has left', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    const { proposal } = await formed(ines, courseId);
    const joined = await joinFirst(proposal, 0);
    const { ownerDb, db } = await getHarness();
    await ownerDb
      .delete(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, joined.workspaceId));
    await ownerDb
      .delete(workspaceInvitations)
      .where(eq(workspaceInvitations.workspaceId, joined.workspaceId));
    await sweepCourses(db);
    expect(await workspaceThere(joined.workspaceId)).toBe(true);
    // Nor deleted by the course's owner, nor with the course.
    const kept = await request(`/courses/${courseId}/teams/${joined.workspaceId}/workspace`, {
      method: 'DELETE',
      actor: ines,
    });
    expect(kept.statusCode).toBe(409);
    await request(`/courses/${courseId}`, { method: 'DELETE', actor: ines });
    expect(await workspaceThere(joined.workspaceId)).toBe(true);
  });
});

describe('teaching and studying one course', () => {
  test('someone a course has invited as a student cannot say yes to teaching it', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    await formed(ines, courseId);
    const pupil = await createActor('Pupil', { email: student(0) });
    await request(`/courses/${courseId}/instructors`, {
      method: 'POST',
      actor: ines,
      payload: { email: student(0) },
    });
    const [asked] = (await request('/courses', { actor: pupil })).json().invitations;
    const yes = await request(`/courses/invitations/${asked.id}`, { method: 'POST', actor: pupil });
    expect(yes.statusCode).toBe(409);
    expect(yes.json().error).toBe('student_of_course');
  });

  test('nor can someone in one of its teams', async () => {
    const ines = await teacher();
    const courseId = await course(ines);
    const { proposal } = await formed(ines, courseId);
    const { person } = await joinFirst(proposal, 0);
    await request(`/courses/${courseId}/instructors`, {
      method: 'POST',
      actor: ines,
      payload: { email: person.email },
    });
    const [asked] = (await request('/courses', { actor: person })).json().invitations;
    const yes = await request(`/courses/invitations/${asked.id}`, {
      method: 'POST',
      actor: person,
    });
    expect(yes.statusCode).toBe(409);
    expect(yes.json().error).toBe('student_of_course');
  });
});
