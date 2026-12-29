import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  accountEvents,
  auditEvents,
  checkinRounds,
  courseConsents,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { COURSE_CONSENT_VERSION } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  refusal,
  request,
  resetDatabase,
} from './harness.ts';
import { mcpFetch } from './mcp-harness.ts';

/**
 * Course mode and the observer (D5). An admin turns it on, which turns on
 * check ins; each member answers; an admin makes a guest the observer. The
 * observer reads, for members who said yes, their records as counts, the
 * check ins as team counts and the decisions, and every read is in the
 * audit trail. No route, the observer's own or any other, ever gives the
 * observer a rating, who rated whom, or a note; a member who has not said
 * yes is a name and nothing more. Guests and agents are refused.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const HOUR = 3_600_000;
/** Words only a rating or an answer holds, to look for in every answer. */
const NOTE = 'Canary rating note';
const DID = 'Canary did words';
const BLOCKED = 'Canary blocked words';

async function team() {
  const owner = await createActor('Olive Owner');
  const ada = await createActor('Adaline Agrees');
  const ben = await createActor('Benedict Agrees');
  const cy = await createActor('Cyrus Agrees');
  const di = await createActor('Dinah Declines');
  const eli = await createActor('Elias Silent');
  const fay = await createActor('Fay Agrees');
  const gil = await createActor('Gilda Agrees');
  const obs = await createActor('Oscar Observer');
  const gus = await createActor('Gustav Guest');
  const workspace = await createWorkspace(owner);
  for (const person of [ada, ben, cy, di, eli, fay, gil]) {
    await addMember(owner, workspace.id, person, 'MEMBER');
  }
  await addMember(owner, workspace.id, obs, 'GUEST');
  await addMember(owner, workspace.id, gus, 'GUEST');
  return {
    owner,
    ada,
    ben,
    cy,
    di,
    eli,
    fay,
    gil,
    obs,
    gus,
    workspace,
    ws: `/workspaces/${workspace.id}`,
  };
}

type Team = Awaited<ReturnType<typeof team>>;

async function createAgent(admin: Actor, workspaceId: string, role: 'MEMBER' | 'GUEST') {
  const made = await request(`/workspaces/${workspaceId}/agents`, {
    method: 'POST',
    actor: admin,
    payload: { name: `Helper ${role}`, role },
  });
  expect(made.statusCode).toBe(201);
  const body = made.json();
  return { id: body.agent.id as string, secret: body.token.secret as string };
}

const setCourse = (actor: Actor, ws: string, on: boolean) =>
  request(`${ws}/course`, { method: 'PUT', actor, payload: { on, timeZone: 'Europe/London' } });

const answerCourse = (actor: Actor, ws: string, answer: 'yes' | 'no') =>
  request(`${ws}/course/consent`, {
    method: 'PUT',
    actor,
    payload: { answer, version: COURSE_CONSENT_VERSION },
  });

const setObserver = (actor: Actor, ws: string, userId: string, observer: boolean) =>
  request(`${ws}/course/observers/${userId}`, { method: 'PUT', actor, payload: { observer } });

/** Course mode on, five said yes, one said no, one never answered, and an observer. */
async function course(): Promise<Team> {
  const people = await team();
  const { owner, ada, ben, cy, di, fay, gil, obs, ws } = people;
  expect((await setCourse(owner, ws, true)).statusCode).toBe(200);
  for (const person of [ada, ben, cy, fay, gil]) {
    expect((await answerCourse(person, ws, 'yes')).statusCode).toBe(200);
  }
  expect((await answerCourse(di, ws, 'no')).statusCode).toBe(200);
  expect((await setObserver(owner, ws, obs.id, true)).statusCode).toBe(200);
  return people;
}

