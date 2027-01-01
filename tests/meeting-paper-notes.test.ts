import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import {
  auditEvents,
  documents,
  meetingPaperNotes,
  meetings,
  WORKSPACE_EXPORT_JOB,
} from '@robis/database';
import { PAPER_NOTE_MAX, REALTIME_CHANNEL, type ServerEvent } from '@robis/shared';
import { localDiskStorage, readZip } from '@robis/storage';
import { eq, sql } from 'drizzle-orm';
import postgres from 'postgres';
import {
  ACTOR_PASSWORD,
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  MEDIA_ROOT,
  refusal,
  request,
  resetDatabase,
  TEST_URL,
} from './harness.ts';

/**
 * Your own notes on a meeting's papers: written and read only by you,
 * on a paper you may open. Nobody else reads them, not an admin and not
 * the owner, in any list, export or trail; leaving the workspace, the
 * paper going, or your account going takes them with it.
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

/** Wait until an event has been heard, up to two seconds. */
async function hearOne(): Promise<void> {
  for (let tries = 0; tries < 40 && heard.length === 0; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const quiet = { error() {} };
const SECRET = 'Ask about the cash forecast on page 3';

type Paper = { documentId: string; title: string; myNote: string | null };

async function makeDocument(ws: string, actor: Actor, title: string, extra: object = {}) {
  const made = await request(`${ws}/documents`, {
    method: 'POST',
    actor,
    payload: { title, ...extra },
  });
  expect(made.statusCode).toBe(201);
  return (made.json().document as { id: string }).id;
}

/** A board: its owner, an admin, the organiser, two members, a guest, and two papers on a meeting. */
async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  const ws = `/workspaces/${workspace.id}`;
  const admin = await createActor('Ada');
  const organiser = await createActor('Organiser');
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const guest = await createActor('Guest');
  await addMember(owner, workspace.id, admin, 'ADMIN');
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
    admin,
    organiser,
    ana,
    ben,
    guest,
    docs,
  };
}

type Board = Awaited<ReturnType<typeof board>>;

const write = (s: Board, actor: Actor, documentId: string, text: string) =>
  request(`${s.papers}/${documentId}/note`, { method: 'PUT', actor, payload: { text } });

async function notesSeen(s: Board, actor: Actor) {
  const got = await request(s.papers, { actor });
  expect(got.statusCode).toBe(200);
  return Object.fromEntries(
    (got.json().papers as Paper[]).map((paper) => [paper.title, paper.myNote]),
  );
}

async function storedNotes(workspaceId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({
      userId: meetingPaperNotes.userId,
      documentId: meetingPaperNotes.documentId,
      body: meetingPaperNotes.body,
    })
    .from(meetingPaperNotes)
    .where(eq(meetingPaperNotes.workspaceId, workspaceId));
}

async function downloaded(actor: Actor, workspaceId: string) {
  const base = `/workspaces/${workspaceId}/exports`;
  const asked = await request(base, { method: 'POST', actor });
  expect(asked.statusCode).toBe(202);
  const { db } = await getHarness();
  await runApiJobs(db, 'test-runner', quiet, {
    [WORKSPACE_EXPORT_JOB]: (payload) => runExportJob(db, localDiskStorage(MEDIA_ROOT), payload),
  });
  const exportId = asked.json().export.id as string;
  const url = (await request(`${base}/${exportId}/link`, { method: 'POST', actor })).json()
    .url as string;
  const got = await request(url.replace(/^\/api/, ''), { actor });
  expect(got.statusCode).toBe(200);
  const entries = readZip(new Uint8Array(got.rawPayload), 10_000_000);
  return entries.map((e) => new TextDecoder().decode(e.data)).join('\n');
}

