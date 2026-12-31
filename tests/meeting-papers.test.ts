import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, meetingPaperReads, meetings, workspaceMembers } from '@robis/database';
import { MEETING_PAPERS_MAX } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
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
 * A meeting's papers (a board pack): the documents to read before it, in
 * order. Its organiser or an admin sets them; everyone who reads the
 * meeting reads the papers they may open and marks them as read for
 * themselves. The count of readers is of people in the workspace today.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Paper = {
  documentId: string;
  title: string;
  position: number;
  readByMe: boolean;
  readCount: number;
  addedByName: string | null;
};
type Papers = {
  meeting: {
    title: string;
    agenda: string | null;
    startsAt: string;
    durationMinutes: number;
    canceled: boolean;
  };
  papers: Paper[];
  attendeeCount: number;
  canEdit: boolean;
};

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
 * A board: its owner, the meeting's organiser, two members asked to it, a
 * guest, and three published documents.
 */
async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  const ws = `/workspaces/${workspace.id}`;
  const organiser = await createActor('Organiser');
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const guest = await createActor('Guest');
  for (const member of [organiser, ana, ben]) {
    await addMember(owner, workspace.id, member, 'MEMBER');
  }
  await addMember(owner, workspace.id, guest, 'GUEST');
  const made = await request(`${ws}/meetings`, {
    method: 'POST',
    actor: organiser,
    payload: {
      title: 'Board, 14 January',
      startsAt: new Date(Date.now() + 3_600_000),
      attendeeIds: [ana.id, ben.id],
    },
  });
  expect(made.statusCode).toBe(201);
  const meetingId = made.json().meeting.id as string;
  const docs = {
    accounts: await makeDocument(ws, owner, 'Accounts'),
    plan: await makeDocument(ws, owner, 'Plan for the year'),
    report: await makeDocument(ws, owner, 'Chair’s report'),
  };
  return {
    workspaceId: workspace.id,
    ws,
    papers: `${ws}/meetings/${meetingId}/papers`,
    meetingId,
    owner,
    organiser,
    ana,
    ben,
    guest,
    docs,
  };
}

type Board = Awaited<ReturnType<typeof board>>;

const setPapers = (s: Board, actor: Actor, documentIds: string[]) =>
  request(s.papers, { method: 'PUT', actor, payload: { documentIds } });

async function listed(s: Board, actor: Actor): Promise<Papers> {
  const read = await request(s.papers, { actor });
  expect(read.statusCode).toBe(200);
  return read.json() as Papers;
}

const mark = (s: Board, actor: Actor, documentId: string, method: 'POST' | 'DELETE' = 'POST') =>
  request(`${s.papers}/${documentId}/read`, { method, actor });