/** A round open now, answered by everyone in the team, every rating with a canary note. */
async function ratedRound(people: Team) {
  const { ownerDb } = await getHarness();
  const now = Date.now();
  const opensAt = new Date(now - HOUR);
  const [round] = await ownerDb
    .insert(checkinRounds)
    .values({
      workspaceId: people.workspace.id,
      opensOn: opensAt.toISOString().slice(0, 10),
      opensAt,
      closesAt: new Date(now + 24 * HOUR),
    })
    .returning({ id: checkinRounds.id });
  const roundId = round!.id;
  const members = [
    people.ada,
    people.ben,
    people.cy,
    people.di,
    people.eli,
    people.fay,
    people.gil,
  ];
  for (const rater of members) {
    const ratings = members
      .filter((ratee) => ratee.id !== rater.id)
      .map((ratee) => ({ rateeId: ratee.id, answer: 'partly', note: `${NOTE} ${rater.name}` }));
    const answered = await request(`${people.ws}/checkins/${roundId}/answer`, {
      method: 'PUT',
      actor: rater,
      // Each says yes about themselves: never counted among the ratings below.
      payload: { did: DID, blockedBy: BLOCKED, ratings, selfAnswer: 'yes' },
    });
    expect(answered.statusCode).toBe(200);
  }
  // Over now, so its counts may be shown.
  await ownerDb
    .update(checkinRounds)
    .set({ closesAt: new Date(now - HOUR / 2), closedAt: new Date() })
    .where(eq(checkinRounds.id, roundId));
  return roundId;
}

async function observedEvents(workspaceId: string, actorId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({
      eventType: auditEvents.eventType,
      entityId: auditEvents.entityId,
      payload: auditEvents.payload,
      personal: auditEvents.personal,
    })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, workspaceId),
        eq(auditEvents.actorId, actorId),
        eq(auditEvents.eventType, 'observer.viewed'),
      ),
    )
    .orderBy(auditEvents.seq);
}

