import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, meetingAttendees, meetings, notifications } from '@robis/database';
import { and, eq } from 'drizzle-orm';
import { writeText } from './document-confirmations-fixture.ts';
import {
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
 * Telling the people asked that a sent paper changed: whoever may send the
 * papers sees, once they are sent, a paper whose words changed since, and
 * tells the people sending tells who may open it, once for each version of
 * the words; then the mark clears. Nobody else sees the mark, and nobody
 * learns the title of a paper they cannot open.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const HOUR = 3_600_000;
const MEETING = 'Board, 14 January';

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
 * Ana, Ben and Cal asked to it, with two papers with words in them.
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
      title: MEETING,
      startsAt: new Date(Date.now() + 48 * HOUR),
      attendeeIds: [ana.id, ben.id, cal.id],
    },
  });
  expect(made.statusCode).toBe(201);
  const meetingId = made.json().meeting.id as string;
  const accounts = await makeDocument(ws, owner, 'Accounts');
  const plan = await makeDocument(ws, owner, 'Plan for the year');
  await writeText(accounts, 'Income 100, spending 80.');
  await writeText(plan, 'Open a second site.');
  const papers = `${ws}/meetings/${meetingId}/papers`;
  const set = await request(papers, {
    method: 'PUT',
    actor: organiser,
    payload: { documentIds: [accounts, plan] },
  });
  expect(set.statusCode).toBe(200);
  return { ws, meetingId, papers, owner, organiser, ana, ben, cal, accounts, plan };
}

type Board = Awaited<ReturnType<typeof board>>;

const send = (s: Board, actor: Actor) => request(`${s.papers}/send`, { method: 'POST', actor });

const tell = (s: Board, actor: Actor, documentId: string) =>
  request(`${s.papers}/${documentId}/tell-changed`, { method: 'POST', actor });

async function sent(s: Board, actor: Actor = s.organiser) {
  expect((await send(s, actor)).statusCode).toBe(200);
}

/** Each listed paper's changed-since-sent mark, by document, as the viewer sees it. */
async function marks(s: Board, actor: Actor): Promise<Record<string, boolean>> {
  const listed = await request(s.papers, { actor });
  expect(listed.statusCode).toBe(200);
  const papers = listed.json().papers as { documentId: string; changedSinceSent: boolean }[];
  return Object.fromEntries(papers.map((paper) => [paper.documentId, paper.changedSinceSent]));
}

/** The paper-changed notices, by who they went to, each with the meeting and the paper named. */
async function toldOf(s: Board) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ userId: notifications.userId, payload: notifications.payload })
    .from(notifications)
    .where(and(eq(notifications.kind, 'meeting'), eq(notifications.entityId, s.meetingId)));
  const names = new Map(
    [s.owner, s.organiser, s.ana, s.ben, s.cal].map((actor) => [actor.id, actor.name]),
  );
  return rows
    .map((row) => ({ userId: row.userId, payload: JSON.parse(row.payload) }))
    .filter((row) => row.payload.change === 'paper_changed')
    .map((row) => ({
      to: names.get(row.userId) ?? row.userId,
      meeting: row.payload.title as string,
      paper: row.payload.body as string,
    }))
    .sort((a, b) => a.to.localeCompare(b.to));
}

async function decline(s: Board, actor: Actor) {
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(meetingAttendees)
    .set({ response: 'no' })
    .where(and(eq(meetingAttendees.meetingId, s.meetingId), eq(meetingAttendees.userId, actor.id)));
}