describe('setting a meeting’s papers', () => {
  test('the organiser sets them in order, recorded on the trail, and anyone in it reads them', async () => {
    const s = await board();
    const set = await setPapers(s, s.organiser, [s.docs.report, s.docs.accounts]);
    expect(set.statusCode).toBe(200);
    expect(set.json()).toMatchObject({
      canEdit: true,
      attendeeCount: 3,
      papers: [
        { documentId: s.docs.report, title: 'Chair’s report', position: 0, readCount: 0 },
        { documentId: s.docs.accounts, title: 'Accounts', position: 1, readByMe: false },
      ],
    });
    expect(set.json().papers[0].addedByName).toBe('Organiser');

    const asAna = await listed(s, s.ana);
    expect(asAna.canEdit).toBe(false);
    expect(asAna.papers.map((p) => p.title)).toEqual(['Chair’s report', 'Accounts']);
    const asGuest = await listed(s, s.guest);
    expect(asGuest.papers).toHaveLength(2);

    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.entityId, s.meetingId), eq(auditEvents.eventType, 'meeting.papers_set')),
      );
    expect(trail.map((row) => JSON.parse(String(row.payload)))).toEqual([
      { title: 'Board, 14 January', count: 2, added: 2, removed: 0 },
    ]);
  });

  test('an admin may set them; a member or guest who does not organise it may not', async () => {
    const s = await board();
    expect((await setPapers(s, s.owner, [s.docs.plan])).statusCode).toBe(200);
    for (const outsider of [s.ana, s.guest]) {
      const refused = await setPapers(s, outsider, [s.docs.accounts]);
      expect(refused.statusCode).toBe(403);
    }
    expect((await listed(s, s.ana)).papers.map((p) => p.documentId)).toEqual([s.docs.plan]);
  });

  test('a draft is refused, the editor’s own as well as someone else’s', async () => {
    const s = await board();
    const mine = await makeDocument(s.ws, s.organiser, 'My notes', { draft: true });
    const theirs = await makeDocument(s.ws, s.ana, 'Ana’s notes', { draft: true });
    const own = await setPapers(s, s.organiser, [s.docs.plan, mine]);
    expect(own.statusCode).toBe(400);
    expect(own.json().error).toBe('paper_is_draft');
    const other = await setPapers(s, s.organiser, [theirs]);
    expect(other.statusCode).toBe(400);
    expect(other.json().error).toBe('paper_not_found');
    expect((await listed(s, s.organiser)).papers).toEqual([]);
  });

  test('a document of another workspace is refused', async () => {
    const s = await board();
    const elsewhere = await createWorkspace(s.organiser, 'Elsewhere');
    const stray = await makeDocument(`/workspaces/${elsewhere.id}`, s.organiser, 'Stray');
    const refused = await setPapers(s, s.organiser, [s.docs.plan, stray]);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('paper_not_found');
  });

  test(`more than ${MEETING_PAPERS_MAX} papers, or one named twice, are refused`, async () => {
    const s = await board();
    const many = Array.from({ length: MEETING_PAPERS_MAX + 1 }, () => crypto.randomUUID());
    const tooMany = await setPapers(s, s.organiser, many);
    expect(tooMany.statusCode).toBe(400);
    expect(tooMany.json().error).toBe('validation_failed');
    const twice = await setPapers(s, s.organiser, [s.docs.plan, s.docs.plan]);
    expect(twice.statusCode).toBe(400);
  });

  test('a meeting of another workspace, or none, is not found', async () => {
    const s = await board();
    const elsewhere = await createWorkspace(s.organiser, 'Elsewhere');
    const wrong = `/workspaces/${elsewhere.id}/meetings/${s.meetingId}/papers`;
    expect((await request(wrong, { actor: s.organiser })).statusCode).toBe(404);
    const none = `${s.ws}/meetings/not-a-meeting/papers`;
    expect((await request(none, { actor: s.organiser })).statusCode).toBe(404);
  });
});

describe('what each reader sees', () => {
  test('opens with the meeting itself, for its pack', async () => {
    const s = await board();
    const asAna = await listed(s, s.ana);
    expect(asAna.meeting).toMatchObject({
      title: 'Board, 14 January',
      agenda: null,
      canceled: false,
    });
    expect(Number.isNaN(Date.parse(asAna.meeting.startsAt))).toBe(false);
    expect(asAna.meeting.durationMinutes).toBeGreaterThan(0);

    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetings)
      .set({ canceledAt: new Date() })
      .where(eq(meetings.id, s.meetingId));
    expect((await listed(s, s.ana)).meeting.canceled).toBe(true);
  });

  test('a paper on a private board shows only to its people, and an outsider’s save keeps it', async () => {
    const s = await board();
    const made = await request(`${s.ws}/projects`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Hush', key: 'HUSH', private: true },
    });
    expect(made.statusCode).toBe(201);
    const hidden = await makeDocument(s.ws, s.owner, 'Legal advice', {
      projectId: made.json().project.id,
    });
    expect((await setPapers(s, s.owner, [hidden, s.docs.accounts])).statusCode).toBe(200);

    expect((await listed(s, s.organiser)).papers.map((p) => p.documentId)).toEqual([
      s.docs.accounts,
    ]);
    expect((await mark(s, s.ana, hidden)).statusCode).toBe(404);

    // The organiser cannot see it, and so cannot take it off by leaving it out.
    const saved = await setPapers(s, s.organiser, [s.docs.plan]);
    expect(saved.statusCode).toBe(200);
    expect(saved.json().papers.map((p: Paper) => p.documentId)).toEqual([s.docs.plan]);
    expect((await listed(s, s.owner)).papers.map((p) => p.documentId)).toEqual([
      s.docs.plan,
      hidden,
    ]);
    // Nor add it by naming it.
    const named = await setPapers(s, s.organiser, [s.docs.plan, hidden]);
    expect(named.json().error).toBe('paper_not_found');
  });
});

