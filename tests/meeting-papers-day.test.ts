import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { meetingAttendees, meetingPaperReads, meetings, workspaceMembers } from '@robis/database';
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
 * Papers to read on Your day: the meetings someone is asked to in the
 * next week, in every workspace they are in, that carry papers they may
 * open and have not marked as read; soonest first.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type ToRead = {
  meetingId: string;
  workspaceId: string;
  workspaceName: string;
  title: string;
  startsAt: string;
  unread: { documentId: string; title: string; changed: boolean }[];
  total: number;
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (ms: number) => new Date(Date.now() + ms);

async function makeDocument(ws: string, actor: Actor, title: string, extra: object = {}) {
  const made = await request(`${ws}/documents`, {
    method: 'POST',
    actor,
    payload: { title, ...extra },
  });
  expect(made.statusCode).toBe(201);
  return (made.json().document as { id: string }).id;
}

async function schedule(
  ws: string,
  actor: Actor,
  title: string,
  startsAt: Date,
  attendeeIds: string[],
  extra: object = {},
) {
  const made = await request(`${ws}/meetings`, {
    method: 'POST',
    actor,
    payload: { title, startsAt: startsAt.toISOString(), attendeeIds, ...extra },
  });
  expect(made.statusCode).toBe(201);
  return made.json().meeting.id as string;
}

async function setPapers(ws: string, actor: Actor, meetingId: string, documentIds: string[]) {
  const set = await request(`${ws}/meetings/${meetingId}/papers`, {
    method: 'PUT',
    actor,
    payload: { documentIds },
  });
  expect(set.statusCode).toBe(200);
}

async function markRead(ws: string, actor: Actor, meetingId: string, documentId: string) {
  const marked = await request(`${ws}/meetings/${meetingId}/papers/${documentId}/read`, {
    method: 'POST',
    actor,
  });
  expect(marked.statusCode).toBe(204);
}

async function mine(actor: Actor): Promise<ToRead[]> {
  const res = await request('/me/meeting-papers', { actor });
  expect(res.statusCode).toBe(200);
  return res.json().meetings as ToRead[];
}

/** A trust with its owner, Ana asked to its meetings, and three published documents. */
async function trust(name = 'Harbour Trust', ana?: Actor) {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, name);
  const ws = `/workspaces/${workspace.id}`;
  const member = ana ?? (await createActor('Ana'));
  await addMember(owner, workspace.id, member, 'MEMBER');
  const docs = {
    accounts: await makeDocument(ws, owner, 'Accounts'),
    plan: await makeDocument(ws, owner, 'Plan for the year'),
    report: await makeDocument(ws, owner, 'Chair’s report'),
  };
  return { owner, ana: member, workspaceId: workspace.id, ws, docs };
}