describe('the changed since sent mark', () => {
  test('shows only after sending, only to whoever may send, and only once the words change', async () => {
    const s = await board();
    await writeText(s.accounts, 'Income 100, spending 95.');
    // Not sent yet: nothing to be changed since.
    expect(await marks(s, s.organiser)).toEqual({ [s.accounts]: false, [s.plan]: false });

    await sent(s);
    expect(await marks(s, s.organiser)).toEqual({ [s.accounts]: false, [s.plan]: false });

    await writeText(s.accounts, 'Income 100, spending 99.');
    expect(await marks(s, s.organiser)).toEqual({ [s.accounts]: true, [s.plan]: false });
    expect(await marks(s, s.owner)).toEqual({ [s.accounts]: true, [s.plan]: false });
    // Someone asked who may not send them never sees it.
    expect(await marks(s, s.ana)).toEqual({ [s.accounts]: false, [s.plan]: false });
  });

  test('words as sent: no mark, and telling is refused', async () => {
    const s = await board();
    await sent(s);
    const refused = await tell(s, s.organiser, s.accounts);
    expect([refused.statusCode, refused.json().error]).toEqual([409, 'paper_not_changed']);
    expect(await toldOf(s)).toEqual([]);
  });

  test('refused before the papers were sent', async () => {
    const s = await board();
    await writeText(s.accounts, 'Income 100, spending 95.');
    const refused = await tell(s, s.organiser, s.accounts);
    expect([refused.statusCode, refused.json().error]).toEqual([409, 'papers_not_sent']);
  });

  test('a paper added after sending has no mark, and telling of it is refused', async () => {
    const s = await board();
    await sent(s);
    const late = await makeDocument(s.ws, s.owner, 'Late report');
    await writeText(late, 'First words.');
    const set = await request(s.papers, {
      method: 'PUT',
      actor: s.organiser,
      payload: { documentIds: [s.accounts, s.plan, late] },
    });
    expect(set.statusCode).toBe(200);
    await writeText(late, 'Second words.');
    expect((await marks(s, s.organiser))[late]).toBe(false);
    const refused = await tell(s, s.organiser, late);
    expect([refused.statusCode, refused.json().error]).toEqual([409, 'paper_not_changed']);
  });
});

describe('telling people it changed', () => {
  test('tells each person asked once, naming the meeting and the paper, then the mark clears', async () => {
    const s = await board();
    await decline(s, s.cal);
    await sent(s);
    await writeText(s.accounts, 'Income 100, spending 95.');

    const told = await tell(s, s.organiser, s.accounts);
    expect(told.statusCode).toBe(200);
    expect(told.json().told).toBe(2);
    expect(await toldOf(s)).toEqual([
      { to: 'Ana', meeting: MEETING, paper: 'Accounts' },
      { to: 'Ben', meeting: MEETING, paper: 'Accounts' },
    ]);
    expect(await marks(s, s.organiser)).toEqual({ [s.accounts]: false, [s.plan]: false });

    const again = await tell(s, s.organiser, s.accounts);
    expect([again.statusCode, again.json().error]).toEqual([409, 'paper_not_changed']);
    expect(await toldOf(s)).toHaveLength(2);

    const inbox = await request('/notifications', { actor: s.ana });
    expect(inbox.json().notifications[0]).toMatchObject({
      kind: 'meeting',
      actorName: 'Organiser',
      payload: {
        meetingId: s.meetingId,
        title: MEETING,
        body: 'Accounts',
        change: 'paper_changed',
      },
    });
  });

  test('words changed again: the mark comes back and a new tell goes out', async () => {
    const s = await board();
    await sent(s);
    await writeText(s.accounts, 'Income 100, spending 95.');
    expect((await tell(s, s.organiser, s.accounts)).statusCode).toBe(200);

    await writeText(s.accounts, 'Income 120, spending 95.');
    expect((await marks(s, s.organiser))[s.accounts]).toBe(true);
    // Told by the owner this time: the organiser, asked too, hears of it as well.
    const second = await tell(s, s.owner, s.accounts);
    expect(second.statusCode).toBe(200);
    expect(second.json().told).toBe(4);
    const told = await toldOf(s);
    expect(told.filter((one) => one.to === 'Ana')).toHaveLength(2);
    expect(told).toHaveLength(7);
  });

  test('is on the trail with the meeting and a count, never the paper’s title or words', async () => {
    const s = await board();
    await sent(s);
    await writeText(s.accounts, 'Income 100, spending 95.');
    expect((await tell(s, s.organiser, s.accounts)).statusCode).toBe(200);
    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ actorId: auditEvents.actorId, payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.entityId, s.meetingId),
          eq(auditEvents.eventType, 'meeting.paper_change_told'),
        ),
      );
    expect(trail).toHaveLength(1);
    expect(trail[0]?.actorId).toBe(s.organiser.id);
    const payload = String(trail[0]?.payload);
    expect(JSON.parse(payload)).toEqual({ title: MEETING, told: 3 });
    expect(payload).not.toContain('Accounts');
    expect(payload).not.toContain('spending');
  });
});

