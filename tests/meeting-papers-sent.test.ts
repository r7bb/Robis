import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, meetingAttendees, meetings, notifications } from '@robis/database';
import { REALTIME_CHANNEL, type ServerEvent } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import postgres from 'postgres';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
  TEST_URL,
} from './harness.ts';

/**
 * Sending a meeting's papers: its organiser or an admin, as a person,
 * tells everyone asked who has not declined and is still in the workspace
 * that the papers are ready, each with how many they may open; nobody who
 * may open none. Once a day, and never for a meeting called off or
 * started. Recorded on the trail, and open cards hear of it.
 */

let listener: postgres.Sql;
const heard: ServerEvent[] = [];

beforeAll(async () => {
  listener = postgres(TEST_URL, { max: 1, prepare: false, onnotice: () => {} });
  await listener.listen(REALTIME_CHANNEL, (payload) => {
    heard.push((JSON.parse(payload) as { event: ServerEvent }).event);
  });
});
beforeEach(async () => {
  await resetDatabase();
  heard.length = 0;
});
afterAll(async () => {
  await listener.end({ timeout: 5 });
  await closeHarness();
});

const HOUR = 3_600_000;

async function makeDocument(ws: string, actor: Actor, title: string, extra: object = {}) {
  const made = await request(`${ws}/documents`, {
    method: 'POST',
    actor,
    payload: { title, ...extra },
  });
  expect(made.statusCode).toBe(201);
  return (made.json().document as { id: string }).id;
}

/**
 * A board: its owner (an admin, not asked), the meeting's organiser, and
 * Ana, Ben and Cal asked to it, with two papers on it.
 */
async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  const ws = `/workspaces/${workspace.id}`;
  const organiser = await createActor('Organiser');
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const cal = await createActor('Cal');
  for (const member of [organiser, ana, ben, cal]) {
    await addMember(owner, workspace.id, member, 'MEMBER');
  }
  const made = await request(`${ws}/meetings`, {
    method: 'POST',
    actor: organiser,
    payload: {
      title: 'Board, 14 January',
      startsAt: new Date(Date.now() + 48 * HOUR),
      attendeeIds: [ana.id, ben.id, cal.id],
    },
  });
  expect(made.statusCode).toBe(201);
  const meetingId = made.json().meeting.id as string;
  const docs = {
    accounts: await makeDocument(ws, owner, 'Accounts'),
    plan: await makeDocument(ws, owner, 'Plan for the year'),
  };
  const papers = `${ws}/meetings/${meetingId}/papers`;
  const set = await request(papers, {
    method: 'PUT',
    actor: organiser,
    payload: { documentIds: [docs.accounts, docs.plan] },
  });
  expect(set.statusCode).toBe(200);
  return {
    workspaceId: workspace.id,
    ws,
    papers,
    meetingId,
    owner,
    organiser,
    ana,
    ben,
    cal,
    docs,
  };
}

type Board = Awaited<ReturnType<typeof board>>;

const send = (s: Board, actor: Actor) => request(`${s.papers}/send`, { method: 'POST', actor });

/** The papers-sent notices, by who they went to, with how many papers each. */
async function told(s: Board): Promise<Record<string, number>> {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ userId: notifications.userId, payload: notifications.payload })
    .from(notifications)
    .where(and(eq(notifications.kind, 'meeting'), eq(notifications.entityId, s.meetingId)));
  const names = new Map(
    [s.owner, s.organiser, s.ana, s.ben, s.cal].map((actor) => [actor.id, actor.name]),
  );
  return Object.fromEntries(
    rows
      .map((row) => ({ userId: row.userId, payload: JSON.parse(row.payload) }))
      .filter((row) => row.payload.change === 'papers_sent')
      .map((row) => [names.get(row.userId) ?? row.userId, row.payload.papers as number]),
  );
}

async function decline(s: Board, actor: Actor) {
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(meetingAttendees)
    .set({ response: 'no' })
    .where(and(eq(meetingAttendees.meetingId, s.meetingId), eq(meetingAttendees.userId, actor.id)));
}

async function sentAgo(s: Board, hours: number) {
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(meetings)
    .set({ papersSentAt: new Date(Date.now() - hours * HOUR) })
    .where(eq(meetings.id, s.meetingId));
}