describe('the setting', () => {
  test('an admin turns it on, which turns on check ins every 4 weeks; nobody else can', async () => {
    const { owner, ada, gus, workspace, ws } = await team();
    for (const actor of [ada, gus]) expect((await setCourse(actor, ws, true)).statusCode).toBe(403);
    const agent = await createAgent(owner, workspace.id, 'MEMBER');
    const byAgent = await request(`${ws}/course`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${agent.secret}` },
      payload: { on: true },
    });
    expect(byAgent.statusCode).toBe(403);

    const on = await setCourse(owner, ws, true);
    expect(on.statusCode).toBe(200);
    expect(on.json()).toMatchObject({ on: true, checkinsOn: true, mayConfigure: true });
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ course: workspaces.courseMode, every: workspaces.checkinEveryWeeks })
      .from(workspaces)
      .where(eq(workspaces.id, workspace.id));
    expect(row).toEqual({ course: true, every: 4 });
    const kinds = (
      await ownerDb
        .select({ type: auditEvents.eventType, payload: auditEvents.payload })
        .from(auditEvents)
        .where(eq(auditEvents.workspaceId, workspace.id))
    ).map((event) => [event.type, JSON.parse(event.payload)]);
    expect(kinds).toContainEqual([
      'workspace.course_mode',
      // A new workspace's Social extras are off already: nothing more to turn off.
      { enabled: true, checkinsTurnedOn: true, socialExtrasTurnedOff: false },
    ]);
    // A stranger learns nothing about the workspace.
    const stranger = await createActor('Stranger');
    expect((await request(`${ws}/course`, { actor: stranger })).statusCode).toBe(404);
  });

  test('turning it off ends the observer and forgets every answer; on again asks afresh', async () => {
    const { owner, ada, obs, workspace, ws } = await course();
    expect((await request(`${ws}/observer`, { actor: obs })).statusCode).toBe(200);
    expect((await setCourse(owner, ws, false)).statusCode).toBe(200);
    expect((await request(`${ws}/observer`, { actor: obs })).statusCode).toBe(403);
    const { ownerDb } = await getHarness();
    const [seat] = await ownerDb
      .select({ since: workspaceMembers.observerSince })
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, obs.id)),
      );
    expect(seat?.since).toBeNull();
    expect(
      await ownerDb
        .select()
        .from(courseConsents)
        .where(eq(courseConsents.workspaceId, workspace.id)),
    ).toEqual([]);

    // On again: nobody has agreed, so everyone is asked and the observer, once chosen, sees no one.
    expect((await setCourse(owner, ws, true)).statusCode).toBe(200);
    const mine = (await request(`${ws}/course`, { actor: ada })).json();
    expect(mine.me).toMatchObject({ asked: true, answer: null });
    expect(mine.people.every((p: { standing: string }) => p.standing === 'not_yet')).toBe(true);
    expect((await setObserver(owner, ws, obs.id, true)).statusCode).toBe(200);
    expect((await request(`${ws}/observer`, { actor: obs })).json().agreed).toEqual([]);
  });

  test('asked for the state it is in: check ins back on if they were turned off, else nothing', async () => {
    const { owner, workspace, ws } = await team();
    await setCourse(owner, ws, true);
    const { ownerDb } = await getHarness();
    const courseEvents = async () =>
      (
        await ownerDb
          .select({ type: auditEvents.eventType })
          .from(auditEvents)
          .where(eq(auditEvents.workspaceId, workspace.id))
      ).filter((event) => /^workspace\.(course_mode|checkins_set)$/.test(event.type)).length;
    const schedule = async () =>
      (
        await ownerDb
          .select({ every: workspaces.checkinEveryWeeks, zone: workspaces.checkinTimeZone })
          .from(workspaces)
          .where(eq(workspaces.id, workspace.id))
      )[0];

    // Still on, check ins on: the zone sent changes nothing, and nothing is written.
    const before = await courseEvents();
    const same = await request(`${ws}/course`, {
      method: 'PUT',
      actor: owner,
      payload: { on: true, timeZone: 'Asia/Tokyo' },
    });
    expect(same.statusCode).toBe(200);
    expect(same.json()).toMatchObject({ on: true, checkinsOn: true });
    expect(await schedule()).toEqual({ every: 4, zone: 'Europe/London' });
    expect(await courseEvents()).toBe(before);

    // Check ins turned off by hand while course mode stays on: on again turns them back on.
    const off = await request(`${ws}/checkins/settings`, {
      method: 'PUT',
      actor: owner,
      payload: { everyWeeks: null, weekday: 1, timeZone: 'Europe/London' },
    });
    expect(off.statusCode).toBe(200);
    const again = await request(`${ws}/course`, {
      method: 'PUT',
      actor: owner,
      payload: { on: true, timeZone: 'Europe/Madrid' },
    });
    expect(again.json()).toMatchObject({ on: true, checkinsOn: true });
    expect(await schedule()).toEqual({ every: 4, zone: 'Europe/Madrid' });

    // Off when off: nothing is written.
    await setCourse(owner, ws, false);
    const offEvents = await courseEvents();
    expect((await setCourse(owner, ws, false)).json()).toMatchObject({ on: false });
    expect(await courseEvents()).toBe(offEvents);
  });
});

describe('each member’s answer', () => {
  test('a member answers to the words shown; older words, guests and agents are refused', async () => {
    const { owner, ada, gus, workspace, ws } = await team();
    expect((await answerCourse(ada, ws, 'yes')).statusCode).toBe(409);
    await setCourse(owner, ws, true);

    const stale = await request(`${ws}/course/consent`, {
      method: 'PUT',
      actor: ada,
      payload: { answer: 'yes', version: '2000-01-01' },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error).toBe('words_changed');
    expect((await answerCourse(gus, ws, 'yes')).statusCode).toBe(403);
    const agent = await createAgent(owner, workspace.id, 'MEMBER');
    const byAgent = await request(`${ws}/course/consent`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${agent.secret}` },
      payload: { answer: 'yes', version: COURSE_CONSENT_VERSION },
    });
    expect(byAgent.statusCode).toBe(403);

    const yes = await answerCourse(ada, ws, 'yes');
    expect(yes.statusCode).toBe(200);
    expect(yes.json().me).toMatchObject({ asked: true, answer: 'yes' });
    expect(yes.json().people).toContainEqual({
      userId: ada.id,
      name: ada.name,
      standing: 'agreed',
    });
    // The same answer again is not news; a change is.
    await answerCourse(ada, ws, 'yes');
    await answerCourse(ada, ws, 'no');
    const { ownerDb } = await getHarness();
    const events = await ownerDb
      .select({ type: accountEvents.eventType, payload: accountEvents.payload })
      .from(accountEvents)
      .where(
        and(eq(accountEvents.userId, ada.id), eq(accountEvents.eventType, 'auth.course_answered')),
      )
      .orderBy(accountEvents.seq);
    expect(events.map((event) => JSON.parse(event.payload).answer)).toEqual(['yes', 'no']);

    // A guest sees whether it is on, never who agreed.
    const asGuest = (await request(`${ws}/course`, { actor: gus })).json();
    expect(asGuest.people).toEqual([]);
    expect(asGuest.me).toMatchObject({ asked: false, observer: false });
  });

  test('leaving the workspace, or Robis, takes the answer; the account copy holds it', async () => {
    const { ada, ben, ws } = await course();
    const copy = await request('/me/export', {
      method: 'POST',
      actor: ada,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(copy.statusCode).toBe(200);
    expect(copy.json().courseAnswers).toEqual([
      expect.objectContaining({ answer: 'yes', version: COURSE_CONSENT_VERSION }),
    ]);
    const left = await request(`${ws}/members/me`, { method: 'DELETE', actor: ada });
    expect([200, 204]).toContain(left.statusCode);
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: ben,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    const kept = await ownerDb.select({ userId: courseConsents.userId }).from(courseConsents);
    expect(kept.map((row) => row.userId)).not.toContain(ada.id);
    expect(kept.map((row) => row.userId)).not.toContain(ben.id);
  });
});