describe('writing your own notes', () => {
  test('saves, reads back, changes and clears, trimmed at the ends', async () => {
    const s = await board();
    const saved = await write(s, s.ana, s.docs.accounts, `  ${SECRET}\n`);
    expect(saved.statusCode).toBe(200);
    expect(saved.json().myNote).toBe(SECRET);
    expect(Number.isNaN(Date.parse(saved.json().updatedAt))).toBe(false);
    expect(await notesSeen(s, s.ana)).toEqual({ Accounts: SECRET, 'Plan for the year': null });

    const changed = await write(s, s.ana, s.docs.accounts, 'Ask about reserves');
    expect(changed.json().myNote).toBe('Ask about reserves');
    expect((await notesSeen(s, s.ana)).Accounts).toBe('Ask about reserves');

    const cleared = await write(s, s.ana, s.docs.accounts, '   ');
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json() as unknown).toEqual({ myNote: null, updatedAt: null, shared: false });
    expect((await notesSeen(s, s.ana)).Accounts).toBeNull();
    expect(await storedNotes(s.workspaceId)).toEqual([]);
    // Clearing what is not there changes nothing.
    expect((await write(s, s.ana, s.docs.plan, '')).statusCode).toBe(200);
  });

  test(`is at most ${PAPER_NOTE_MAX} characters`, async () => {
    const s = await board();
    const full = 'x'.repeat(PAPER_NOTE_MAX);
    expect((await write(s, s.ana, s.docs.accounts, full)).statusCode).toBe(200);
    const over = await write(s, s.ana, s.docs.accounts, `${full}y`);
    expect(over.statusCode).toBe(400);
    expect(over.json().error).toBe('validation_failed');
    expect((await notesSeen(s, s.ana)).Accounts).toBe(full);
  });

  test('refuses control characters, keeping line breaks and tabs', async () => {
    const s = await board();
    const nul = await write(s, s.ana, s.docs.accounts, 'cash\u0000flow');
    expect(nul.statusCode).toBe(400);
    expect(nul.json().error).toBe('validation_failed');
    const lines = 'Ask about:\n\tthe cash forecast';
    expect((await write(s, s.ana, s.docs.accounts, lines)).statusCode).toBe(200);
    expect((await notesSeen(s, s.ana)).Accounts).toBe(lines);
  });

  test('a guest who may read the paper keeps notes too; an agent may not', async () => {
    const s = await board();
    expect((await write(s, s.guest, s.docs.plan, 'Read twice')).statusCode).toBe(200);
    expect((await notesSeen(s, s.guest))['Plan for the year']).toBe('Read twice');

    const made = await request(`${s.ws}/agents`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Note taker', role: 'MEMBER' },
    });
    expect(made.statusCode).toBe(201);
    const agent = { authorization: `Bearer ${made.json().token.secret as string}` };
    const refused = await request(`${s.papers}/${s.docs.plan}/note`, {
      method: 'PUT',
      headers: agent,
      payload: { text: 'An agent’s note' },
    });
    expect(refused.statusCode).toBe(403);
    expect(await storedNotes(s.workspaceId)).toHaveLength(1);
  });
});

describe('nobody else reads them', () => {
  test('not another member, an admin, the organiser or the owner, nor any trail or event', async () => {
    const s = await board();
    const { ownerDb } = await getHarness();
    const trailCount = async () => {
      const [row] = await ownerDb
        .select({ n: sql<number>`count(*)::int` })
        .from(auditEvents)
        .where(eq(auditEvents.workspaceId, s.workspaceId));
      return row?.n ?? 0;
    };
    const trailBefore = await trailCount();
    heard.length = 0;
    expect((await write(s, s.ana, s.docs.accounts, SECRET)).statusCode).toBe(200);
    expect((await write(s, s.ana, s.docs.accounts, `${SECRET}, and reserves`)).statusCode).toBe(
      200,
    );
    expect(await trailCount()).toBe(trailBefore);

    for (const other of [s.ben, s.admin, s.organiser, s.owner, s.guest]) {
      expect(await notesSeen(s, other)).toEqual({ Accounts: null, 'Plan for the year': null });
    }
    // Setting the papers answers with the editor's own notes, not Ana's,
    // and its event is the first heard: the notes sent none before it.
    const reset = await request(s.papers, {
      method: 'PUT',
      actor: s.owner,
      payload: { documentIds: [s.docs.accounts, s.docs.plan] },
    });
    expect(JSON.stringify(reset.json())).not.toContain(SECRET);
    await hearOne();
    expect(heard.map((event) => event.type)).toEqual(['meeting.changed']);
    // Your day's papers to read carry no notes either.
    const day = await request('/me/meeting-papers', { actor: s.ana });
    expect(JSON.stringify(day.json())).not.toContain(SECRET);

    const trail = await ownerDb
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, s.workspaceId));
    expect(JSON.stringify(trail)).not.toContain(SECRET);
    expect(trail.some((row) => row.eventType.includes('note'))).toBe(false);
  });

  test('a save is always the writer’s own: Ben saving on the same paper leaves Ana’s alone', async () => {
    const s = await board();
    await write(s, s.ana, s.docs.accounts, SECRET);
    expect((await write(s, s.ben, s.docs.accounts, 'Ben’s own')).statusCode).toBe(200);
    expect((await write(s, s.ben, s.docs.accounts, '')).statusCode).toBe(200);
    expect((await notesSeen(s, s.ana)).Accounts).toBe(SECRET);
    expect(await storedNotes(s.workspaceId)).toEqual([
      { userId: s.ana.id, documentId: s.docs.accounts, body: SECRET },
    ]);
  });

  test('the workspace export holds no notes', async () => {
    const s = await board();
    await write(s, s.ana, s.docs.accounts, SECRET);
    await write(s, s.owner, s.docs.plan, 'The owner’s own words');
    const everything = await downloaded(s.owner, s.workspaceId);
    expect(everything).toContain('Accounts');
    expect(everything).not.toContain(SECRET);
    expect(everything).not.toContain('The owner’s own words');
  });
});