describe('sending the papers', () => {
  test('tells everyone asked who has not declined, with how many they may read, not the sender', async () => {
    const s = await board();
    await decline(s, s.cal);
    const before = await request(s.papers, { actor: s.organiser });
    expect(before.json()).toMatchObject({ canSend: true, papersSentAt: null });

    const sent = await send(s, s.organiser);
    expect(sent.statusCode).toBe(200);
    expect(sent.json().told).toBe(2);
    expect(await told(s)).toEqual({ Ana: 2, Ben: 2 });

    const inbox = await request('/notifications', { actor: s.ana });
    const notice = inbox.json().notifications[0];
    expect(notice).toMatchObject({
      kind: 'meeting',
      actorName: 'Organiser',
      payload: { meetingId: s.meetingId, title: 'Board, 14 January', change: 'papers_sent' },
    });
    expect(notice.payload.papers).toBe(2);

    const after = await request(s.papers, { actor: s.ana });
    expect(after.json()).toMatchObject({ canSend: false, canEdit: false });
    expect(after.json().papersSentAt).toBe(sent.json().papersSentAt);
  });

  test('counts only the papers each may open, and tells nobody who may open none', async () => {
    const s = await board();
    const hush = await request(`${s.ws}/projects`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Hush', key: 'HUSH', private: true },
    });
    expect(hush.statusCode).toBe(201);
    const projectId = hush.json().project.id as string;
    const joined = await request(`${s.ws}/projects/${projectId}/people`, {
      method: 'POST',
      actor: s.owner,
      payload: { userId: s.ana.id },
    });
    expect(joined.statusCode).toBeLessThan(300);
    const legal = await makeDocument(s.ws, s.owner, 'Legal advice', { projectId });
    const secret = await makeDocument(s.ws, s.owner, 'Salaries', { projectId });
    // Ana is on the private board; Ben and Cal are not, nor is the organiser.
    await request(s.papers, {
      method: 'PUT',
      actor: s.owner,
      payload: { documentIds: [s.docs.accounts, legal] },
    });
    expect((await send(s, s.owner)).json().told).toBe(4);
    expect(await told(s)).toEqual({ Organiser: 1, Ana: 2, Ben: 1, Cal: 1 });

    // Only private papers: those who may open none hear nothing.
    const other = await request(`${s.ws}/meetings`, {
      method: 'POST',
      actor: s.owner,
      payload: {
        title: 'Pay review',
        startsAt: new Date(Date.now() + 48 * HOUR),
        attendeeIds: [s.ana.id, s.ben.id],
      },
    });
    const otherPapers = `${s.ws}/meetings/${other.json().meeting.id}/papers`;
    await request(otherPapers, {
      method: 'PUT',
      actor: s.owner,
      payload: { documentIds: [secret] },
    });
    const sent = await request(`${otherPapers}/send`, { method: 'POST', actor: s.owner });
    expect(sent.statusCode).toBe(200);
    expect(sent.json().told).toBe(1);
  });

  test('leaves out someone who has left the workspace', async () => {
    const s = await board();
    const removed = await request(`${s.ws}/members/${s.ben.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
    await send(s, s.organiser);
    expect(await told(s)).toEqual({ Ana: 2, Cal: 2 });
  });

  test('goes by email as each reader’s meeting settings say', async () => {
    const s = await board();
    const off = await request('/me/notification-settings', {
      method: 'PUT',
      actor: s.ben,
      payload: { kind: 'meeting', channel: 'email', enabled: false },
    });
    expect(off.statusCode).toBeLessThan(300);
    await send(s, s.organiser);
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select({ userId: notifications.userId, emailDue: notifications.emailDue })
      .from(notifications)
      .where(eq(notifications.entityId, s.meetingId));
    const due = new Map(rows.map((row) => [row.userId, row.emailDue]));
    expect(due.get(s.ana.id)).toBe('digest');
    expect(due.get(s.ben.id)).toBeNull();
  });

  test('is on the trail with the meeting and how many were told, and open cards hear of it', async () => {
    const s = await board();
    heard.length = 0;
    await send(s, s.organiser);
    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ actorId: auditEvents.actorId, payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.entityId, s.meetingId),
          eq(auditEvents.eventType, 'meeting.papers_sent'),
        ),
      );
    expect(trail).toHaveLength(1);
    expect(trail[0]?.actorId).toBe(s.organiser.id);
    expect(JSON.parse(String(trail[0]?.payload))).toEqual({ title: 'Board, 14 January', told: 3 });
    for (let tries = 0; tries < 40 && !heard.some((e) => e.type === 'meeting.changed'); tries++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(heard.map((event) => event.type)).toContain('meeting.changed');
  });
});

describe('once a day, and only before the meeting', () => {
  test('again within the day is refused; a day on, they go again and everyone hears again', async () => {
    const s = await board();
    expect((await send(s, s.organiser)).statusCode).toBe(200);
    const again = await send(s, s.organiser);
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('papers_sent_recently');

    await sentAgo(s, 23);
    expect((await send(s, s.owner)).statusCode).toBe(409);
    await sentAgo(s, 25);
    const later = await send(s, s.owner);
    expect(later.statusCode).toBe(200);
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select({ userId: notifications.userId })
      .from(notifications)
      .where(and(eq(notifications.entityId, s.meetingId), eq(notifications.userId, s.ana.id)));
    expect(rows).toHaveLength(2);
  });

  test('never for a meeting called off or already started, nor one with no papers', async () => {
    const s = await board();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetings)
      .set({ startsAt: new Date(Date.now() - HOUR) })
      .where(eq(meetings.id, s.meetingId));
    const started = await send(s, s.organiser);
    expect([started.statusCode, started.json().error]).toEqual([409, 'meeting_started']);

    await ownerDb
      .update(meetings)
      .set({ startsAt: new Date(Date.now() + 48 * HOUR), canceledAt: new Date() })
      .where(eq(meetings.id, s.meetingId));
    const off = await send(s, s.organiser);
    expect([off.statusCode, off.json().error]).toEqual([409, 'meeting_canceled']);

    await ownerDb.update(meetings).set({ canceledAt: null }).where(eq(meetings.id, s.meetingId));
    await request(s.papers, { method: 'PUT', actor: s.organiser, payload: { documentIds: [] } });
    const none = await send(s, s.organiser);
    expect([none.statusCode, none.json().error]).toEqual([409, 'no_papers']);
    expect(await told(s)).toEqual({});
  });
});

describe('with nobody to tell', () => {
  test('is refused and does not start the day’s wait, so it goes once someone may hear', async () => {
    const s = await board();
    for (const one of [s.ana, s.ben, s.cal]) await decline(s, one);
    const none = await send(s, s.organiser);
    expect([none.statusCode, none.json().error]).toEqual([409, 'no_recipients']);
    const listed = await request(s.papers, { actor: s.organiser });
    expect(listed.json().papersSentAt).toBeNull();

    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetingAttendees)
      .set({ response: 'yes' })
      .where(
        and(eq(meetingAttendees.meetingId, s.meetingId), eq(meetingAttendees.userId, s.ana.id)),
      );
    const sent = await send(s, s.organiser);
    expect([sent.statusCode, sent.json().told]).toEqual([200, 1]);
  });

  test('counts everyone it was for, even someone who turned meeting notices off', async () => {
    const s = await board();
    for (const channel of ['in_app', 'email', 'push']) {
      const off = await request('/me/notification-settings', {
        method: 'PUT',
        actor: s.ben,
        payload: { kind: 'meeting', channel, enabled: false },
      });
      expect(off.statusCode).toBe(200);
    }
    const sent = await send(s, s.organiser);
    expect(sent.statusCode).toBe(200);
    expect(sent.json().told).toBe(3);
    expect(Object.keys(await told(s)).sort()).toEqual(['Ana', 'Cal']);
  });
});

describe('a weekly meeting', () => {
  test('sends after its first week and until its last week starts', async () => {
    const s = await board();
    const { ownerDb } = await getHarness();
    // Begun a week and an hour ago, three weeks in all: two still to come.
    const firstWeek = new Date(Date.now() - 7 * 24 * HOUR - HOUR);
    await ownerDb
      .update(meetings)
      .set({ startsAt: firstWeek, repeatCount: 3 })
      .where(eq(meetings.id, s.meetingId));
    const listed = await request(s.papers, { actor: s.organiser });
    expect(Date.parse(listed.json().meeting.lastStartsAt)).toBeGreaterThan(Date.now());
    expect((await send(s, s.organiser)).statusCode).toBe(200);

    // Two weeks in all: the last began an hour ago.
    await ownerDb
      .update(meetings)
      .set({ repeatCount: 2, papersSentAt: null })
      .where(eq(meetings.id, s.meetingId));
    const over = await send(s, s.organiser);
    expect([over.statusCode, over.json().error]).toEqual([409, 'meeting_started']);
  });
});

describe('who may send them', () => {
  test('not a member who is not the organiser, nor an agent, nor a stranger', async () => {
    const s = await board();
    expect((await send(s, s.ana)).statusCode).toBe(403);

    // An agent that organises a meeting may set its papers, but never sends them.
    const made = await request(`${s.ws}/agents`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Clerk', role: 'MEMBER' },
    });
    expect(made.statusCode).toBe(201);
    const agent = { authorization: `Bearer ${made.json().token.secret as string}` };
    const its = await request(`${s.ws}/meetings`, {
      method: 'POST',
      headers: agent,
      payload: {
        title: 'Clerk’s meeting',
        startsAt: new Date(Date.now() + 48 * HOUR),
        attendeeIds: [s.ana.id],
      },
    });
    expect(its.statusCode).toBe(201);
    const itsPapers = `${s.ws}/meetings/${its.json().meeting.id}/papers`;
    const set = await request(itsPapers, {
      method: 'PUT',
      headers: agent,
      payload: { documentIds: [s.docs.accounts] },
    });
    expect(set.json()).toMatchObject({ canEdit: true, canSend: false });
    const byAgent = await request(`${itsPapers}/send`, { method: 'POST', headers: agent });
    expect(byAgent.statusCode).toBe(403);

    const stranger = await createActor('Stranger');
    expect((await send(s, stranger)).statusCode).toBe(404);
    expect(await told(s)).toEqual({});
  });
});