describe('a new role asks again', () => {
  test('a member whose role changes loses their answer and is asked again', async () => {
    const { owner, ada, ben, workspace, ws } = await course();
    const promoted = await request(`${ws}/members/${ada.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { role: 'ADMIN' },
    });
    expect(promoted.statusCode).toBe(200);
    // The same role again changes nothing.
    await request(`${ws}/members/${ben.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { role: 'MEMBER' },
    });
    const { ownerDb } = await getHarness();
    const kept = await ownerDb
      .select({ userId: courseConsents.userId })
      .from(courseConsents)
      .where(eq(courseConsents.workspaceId, workspace.id));
    expect(kept.map((row) => row.userId)).not.toContain(ada.id);
    expect(kept.map((row) => row.userId)).toContain(ben.id);
    const mine = (await request(`${ws}/course`, { actor: ada })).json();
    expect(mine.me).toMatchObject({ asked: true, answer: null });
  });
});

describe('choosing the observer', () => {
  test('only a guest who is a person, only while on, only by an admin', async () => {
    const { owner, ada, gus, obs, workspace, ws } = await team();
    expect((await setObserver(owner, ws, obs.id, true)).statusCode).toBe(409);
    await setCourse(owner, ws, true);
    expect((await setObserver(ada, ws, obs.id, true)).statusCode).toBe(403);
    expect((await setObserver(gus, ws, obs.id, true)).statusCode).toBe(403);
    expect((await setObserver(owner, ws, ada.id, true)).statusCode).toBe(400);
    const agent = await createAgent(owner, workspace.id, 'GUEST');
    const agentObserver = await setObserver(owner, ws, agent.id, true);
    expect(agentObserver.statusCode).toBe(403);
    expect(agentObserver.json().error).toBe('agent_observer');

    const made = await setObserver(owner, ws, obs.id, true);
    expect(made.statusCode).toBe(200);
    expect(made.json().observers).toEqual([{ userId: obs.id, name: obs.name }]);
    const members = (await request(`${ws}/members`, { actor: ada })).json().members as {
      userId: string;
      observer: boolean;
    }[];
    expect(members.find((m) => m.userId === obs.id)?.observer).toBe(true);

    // One at a time: choosing another guest takes their place, and both are in the trail.
    const replaced = await setObserver(owner, ws, gus.id, true);
    expect(replaced.statusCode).toBe(200);
    expect(replaced.json().observers).toEqual([{ userId: gus.id, name: gus.name }]);
    expect((await request(`${ws}/observer`, { actor: obs })).statusCode).toBe(403);
    expect((await request(`${ws}/observer`, { actor: gus })).statusCode).toBe(200);
    const { ownerDb } = await getHarness();
    const marks = await ownerDb
      .select({ entityId: auditEvents.entityId, payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'course.observer_set'),
        ),
      )
      .orderBy(auditEvents.seq);
    expect(marks.map((mark) => [mark.entityId, JSON.parse(mark.payload).observer])).toEqual([
      [obs.id, true],
      [obs.id, false],
      [gus.id, true],
    ]);
    // The database holds to one, whatever the API does.
    const second = ownerDb
      .update(workspaceMembers)
      .set({ observerSince: new Date() })
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, obs.id)),
      );
    expect(await refusal(Promise.resolve(second))).toContain('workspace_members_one_observer');
    await setObserver(owner, ws, gus.id, false);
    await setObserver(owner, ws, obs.id, true);

    // Made a member, they stop observing in the same change.
    const promoted = await request(`${ws}/members/${obs.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { role: 'MEMBER' },
    });
    expect(promoted.statusCode).toBe(200);
    const after = (await request(`${ws}/course`, { actor: owner })).json();
    expect(after.observers).toEqual([]);
  });
});

describe('what the observer reads', () => {
  test('counts for those who agreed; the rest a name, and nothing behind it', async () => {
    const people = await course();
    const { ada, di, eli, obs, ws } = people;
    await ratedRound(people);
    // One event of one kind: under ten, it must read as none does.
    const proposed = await request(`${ws}/decisions`, {
      method: 'POST',
      actor: ada,
      payload: { title: 'Meet on Mondays', statement: 'We meet on Mondays' },
    });
    expect(proposed.statusCode).toBe(201);
    const own = (await request(`${ws}/contribution`, { actor: ada })).json().categories as {
      items: unknown[];
    }[];
    expect(own.some((category) => category.items.length > 0)).toBe(true);
    expect(own.some((category) => category.items.length === 0)).toBe(true);

    const overview = await request(`${ws}/observer`, { actor: obs });
    expect(overview.statusCode).toBe(200);
    const seen = overview.json();
    expect(seen.agreed.map((p: { userId: string }) => p.userId).sort()).toEqual(
      [ada.id, people.ben.id, people.cy.id, people.fay.id, people.gil.id].sort(),
    );
    expect(seen.notYet.map((p: { name: string }) => p.name).sort()).toEqual(
      [di.name, eli.name, people.owner.name].sort(),
    );
    for (const hidden of [di, eli]) expect(overview.body).not.toContain(hidden.id);

    const record = await request(`${ws}/observer/people/${ada.id}`, { actor: obs });
    expect(record.statusCode).toBe(200);
    // None and some under ten are the same answer: no figure and no presence bit.
    for (const { category, ...rest } of record.json().categories) {
      expect({ category, ...rest }).toEqual({ category, count: null, fewerThanTen: true });
    }
    // A single day, and an odd window, widen to whole weeks, Monday to Sunday.
    const oneDay = await request(`${ws}/observer/people/${ada.id}?from=2026-12-23&to=2026-12-23`, {
      actor: obs,
    });
    expect(oneDay.json()).toMatchObject({ from: '2026-12-21', to: '2026-12-27' });
    const odd = await request(`${ws}/observer/people/${ada.id}?from=2026-12-02&to=2026-12-15`, {
      actor: obs,
    });
    expect(odd.json()).toMatchObject({ from: '2026-11-30', to: '2026-12-20' });
    for (const hidden of [di, eli]) {
      const refused = await request(`${ws}/observer/people/${hidden.id}`, { actor: obs });
      expect(refused.statusCode).toBe(404);
    }

    // Only the five who agreed count: five answers, and their twenty ratings of each other;
    // everyone's yes about themselves is not among them.
    const rounds = await request(`${ws}/observer/checkins`, { actor: obs });
    expect(rounds.statusCode).toBe(200);
    expect(rounds.json().rounds).toEqual([
      expect.objectContaining({
        agreed: 5,
        tooFewToShow: false,
        answered: 5,
        ratings: { yes: 0, partly: 20, no: 0 },
      }),
    ]);

    const decisions = await request(`${ws}/observer/decisions`, { actor: obs });
    expect(decisions.statusCode).toBe(200);
  });

  test('in a small team, a round shows its dates and no numbers', async () => {
    const people = await team();
    const { owner, ada, ben, cy, fay, obs, ws } = people;
    await setCourse(owner, ws, true);
    for (const person of [ada, ben, cy, fay]) await answerCourse(person, ws, 'yes');
    await setObserver(owner, ws, obs.id, true);
    await ratedRound(people);
    const rounds = (await request(`${ws}/observer/checkins`, { actor: obs })).json().rounds;
    expect(rounds).toEqual([
      {
        opensOn: expect.any(String),
        closesAt: expect.any(String),
        agreed: 4,
        tooFewToShow: true,
        answered: null,
        ratings: null,
      },
    ]);
  });

  test('no route gives the observer a rating, who rated whom, a note or an answer’s words', async () => {
    const people = await course();
    const { ada, ben, cy, di, eli, fay, gil, obs, workspace, ws } = people;
    const roundId = await ratedRound(people);
    const decided = await request(`${ws}/decisions`, {
      method: 'POST',
      actor: ada,
      payload: { title: 'Meet on Tuesdays', statement: 'We meet on Tuesdays' },
    });
    expect(decided.statusCode).toBe(201);

    const token = await request('/me/tokens', {
      method: 'POST',
      actor: obs,
      payload: { name: 'Reader', write: false, lifetimeDays: 30, password: ACTOR_PASSWORD },
    });
    expect(token.statusCode).toBe(201);
    const bearer = { authorization: `Bearer ${token.json().secret}` };

    // The canaries are there to find: a rated member reads the notes about them.
    expect((await request(`${ws}/checkins/results`, { actor: ada })).body).toContain(NOTE);

    const reads: [string, Awaited<ReturnType<typeof request>>][] = [];
    const read = async (url: string, options: Parameters<typeof request>[1] = {}) => {
      reads.push([url, await request(url, { actor: obs, ...options })]);
    };
    // The observer's own reads.
    await read(`${ws}/observer`);
    for (const person of [ada, ben, cy, di, eli, fay, gil]) {
      await read(`${ws}/observer/people/${person.id}`);
    }
    await read(`${ws}/observer/checkins`);
    await read(`${ws}/observer/decisions`);
    await read(`${ws}/course`);
    // Check ins: every route, reads and writes alike.
    await read(`${ws}/checkins`);
    await read(`${ws}/checkins/results`);
    await read(`${ws}/checkins/settings`);
    await read(`${ws}/checkins/${roundId}/answer`, {
      method: 'PUT',
      payload: { did: 'x', blockedBy: '', ratings: [] },
    });
    await read(`${ws}/checkins/answers`, { method: 'DELETE' });
    // Contribution records, the file and its check.
    for (const person of [ada, di]) {
      await read(`${ws}/contribution?user=${person.id}`);
      await read(`${ws}/contribution/export?user=${person.id}`);
    }
    await read(`${ws}/contribution/verify?fromSeq=1&toSeq=2&toHash=${'0'.repeat(64)}`);
    // Notifications, exports, search, activity, people.
    await read('/notifications');
    await read('/me/export', { method: 'POST', payload: { password: ACTOR_PASSWORD } });
    await read(`${ws}/exports`);
    await read(`${ws}/exports`, { method: 'POST', payload: {} });
    for (const q of ['Canary', 'partly', 'rating']) {
      await read(`${ws}/search?q=${encodeURIComponent(q)}`);
    }
    await read(`${ws}/decisions`);
    await read(`${ws}/activity`);
    await read(`${ws}/members`);
    for (const person of [ada, di]) {
      await read(`${ws}/people/${person.id}`);
      await read(`${ws}/people/${person.id}/activity-days`);
    }
    // The same, as the observer's own token, which never observes.
    const byToken = await request(`${ws}/observer/checkins`, { headers: bearer });
    expect(byToken.statusCode).toBe(403);
    reads.push(['token: observer', byToken]);
    reads.push(['token: search', await request(`${ws}/search?q=Canary`, { headers: bearer })]);

    // The MCP server takes agent tokens only: the observer's own is refused,
    // and an agent, which never observes, reads there what a guest reads.
    const mcp = (headers: Record<string, string>) =>
      new StreamableHTTPClientTransport(new URL(`http://mcp.internal/mcp/${workspace.id}`), {
        requestInit: { headers },
        fetch: mcpFetch,
      });
    const refused = new Client({ name: 'observer-test', version: '1.0.0' });
    await expect(refused.connect(mcp(bearer))).rejects.toThrow(/agent token/);
    const agent = await createAgent(people.owner, workspace.id, 'GUEST');
    const client = new Client({ name: 'agent-test', version: '1.0.0' });
    await client.connect(mcp({ authorization: `Bearer ${agent.secret}` }));
    for (const [name, args] of [
      ['search', { query: 'Canary' }],
      ['list_decisions', {}],
    ] as const) {
      const answer = await client.callTool({ name, arguments: args });
      reads.push([`mcp: ${name}`, { body: JSON.stringify(answer) } as never]);
    }
    await client.close();

    for (const [url, reply] of reads) {
      const body = reply.body;
      expect({ url, note: body.includes(NOTE) }).toEqual({ url, note: false });
      expect({ url, did: body.includes(DID) }).toEqual({ url, did: false });
      expect({ url, blocked: body.includes(BLOCKED) }).toEqual({ url, blocked: false });
      expect({ url, rater: /rater/i.test(body) }).toEqual({ url, rater: false });
      expect({ url, ratee: /ratee/i.test(body) }).toEqual({ url, ratee: false });
    }
    // The team counts name nobody at all.
    const counts = reads.find(([url]) => url === `${ws}/observer/checkins`)![1].body;
    for (const person of [ada, ben, cy, di, eli, fay, gil]) {
      expect(counts).not.toContain(person.id);
      expect(counts).not.toContain(person.name);
    }
    // A plain guest's refusals: the records and the check ins are the team's.
    for (const url of [`${ws}/contribution?user=${ada.id}`, `${ws}/checkins/results`]) {
      expect((await request(url, { actor: obs })).statusCode).toBe(403);
    }
  });

  test('someone who has not agreed is left out of the activity and their profile', async () => {
    const people = await course();
    const { ada, di, obs, owner, ws } = people;
    // Each of them leaves a mark in the trail, of a kind profiles show.
    await createProject(ada, people.workspace.id, 'Ada Board');
    await createProject(di, people.workspace.id, 'Dinah Board');
    const asObserver = (await request(`${ws}/activity`, { actor: obs })).json().events as {
      actorId: string | null;
    }[];
    const actors = new Set(asObserver.map((event) => event.actorId));
    expect(actors.has(ada.id)).toBe(true);
    expect(actors.has(di.id)).toBe(false);
    const asMember = (await request(`${ws}/activity`, { actor: owner })).json().events as {
      actorId: string | null;
    }[];
    expect(asMember.some((event) => event.actorId === di.id)).toBe(true);

    const hiddenDays = await request(`${ws}/people/${di.id}/activity-days`, { actor: obs });
    expect(hiddenDays.statusCode).toBe(200);
    expect(hiddenDays.json().days).toEqual([]);
    const profile = await request(`${ws}/people/${di.id}`, { actor: obs });
    expect(profile.json().activity).toEqual([]);
    const plainGuest = await request(`${ws}/people/${di.id}`, { actor: people.gus });
    expect(plainGuest.json().activity.length).toBeGreaterThan(0);
  });
});