describe('only on a paper you may open', () => {
  test('a document that is not a paper, a meeting elsewhere, or nonsense is not found', async () => {
    const s = await board();
    const other = await makeDocument(s.ws, s.owner, 'Not a paper');
    expect((await write(s, s.ana, other, 'x')).statusCode).toBe(404);
    expect((await write(s, s.ana, 'not-a-document', 'x')).statusCode).toBe(404);
    const noMeeting = await request(`${s.ws}/meetings/not-a-meeting/papers/${s.docs.plan}/note`, {
      method: 'PUT',
      actor: s.ana,
      payload: { text: 'x' },
    });
    expect(noMeeting.statusCode).toBe(404);

    const elsewhere = await createWorkspace(s.ana, 'Elsewhere');
    const wrong = `/workspaces/${elsewhere.id}/meetings/${s.meetingId}/papers/${s.docs.plan}/note`;
    const across = await request(wrong, { method: 'PUT', actor: s.ana, payload: { text: 'x' } });
    expect(across.statusCode).toBe(404);
    expect(await storedNotes(s.workspaceId)).toEqual([]);
  });

  test('the database refuses a note that points into another workspace', async () => {
    const s = await board();
    const elsewhere = await createWorkspace(s.ana, 'Elsewhere');
    const { ownerDb } = await getHarness();
    const refused = await refusal(
      ownerDb.insert(meetingPaperNotes).values({
        meetingId: s.meetingId,
        documentId: s.docs.plan,
        userId: s.ana.id,
        workspaceId: elsewhere.id,
        body: 'Stray',
      }),
    );
    expect(refused).toContain('meeting_paper_notes_paper_ws_fk');
  });

  test('a stranger to the workspace finds nothing', async () => {
    const s = await board();
    const stranger = await createActor('Stranger');
    expect((await write(s, stranger, s.docs.plan, 'x')).statusCode).toBe(404);
  });

  test('a paper on a private board is refused to someone outside it', async () => {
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
    const set = await request(s.papers, {
      method: 'PUT',
      actor: s.owner,
      payload: { documentIds: [s.docs.accounts, hidden] },
    });
    expect(set.statusCode).toBe(200);
    expect((await write(s, s.ana, hidden, 'x')).statusCode).toBe(404);
    expect((await write(s, s.owner, hidden, 'Owner may')).statusCode).toBe(200);
  });

  test('losing the document hides the note on the paper; it stays in your account copy', async () => {
    const s = await board();
    await write(s, s.ana, s.docs.plan, SECRET);
    const made = await request(`${s.ws}/projects`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Hush', key: 'HUSH', private: true },
    });
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(documents)
      .set({ projectId: made.json().project.id })
      .where(eq(documents.id, s.docs.plan));
    expect(await notesSeen(s, s.ana)).toEqual({ Accounts: null });
    expect((await write(s, s.ana, s.docs.plan, 'again')).statusCode).toBe(404);

    const copy = await request('/me/export', {
      method: 'POST',
      actor: s.ana,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(copy.statusCode).toBe(200);
    expect(copy.json().paperNotes).toMatchObject([
      {
        workspace: 'Harbour Trust',
        meeting: 'Board, 14 January',
        paper: 'Plan for the year',
        note: SECRET,
      },
    ]);
  });
});

describe('when notes go', () => {
  test('leaving or being removed deletes that person’s notes there, and only theirs', async () => {
    const s = await board();
    for (const actor of [s.ana, s.ben, s.guest]) {
      expect((await write(s, actor, s.docs.accounts, `${actor.name} wrote`)).statusCode).toBe(200);
    }
    const elsewhere = await createWorkspace(s.owner, 'Elsewhere');
    await addMember(s.owner, elsewhere.id, s.ana, 'MEMBER');
    const away = await request(`/workspaces/${elsewhere.id}/meetings`, {
      method: 'POST',
      actor: s.owner,
      payload: { title: 'Away day', startsAt: new Date(Date.now() + 3_600_000) },
    });
    const awayDoc = await makeDocument(`/workspaces/${elsewhere.id}`, s.owner, 'Away paper');
    const awayPapers = `/workspaces/${elsewhere.id}/meetings/${away.json().meeting.id}/papers`;
    await request(awayPapers, {
      method: 'PUT',
      actor: s.owner,
      payload: { documentIds: [awayDoc] },
    });
    const kept = await request(`${awayPapers}/${awayDoc}/note`, {
      method: 'PUT',
      actor: s.ana,
      payload: { text: 'Kept elsewhere' },
    });
    expect(kept.statusCode).toBe(200);

    const removed = await request(`${s.ws}/members/${s.ana.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBe(204);
    const left = await request(`${s.ws}/members/me`, { method: 'DELETE', actor: s.guest });
    expect(left.statusCode).toBe(204);

    expect((await storedNotes(s.workspaceId)).map((row) => row.userId)).toEqual([s.ben.id]);
    expect((await storedNotes(elsewhere.id)).map((row) => row.body)).toEqual(['Kept elsewhere']);

    // Back again, Ana starts with no notes.
    await addMember(s.owner, s.workspaceId, s.ana, 'MEMBER');
    expect((await notesSeen(s, s.ana)).Accounts).toBeNull();
  });

  test('taking a paper off, or its document or meeting going, takes the notes with it', async () => {
    const s = await board();
    await write(s, s.ana, s.docs.accounts, 'On accounts');
    await write(s, s.ana, s.docs.plan, 'On the plan');
    await write(s, s.ben, s.docs.plan, 'Ben on the plan');

    const off = await request(s.papers, {
      method: 'PUT',
      actor: s.organiser,
      payload: { documentIds: [s.docs.plan] },
    });
    expect(off.statusCode).toBe(200);
    expect((await storedNotes(s.workspaceId)).map((row) => row.body).sort()).toEqual([
      'Ben on the plan',
      'On the plan',
    ]);
    // Put back, it starts with no notes.
    await request(s.papers, {
      method: 'PUT',
      actor: s.organiser,
      payload: { documentIds: [s.docs.accounts, s.docs.plan] },
    });
    expect((await notesSeen(s, s.ana)).Accounts).toBeNull();

    const gone = await request(`${s.ws}/documents/${s.docs.plan}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(gone.statusCode).toBeLessThan(300);
    expect(await storedNotes(s.workspaceId)).toEqual([]);

    await write(s, s.ana, s.docs.accounts, 'Once more');
    // Called off, a meeting keeps its papers, and so the notes on them.
    const calledOff = await request(`${s.ws}/meetings/${s.meetingId}`, {
      method: 'DELETE',
      actor: s.organiser,
    });
    expect(calledOff.statusCode).toBe(204);
    expect((await notesSeen(s, s.ana)).Accounts).toBe('Once more');
    // The meeting itself going takes them.
    const { ownerDb } = await getHarness();
    await ownerDb.delete(meetings).where(eq(meetings.id, s.meetingId));
    expect(await storedNotes(s.workspaceId)).toEqual([]);
  });
});

describe('an account copy and deleting an account', () => {
  test('the copy holds only your own notes, with the meeting and paper', async () => {
    const s = await board();
    await write(s, s.ana, s.docs.accounts, SECRET);
    await write(s, s.ben, s.docs.plan, 'Ben’s own words');
    const copy = await request('/me/export', {
      method: 'POST',
      actor: s.ana,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(copy.statusCode).toBe(200);
    expect(copy.json().paperNotes).toMatchObject([
      { workspace: 'Harbour Trust', meeting: 'Board, 14 January', paper: 'Accounts', note: SECRET },
    ]);
    expect(JSON.stringify(copy.json())).not.toContain('Ben’s own words');
    const owners = await request('/me/export', {
      method: 'POST',
      actor: s.owner,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(owners.json().paperNotes).toEqual([]);
    expect(JSON.stringify(owners.json())).not.toContain(SECRET);
  });

  test('deleting an account removes that person’s notes', async () => {
    const s = await board();
    await write(s, s.ana, s.docs.accounts, SECRET);
    await write(s, s.ben, s.docs.accounts, 'Ben stays');
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: s.ana,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    expect((await storedNotes(s.workspaceId)).map((row) => row.body)).toEqual(['Ben stays']);
  });
});