describe('marking a paper as read', () => {
  test('is your own, and marking or unmarking twice changes nothing', async () => {
    const s = await board();
    await setPapers(s, s.organiser, [s.docs.accounts]);
    expect((await mark(s, s.ana, s.docs.accounts)).statusCode).toBe(204);
    expect((await mark(s, s.ana, s.docs.accounts)).statusCode).toBe(204);
    expect((await listed(s, s.ana)).papers[0]).toMatchObject({ readByMe: true, readCount: 1 });
    expect((await listed(s, s.ben)).papers[0]).toMatchObject({ readByMe: false, readCount: 1 });

    expect((await mark(s, s.ana, s.docs.accounts, 'DELETE')).statusCode).toBe(204);
    expect((await mark(s, s.ana, s.docs.accounts, 'DELETE')).statusCode).toBe(204);
    expect((await listed(s, s.ana)).papers[0]).toMatchObject({ readByMe: false, readCount: 0 });
  });

  test('a document that is not a paper of the meeting is not found', async () => {
    const s = await board();
    await setPapers(s, s.organiser, [s.docs.accounts]);
    expect((await mark(s, s.ana, s.docs.plan)).statusCode).toBe(404);
    expect((await mark(s, s.ana, 'not-a-document')).statusCode).toBe(404);
  });

  test('counts only people in the workspace today: not a leaver, nor a former observer', async () => {
    const s = await board();
    await setPapers(s, s.organiser, [s.docs.accounts]);
    for (const reader of [s.ana, s.ben, s.guest, s.organiser]) {
      expect((await mark(s, reader, s.docs.accounts)).statusCode).toBe(204);
    }
    expect((await listed(s, s.owner)).papers[0]?.readCount).toBe(4);

    const removed = await request(`${s.ws}/members/${s.ana.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
    // A seat still marked as a former course's observer counts as no member.
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(workspaceMembers)
      .set({ observerSince: new Date() })
      .where(
        and(
          eq(workspaceMembers.workspaceId, s.workspaceId),
          eq(workspaceMembers.userId, s.guest.id),
        ),
      );

    const now = await listed(s, s.owner);
    expect(now.papers[0]?.readCount).toBe(2);
    // Ana was asked, and has left: the organiser and Ben are still asked.
    expect(now.attendeeCount).toBe(2);
  });

  test('taking a paper off the meeting clears its reads; one kept keeps them', async () => {
    const s = await board();
    await setPapers(s, s.organiser, [s.docs.accounts, s.docs.plan]);
    await mark(s, s.ana, s.docs.accounts);
    await mark(s, s.ana, s.docs.plan);

    const reordered = await setPapers(s, s.organiser, [s.docs.report, s.docs.plan]);
    expect(reordered.json().papers.map((p: Paper) => [p.title, p.readCount])).toEqual([
      ['Chair’s report', 0],
      ['Plan for the year', 1],
    ]);
    const { ownerDb } = await getHarness();
    const reads = await ownerDb
      .select({ documentId: meetingPaperReads.documentId })
      .from(meetingPaperReads)
      .where(eq(meetingPaperReads.meetingId, s.meetingId));
    expect(reads.map((row) => row.documentId)).toEqual([s.docs.plan]);

    // Put back, it starts unread.
    const back = await setPapers(s, s.organiser, [s.docs.accounts, s.docs.plan]);
    expect(back.json().papers[0]).toMatchObject({ documentId: s.docs.accounts, readCount: 0 });
  });
});
