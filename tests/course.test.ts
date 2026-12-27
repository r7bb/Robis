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
  const obs = await createActor('Oscar Observer');
  const gus = await createActor('Gustav Guest');
  const workspace = await createWorkspace(owner);
  for (const person of [ada, ben, cy, di, eli]) {
    await addMember(owner, workspace.id, person, 'MEMBER');
  }
  await addMember(owner, workspace.id, obs, 'GUEST');
  await addMember(owner, workspace.id, gus, 'GUEST');
  return { owner, ada, ben, cy, di, eli, obs, gus, workspace, ws: `/workspaces/${workspace.id}` };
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

/** Course mode on, three said yes, one said no, one never answered, and an observer. */
async function course(): Promise<Team> {
  const people = await team();
  const { owner, ada, ben, cy, di, obs, ws } = people;
  expect((await setCourse(owner, ws, true)).statusCode).toBe(200);
  for (const person of [ada, ben, cy]) {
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
  const members = [people.ada, people.ben, people.cy, people.di, people.eli];
  for (const rater of members) {
    const ratings = members
      .filter((ratee) => ratee.id !== rater.id)
      .map((ratee) => ({ rateeId: ratee.id, answer: 'partly', note: `${NOTE} ${rater.name}` }));
    const answered = await request(`${people.ws}/checkins/${roundId}/answer`, {
      method: 'PUT',
      actor: rater,
      payload: { did: DID, blockedBy: BLOCKED, ratings },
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
      { enabled: true, checkinsTurnedOn: true },
    ]);
    // A stranger learns nothing about the workspace.
    const stranger = await createActor('Stranger');
    expect((await request(`${ws}/course`, { actor: stranger })).statusCode).toBe(404);
  });

  test('turning it off ends the observer at once and keeps every answer', async () => {
    const { owner, obs, workspace, ws } = await course();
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
    ).toHaveLength(4);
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

    const overview = await request(`${ws}/observer`, { actor: obs });
    expect(overview.statusCode).toBe(200);
    const seen = overview.json();
    expect(seen.agreed.map((p: { userId: string }) => p.userId).sort()).toEqual(
      [ada.id, people.ben.id, people.cy.id].sort(),
    );
    expect(seen.notYet.map((p: { name: string }) => p.name).sort()).toEqual(
      [di.name, eli.name, people.owner.name].sort(),
    );
    for (const hidden of [di, eli]) expect(overview.body).not.toContain(hidden.id);

    const record = await request(`${ws}/observer/people/${ada.id}`, { actor: obs });
    expect(record.statusCode).toBe(200);
    for (const category of record.json().categories) {
      expect(Object.keys(category).sort()).toEqual(['any', 'category', 'count']);
    }
    for (const hidden of [di, eli]) {
      const refused = await request(`${ws}/observer/people/${hidden.id}`, { actor: obs });
      expect(refused.statusCode).toBe(404);
    }

    // Only the three who agreed count: three answers, and their six ratings of each other.
    const rounds = await request(`${ws}/observer/checkins`, { actor: obs });
    expect(rounds.statusCode).toBe(200);
    expect(rounds.json().rounds).toEqual([
      expect.objectContaining({
        agreed: 3,
        answered: 3,
        ratings: { yes: 0, partly: 6, no: 0 },
      }),
    ]);

    const decisions = await request(`${ws}/observer/decisions`, { actor: obs });
    expect(decisions.statusCode).toBe(200);
  });

  test('with fewer than three raters who agreed, the ratings are not shown', async () => {
    const people = await team();
    const { owner, ada, ben, obs, ws } = people;
    await setCourse(owner, ws, true);
    for (const person of [ada, ben]) await answerCourse(person, ws, 'yes');
    await setObserver(owner, ws, obs.id, true);
    await ratedRound(people);
    const rounds = (await request(`${ws}/observer/checkins`, { actor: obs })).json().rounds;
    expect(rounds).toEqual([expect.objectContaining({ agreed: 2, answered: 2, ratings: null })]);
  });

  test('no route gives the observer a rating, who rated whom, a note or an answer’s words', async () => {
    const people = await course();
    const { ada, ben, cy, di, eli, obs, workspace, ws } = people;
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
    for (const person of [ada, ben, cy, di, eli]) await read(`${ws}/observer/people/${person.id}`);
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
    // The same, as the observer's own token.
    reads.push(['token: observer', await request(`${ws}/observer/checkins`, { headers: bearer })]);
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
    for (const person of [ada, ben, cy, di, eli]) {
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
      { view: 'record', from: '2026-11-01', to: '2026-11-30' },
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
    // Even an agent whose seat was marked behind the API's back.
    const { ownerDb } = await getHarness();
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