describe('papers to read on Your day', () => {
  test('lists an attendee’s unread papers, in order, soonest meeting first', async () => {
    const s = await trust();
    const later = await schedule(s.ws, s.owner, 'Board', at(3 * HOUR), [s.ana.id]);
    const sooner = await schedule(s.ws, s.owner, 'Finance committee', at(HOUR), [s.ana.id]);
    await setPapers(s.ws, s.owner, later, [s.docs.plan, s.docs.accounts]);
    await setPapers(s.ws, s.owner, sooner, [s.docs.report]);

    const listed = await mine(s.ana);
    expect(listed.map((m) => m.title)).toEqual(['Finance committee', 'Board']);
    expect(listed[0]).toMatchObject({
      meetingId: sooner,
      workspaceId: s.workspaceId,
      workspaceName: 'Harbour Trust',
      unread: [{ documentId: s.docs.report, title: 'Chair’s report', changed: false }],
      total: 1,
    });
    expect(listed[1]?.unread.map((p) => p.title)).toEqual(['Plan for the year', 'Accounts']);
    expect(listed[1]?.total).toBe(2);
  });

  test('a paper marked read drops out, and a meeting with all read drops out', async () => {
    const s = await trust();
    const board = await schedule(s.ws, s.owner, 'Board', at(2 * HOUR), [s.ana.id]);
    await setPapers(s.ws, s.owner, board, [s.docs.accounts, s.docs.plan]);

    await markRead(s.ws, s.ana, board, s.docs.accounts);
    const one = await mine(s.ana);
    expect(one[0]?.unread.map((p) => p.documentId)).toEqual([s.docs.plan]);
    expect(one[0]?.total).toBe(2);

    await markRead(s.ws, s.ana, board, s.docs.plan);
    expect(await mine(s.ana)).toEqual([]);
  });

  test('a read paper whose words change comes back, until it is marked read again', async () => {
    const s = await trust();
    const board = await schedule(s.ws, s.owner, 'Board', at(2 * HOUR), [s.ana.id]);
    await setPapers(s.ws, s.owner, board, [s.docs.accounts, s.docs.plan]);
    await markRead(s.ws, s.ana, board, s.docs.accounts);
    await markRead(s.ws, s.ana, board, s.docs.plan);
    expect(await mine(s.ana)).toEqual([]);

    await writeText(s.docs.accounts, 'The accounts, with the auditor’s changes.');
    const back = await mine(s.ana);
    expect(back[0]?.unread).toEqual([
      { documentId: s.docs.accounts, title: 'Accounts', changed: true },
    ]);
    expect(back[0]?.total).toBe(2);

    await markRead(s.ws, s.ana, board, s.docs.accounts);
    expect(await mine(s.ana)).toEqual([]);
  });

  test('a read kept before versions stays read whatever the words', async () => {
    const s = await trust();
    const board = await schedule(s.ws, s.owner, 'Board', at(2 * HOUR), [s.ana.id]);
    await setPapers(s.ws, s.owner, board, [s.docs.accounts]);
    await markRead(s.ws, s.ana, board, s.docs.accounts);
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetingPaperReads)
      .set({ textHash: null })
      .where(eq(meetingPaperReads.meetingId, board));

    await writeText(s.docs.accounts, 'New words.');
    expect(await mine(s.ana)).toEqual([]);
  });

  test('leaves out a meeting over a week ahead, a past one, a called-off one, one declined and one I am not asked to', async () => {
    const s = await trust();
    const far = await schedule(s.ws, s.owner, 'Far off', at(8 * DAY), [s.ana.id]);
    const past = await schedule(s.ws, s.owner, 'Past', at(-3 * HOUR), [s.ana.id]);
    const off = await schedule(s.ws, s.owner, 'Called off', at(HOUR), [s.ana.id]);
    const declined = await schedule(s.ws, s.owner, 'Declined', at(HOUR), [s.ana.id]);
    const notAsked = await schedule(s.ws, s.owner, 'Not asked', at(HOUR), []);
    const kept = await schedule(s.ws, s.owner, 'Kept', at(2 * HOUR), [s.ana.id]);
    for (const id of [far, past, off, declined, notAsked, kept]) {
      await setPapers(s.ws, s.owner, id, [s.docs.accounts]);
    }
    const { ownerDb } = await getHarness();
    await ownerDb.update(meetings).set({ canceledAt: new Date() }).where(eq(meetings.id, off));
    await ownerDb
      .update(meetingAttendees)
      .set({ response: 'no' })
      .where(and(eq(meetingAttendees.meetingId, declined), eq(meetingAttendees.userId, s.ana.id)));

    expect((await mine(s.ana)).map((m) => m.title)).toEqual(['Kept']);
  });

  test('a weekly meeting is listed once, at its next start', async () => {
    const s = await trust();
    const weekly = await schedule(s.ws, s.owner, 'Weekly', at(-3 * DAY), [s.ana.id], {
      repeatCount: 4,
    });
    await setPapers(s.ws, s.owner, weekly, [s.docs.accounts]);

    const listed = await mine(s.ana);
    expect(listed.map((m) => m.meetingId)).toEqual([weekly]);
    const next = new Date(listed[0]?.startsAt ?? 0).getTime();
    expect(Math.abs(next - at(4 * DAY).getTime())).toBeLessThan(2 * HOUR);
  });

  test('a paper on a private board I cannot see is neither listed nor counted', async () => {
    const s = await trust();
    const made = await request(`${s.ws}/projects`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Hush', key: 'HUSH', private: true },
    });
    expect(made.statusCode).toBe(201);
    const hidden = await makeDocument(s.ws, s.owner, 'Legal advice', {
      projectId: made.json().project.id,
    });
    const board = await schedule(s.ws, s.owner, 'Board', at(HOUR), [s.ana.id]);
    await setPapers(s.ws, s.owner, board, [hidden, s.docs.accounts]);

    const listed = await mine(s.ana);
    expect(listed[0]?.unread.map((p) => p.documentId)).toEqual([s.docs.accounts]);
    expect(listed[0]?.total).toBe(1);
    // The owner, on the board, organises it and so is asked: both count.
    const owners = await mine(s.owner);
    expect(owners[0]?.unread.map((p) => p.documentId)).toEqual([hidden, s.docs.accounts]);
    expect(owners[0]?.total).toBe(2);

    // A meeting whose only paper I cannot see is not listed at all.
    await setPapers(s.ws, s.owner, board, [hidden]);
    expect(await mine(s.ana)).toEqual([]);
  });

  test('leaves out a workspace I have left, or where I am a former observer', async () => {
    const first = await trust('Harbour Trust');
    const second = await trust('Allotment Society', first.ana);
    const third = await trust('Choir', first.ana);
    for (const s of [first, second, third]) {
      const id = await schedule(s.ws, s.owner, `${s.ws} board`, at(HOUR), [s.ana.id]);
      await setPapers(s.ws, s.owner, id, [s.docs.accounts]);
    }
    expect((await mine(first.ana)).map((m) => m.workspaceName).sort()).toEqual([
      'Allotment Society',
      'Choir',
      'Harbour Trust',
    ]);

    const removed = await request(`${second.ws}/members/${second.ana.id}`, {
      method: 'DELETE',
      actor: second.owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
    const { ownerDb } = await getHarness();
    // A former observer's seat is always a guest's.
    await ownerDb
      .update(workspaceMembers)
      .set({ role: 'GUEST', observerSince: new Date() })
      .where(
        and(
          eq(workspaceMembers.workspaceId, third.workspaceId),
          eq(workspaceMembers.userId, third.ana.id),
        ),
      );

    expect((await mine(first.ana)).map((m) => m.workspaceName)).toEqual(['Harbour Trust']);
  });

  test('an agent’s token is answered as nobody, and finds no meetings', async () => {
    const s = await trust();
    const board = await schedule(s.ws, s.owner, 'Board', at(HOUR), [s.ana.id]);
    await setPapers(s.ws, s.owner, board, [s.docs.accounts]);
    const created = await request(`${s.ws}/agents`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Triage bot', role: 'MEMBER' },
    });
    expect(created.statusCode).toBe(201);
    const { token } = created.json() as { token: { secret: string } };

    const res = await request('/me/meeting-papers', {
      headers: { authorization: `Bearer ${token.secret}` },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().meetings).toBeUndefined();
  });

  test('someone not signed in is refused', async () => {
    const res = await request('/me/meeting-papers');
    expect(res.statusCode).toBe(401);
  });
});