describe('every look is in the audit trail', () => {
  test('each observer read writes observer.viewed, and the team sees it in its activity', async () => {
    const { ada, obs, owner, workspace, ws } = await course();
    await request(`${ws}/observer`, { actor: obs });
    await request(`${ws}/observer/people/${ada.id}?from=2026-11-01&to=2026-11-30`, { actor: obs });
    await request(`${ws}/observer/checkins`, { actor: obs });
    await request(`${ws}/observer/decisions`, { actor: obs });

    const events = await observedEvents(workspace.id, obs.id);
    expect(events.map((event) => JSON.parse(event.payload))).toEqual([
      { view: 'overview' },
      // Asked from a Sunday to a Monday: widened to the weeks they fall in.
      { view: 'record', from: '2026-10-26', to: '2026-12-06' },
      { view: 'checkins' },
      { view: 'decisions' },
    ]);
    const record = events[1]!;
    expect(record.entityId).toBe(ada.id);
    expect(JSON.parse(record.personal ?? '{}')).toMatchObject({ username: ada.username });

    const feed = (await request(`${ws}/activity`, { actor: owner })).json().events as {
      actorId: string;
      eventType: string;
      payload: Record<string, unknown>;
    }[];
    const looks = feed.filter((event) => event.eventType === 'observer.viewed');
    expect(looks).toHaveLength(4);
    expect(looks.every((event) => event.actorId === obs.id)).toBe(true);
    expect(looks.find((event) => event.payload.view === 'record')?.payload.username).toBe(
      ada.username,
    );
  });

  test('a refused read writes nothing', async () => {
    const { di, gus, obs, workspace, ws } = await course();
    await request(`${ws}/observer/people/${di.id}`, { actor: obs });
    await request(`${ws}/observer`, { actor: gus });
    expect(await observedEvents(workspace.id, obs.id)).toEqual([]);
    expect(await observedEvents(workspace.id, gus.id)).toEqual([]);
  });
});