describe('who is told', () => {
  test('only the people asked who may open the paper', async () => {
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
    await writeText(legal, 'Settle the claim.');
    await request(s.papers, {
      method: 'PUT',
      actor: s.owner,
      payload: { documentIds: [s.accounts, legal] },
    });
    await sent(s, s.owner);
    await writeText(legal, 'Do not settle the claim.');

    // The organiser is not on the private board: no mark, and no such paper for them.
    expect((await marks(s, s.organiser))[legal]).toBeUndefined();
    expect((await tell(s, s.organiser, legal)).statusCode).toBe(404);

    expect((await marks(s, s.owner))[legal]).toBe(true);
    // Ana alone is on the board: Ben, Cal and the organiser, all asked, hear nothing.
    const told = await tell(s, s.owner, legal);
    expect(told.json().told).toBe(1);
    expect(await toldOf(s)).toEqual([{ to: 'Ana', meeting: MEETING, paper: 'Legal advice' }]);
  });

  test('nobody to tell: refused, and the paper still shows as changed', async () => {
    const s = await board();
    await sent(s);
    for (const one of [s.ana, s.ben, s.cal]) await decline(s, one);
    await writeText(s.accounts, 'Income 100, spending 95.');
    const none = await tell(s, s.organiser, s.accounts);
    expect([none.statusCode, none.json().error]).toEqual([409, 'no_recipients']);
    expect((await marks(s, s.organiser))[s.accounts]).toBe(true);
    expect(await toldOf(s)).toEqual([]);
  });

  test('never for a meeting called off or already started', async () => {
    const s = await board();
    await sent(s);
    await writeText(s.accounts, 'Income 100, spending 95.');
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetings)
      .set({ canceledAt: new Date() })
      .where(eq(meetings.id, s.meetingId));
    const off = await tell(s, s.organiser, s.accounts);
    expect([off.statusCode, off.json().error]).toEqual([409, 'meeting_canceled']);

    await ownerDb
      .update(meetings)
      .set({ canceledAt: null, startsAt: new Date(Date.now() - HOUR) })
      .where(eq(meetings.id, s.meetingId));
    const started = await tell(s, s.organiser, s.accounts);
    expect([started.statusCode, started.json().error]).toEqual([409, 'meeting_started']);
    expect(await toldOf(s)).toEqual([]);
  });
});

describe('who may tell', () => {
  test('not a member who may not send the papers, nor a stranger, nor for a paper not on it', async () => {
    const s = await board();
    await sent(s);
    await writeText(s.accounts, 'Income 100, spending 95.');
    expect((await tell(s, s.ana, s.accounts)).statusCode).toBe(403);
    const stranger = await createActor('Stranger');
    expect((await tell(s, stranger, s.accounts)).statusCode).toBe(404);

    const elsewhere = await makeDocument(s.ws, s.owner, 'Not a paper');
    expect((await tell(s, s.organiser, elsewhere)).statusCode).toBe(404);
    expect((await tell(s, s.organiser, 'not-a-uuid')).statusCode).toBe(404);
    expect(await toldOf(s)).toEqual([]);
    expect((await marks(s, s.organiser))[s.accounts]).toBe(true);
  });
});