describe('refused', () => {
  test('a plain guest, a member and an agent cannot read as the observer', async () => {
    const { owner, ada, gus, workspace, ws } = await course();
    const agent = await createAgent(owner, workspace.id, 'GUEST');
    for (const path of ['', '/checkins', '/decisions', `/people/${ada.id}`]) {
      expect((await request(`${ws}/observer${path}`, { actor: gus })).statusCode).toBe(403);
      expect((await request(`${ws}/observer${path}`, { actor: ada })).statusCode).toBe(403);
      const byAgent = await request(`${ws}/observer${path}`, {
        headers: { authorization: `Bearer ${agent.secret}` },
      });
      expect(byAgent.statusCode).toBe(403);
    }
    // Even an agent whose seat was marked behind the API's back, in the observer's place.
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(workspaceMembers)
      .set({ observerSince: null })
      .where(eq(workspaceMembers.workspaceId, workspace.id));
    await ownerDb
      .update(workspaceMembers)
      .set({ observerSince: new Date() })
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, agent.id)),
      );
    const marked = await request(`${ws}/observer`, {
      headers: { authorization: `Bearer ${agent.secret}` },
    });
    expect(marked.statusCode).toBe(403);
    // A plain guest still cannot read a contribution record.
    expect((await request(`${ws}/contribution?user=${ada.id}`, { actor: gus })).statusCode).toBe(
      403,
    );
  });

  test('the observer’s own personal access token is refused, read only or not', async () => {
    const { obs, ws } = await course();
    for (const write of [false, true]) {
      const token = await request('/me/tokens', {
        method: 'POST',
        actor: obs,
        payload: { name: `Reader ${write}`, write, lifetimeDays: 30, password: ACTOR_PASSWORD },
      });
      expect(token.statusCode).toBe(201);
      const headers = { authorization: `Bearer ${token.json().secret}` };
      for (const path of ['', '/checkins', '/decisions']) {
        const refused = await request(`${ws}/observer${path}`, { headers });
        expect(refused.statusCode).toBe(403);
        expect(refused.json().message).toBe('A token never observes');
      }
    }
    // Signed in themselves, they read.
    expect((await request(`${ws}/observer`, { actor: obs })).statusCode).toBe(200);
    const { ownerDb } = await getHarness();
    const looks = await ownerDb
      .select({ type: auditEvents.eventType })
      .from(auditEvents)
      .where(and(eq(auditEvents.actorId, obs.id), eq(auditEvents.eventType, 'observer.viewed')));
    expect(looks).toHaveLength(1);
  });

  test('the database keeps the observer to guests', async () => {
    const { ada, workspace } = await course();
    const { ownerDb } = await getHarness();
    const marked = ownerDb
      .update(workspaceMembers)
      .set({ observerSince: new Date() })
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, ada.id)),
      );
    expect(await refusal(Promise.resolve(marked))).toContain('workspace_members_observer_guest');
  });
});
