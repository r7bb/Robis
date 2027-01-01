import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import {
  auditEvents,
  documents,
  meetingPaperNotes,
  users,
  WORKSPACE_EXPORT_JOB,
  workspaceMembers,
} from '@robis/database';
import { REALTIME_CHANNEL, type ServerEvent, SHARED_PAPER_NOTES_MAX } from '@robis/shared';
import { localDiskStorage, readZip } from '@robis/storage';
import { eq } from 'drizzle-orm';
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
  request,
  resetDatabase,
  TEST_URL,
} from './harness.ts';

/**
 * A note on a meeting paper, shared by its writer with the others reading
 * the same paper: listed under the paper for everyone who may open it
 * (a guest too, never an agent), never for someone who may not, and gone
 * from the list once unshared, once its writer may no longer open the
 * paper, or once they have left. Still in no workspace export, trail or
 * realtime event; the writer's own account copy says it was shared.
 */

let listener: postgres.Sql;
const heard: ServerEvent[] = [];

beforeAll(async () => {
  // The harness makes the database first, if this run's is new.
  await getHarness();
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

const quiet = { error() {} };
const SHARED = 'Page 3 leaves out the pension deficit';

type SharedNote = { userId: string; name: string; note: string; updatedAt: string };
type Paper = {
  documentId: string;
  title: string;
  myNote: string | null;
  myNoteShared: boolean;
  sharedNotes: SharedNote[];
};

async function makeDocument(ws: string, actor: Actor, title: string) {
  const made = await request(`${ws}/documents`, { method: 'POST', actor, payload: { title } });
  expect(made.statusCode).toBe(201);
  return (made.json().document as { id: string }).id;
}

/** A board: its owner, two members, a guest, and two papers on a meeting. */
async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  const ws = `/workspaces/${workspace.id}`;
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const guest = await createActor('Guest');
  await addMember(owner, workspace.id, ana, 'MEMBER');
  await addMember(owner, workspace.id, ben, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const made = await request(`${ws}/meetings`, {
    method: 'POST',
    actor: owner,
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
    actor: owner,
    payload: { documentIds: [docs.accounts, docs.plan] },
  });
  expect(set.statusCode).toBe(200);
  return { workspaceId: workspace.id, ws, papers, meetingId, owner, ana, ben, guest, docs };
}

type Board = Awaited<ReturnType<typeof board>>;

const write = (s: Board, actor: Actor, documentId: string, payload: object) =>
  request(`${s.papers}/${documentId}/note`, { method: 'PUT', actor, payload });

async function papersSeen(s: Board, actor: Actor) {
  const got = await request(s.papers, { actor });
  expect(got.statusCode).toBe(200);
  return got.json().papers as Paper[];
}

/** The shared notes each paper lists for this reader, by title, as "name: words". */
async function sharedSeen(s: Board, actor: Actor) {
  return Object.fromEntries(
    (await papersSeen(s, actor)).map((paper) => [
      paper.title,
      paper.sharedNotes.map((one) => `${one.name}: ${one.note}`),
    ]),
  );
}

async function makePrivateBoard(s: Board) {
  const made = await request(`${s.ws}/projects`, {
    method: 'POST',
    actor: s.owner,
    payload: { name: 'Hush', key: 'HUSH', private: true },
  });
  expect(made.statusCode).toBe(201);
  return made.json().project.id as string;
}

describe('sharing a note', () => {
  test('lists it for the others who may open the paper, a guest too, with who and when', async () => {
    const s = await board();
    const saved = await write(s, s.ana, s.docs.accounts, { text: SHARED, shared: true });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ myNote: SHARED, shared: true });
    await write(s, s.ana, s.docs.plan, { text: 'Only mine' });

    for (const reader of [s.ben, s.owner, s.guest]) {
      expect(await sharedSeen(s, reader)).toEqual({
        Accounts: [`Ana: ${SHARED}`],
        'Plan for the year': [],
      });
    }
    const [accounts] = await papersSeen(s, s.ben);
    expect(accounts?.sharedNotes[0]?.userId).toBe(s.ana.id);
    expect(Date.parse(accounts?.sharedNotes[0]?.updatedAt ?? '')).toBe(
      Date.parse(saved.json().updatedAt),
    );
    expect(accounts?.myNote).toBeNull();
    expect(accounts?.myNoteShared).toBe(false);
  });

  test('the writer’s own note is not repeated in the list, and says it is shared', async () => {
    const s = await board();
    await write(s, s.ana, s.docs.accounts, { text: SHARED, shared: true });
    await write(s, s.ben, s.docs.accounts, { text: 'Ben agrees', shared: true });
    const [accounts] = await papersSeen(s, s.ana);
    expect(accounts?.myNote).toBe(SHARED);
    expect(accounts?.myNoteShared).toBe(true);
    expect(accounts?.sharedNotes.map((one) => one.name)).toEqual(['Ben']);
  });

  test('saving again keeps the choice; shared false makes it private again at once', async () => {
    const s = await board();
    await write(s, s.ana, s.docs.accounts, { text: SHARED, shared: true });
    const kept = await write(s, s.ana, s.docs.accounts, { text: `${SHARED}, twice` });
    expect(kept.json().shared).toBe(true);
    expect((await sharedSeen(s, s.ben)).Accounts).toEqual([`Ana: ${SHARED}, twice`]);

    const unshared = await write(s, s.ana, s.docs.accounts, {
      text: `${SHARED}, twice`,
      shared: false,
    });
    expect(unshared.statusCode).toBe(200);
    expect(unshared.json()).toMatchObject({ myNote: `${SHARED}, twice`, shared: false });
    expect((await sharedSeen(s, s.ben)).Accounts).toEqual([]);
    const [accounts] = await papersSeen(s, s.ana);
    expect(accounts?.myNoteShared).toBe(false);
    expect(accounts?.myNote).toBe(`${SHARED}, twice`);
  });

  test('a new note is not shared unless asked, and a cleared one is shared no more', async () => {
    const s = await board();
    const fresh = await write(s, s.ana, s.docs.accounts, { text: 'Mine' });
    expect(fresh.json().shared).toBe(false);
    expect((await sharedSeen(s, s.ben)).Accounts).toEqual([]);

    await write(s, s.ana, s.docs.accounts, { text: SHARED, shared: true });
    const cleared = await write(s, s.ana, s.docs.accounts, { text: ' ', shared: true });
    expect(cleared.json() as unknown).toEqual({ myNote: null, updatedAt: null, shared: false });
    expect((await sharedSeen(s, s.ben)).Accounts).toEqual([]);
  });

  test('the sharing alone changes without the words, keeping them and when they changed', async () => {
    const s = await board();
    const first = await write(s, s.ana, s.docs.accounts, { text: SHARED });
    const shared = await write(s, s.ana, s.docs.accounts, { shared: true });
    expect(shared.json() as unknown).toEqual({ ...(first.json() as object), shared: true });
    expect((await sharedSeen(s, s.ben)).Accounts).toEqual([`Ana: ${SHARED}`]);

    const newer = await write(s, s.ana, s.docs.accounts, { text: `${SHARED}, newer` });
    const off = await write(s, s.ana, s.docs.accounts, { shared: false });
    expect(off.json() as unknown).toEqual({ ...(newer.json() as object), shared: false });
    expect((await sharedSeen(s, s.ben)).Accounts).toEqual([]);
  });

  test('sharing with no note keeps nothing, and a body with neither is refused', async () => {
    const s = await board();
    const none = await write(s, s.ana, s.docs.accounts, { shared: true });
    expect(none.json() as unknown).toEqual({ myNote: null, updatedAt: null, shared: false });
    expect((await papersSeen(s, s.ana))[0]?.myNote).toBeNull();
    expect((await write(s, s.ana, s.docs.accounts, {})).statusCode).toBe(400);
  });

  test('an agent reads no shared notes', async () => {
    const s = await board();
    await write(s, s.ana, s.docs.accounts, { text: SHARED, shared: true });
    const made = await request(`${s.ws}/agents`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Reader', role: 'MEMBER' },
    });
    expect(made.statusCode).toBe(201);
    const got = await request(s.papers, {
      headers: { authorization: `Bearer ${made.json().token.secret as string}` },
    });
    expect(got.statusCode).toBe(200);
    expect(JSON.stringify(got.json())).not.toContain(SHARED);
    expect((got.json().papers as Paper[]).map((paper) => paper.sharedNotes)).toEqual([[], []]);
  });
});

describe('only for people who may open the paper', () => {
  test('a paper on a private board shows its shared notes to nobody off the board', async () => {
    const s = await board();
    const hush = await makePrivateBoard(s);
    const hidden = await makeDocument(s.ws, s.owner, 'Legal advice');
    const { ownerDb } = await getHarness();
    await ownerDb.update(documents).set({ projectId: hush }).where(eq(documents.id, hidden));
    const set = await request(s.papers, {
      method: 'PUT',
      actor: s.owner,
      payload: { documentIds: [s.docs.accounts, hidden] },
    });
    expect(set.statusCode).toBe(200);
    expect((await write(s, s.owner, hidden, { text: SHARED, shared: true })).statusCode).toBe(200);

    for (const reader of [s.ana, s.guest]) {
      const seen = await request(s.papers, { actor: reader });
      expect(JSON.stringify(seen.json())).not.toContain(SHARED);
    }
  });

  test('a writer who may no longer open the paper is no longer listed', async () => {
    const s = await board();
    await write(s, s.ana, s.docs.plan, { text: SHARED, shared: true });
    expect((await sharedSeen(s, s.owner))['Plan for the year']).toEqual([`Ana: ${SHARED}`]);

    // The plan moves to a private board only the owner is on.
    const hush = await makePrivateBoard(s);
    const { ownerDb } = await getHarness();
    await ownerDb.update(documents).set({ projectId: hush }).where(eq(documents.id, s.docs.plan));
    expect((await sharedSeen(s, s.owner))['Plan for the year']).toEqual([]);
  });

  test('a writer who has left the workspace is not listed', async () => {
    const s = await board();
    await write(s, s.ana, s.docs.accounts, { text: SHARED, shared: true });
    await write(s, s.guest, s.docs.accounts, { text: 'The guest shares', shared: true });
    const left = await request(`${s.ws}/members/me`, { method: 'DELETE', actor: s.ana });
    expect(left.statusCode).toBe(204);
    expect((await sharedSeen(s, s.ben)).Accounts).toEqual(['Guest: The guest shares']);
  });
});

describe(`at most ${SHARED_PAPER_NOTES_MAX} a paper`, () => {
  test('newest first, the oldest left off', async () => {
    const s = await board();
    const { ownerDb } = await getHarness();
    const stamp = Date.now();
    const writers = await ownerDb
      .insert(users)
      .values(
        Array.from({ length: SHARED_PAPER_NOTES_MAX + 1 }, (_, n) => ({
          email: `writer${n}-${stamp}@robis.test`,
          name: `Writer ${n}`,
          username: `writer${n}_${stamp}`,
          passwordHash: 'not-a-hash',
        })),
      )
      .returning({ id: users.id });
    await ownerDb.insert(workspaceMembers).values(
      writers.map(({ id }) => ({
        workspaceId: s.workspaceId,
        userId: id,
        role: 'MEMBER' as const,
      })),
    );
    await ownerDb.insert(meetingPaperNotes).values(
      writers.map(({ id }, n) => ({
        workspaceId: s.workspaceId,
        meetingId: s.meetingId,
        documentId: s.docs.accounts,
        userId: id,
        body: `Note ${n}`,
        updatedAt: new Date(stamp - (SHARED_PAPER_NOTES_MAX + 1 - n) * 60_000),
        sharedAt: new Date(stamp - 3_600_000),
      })),
    );
    const listed = (await sharedSeen(s, s.ben)).Accounts ?? [];
    expect(listed).toHaveLength(SHARED_PAPER_NOTES_MAX);
    expect(listed[0]).toBe(`Writer ${SHARED_PAPER_NOTES_MAX}: Note ${SHARED_PAPER_NOTES_MAX}`);
    expect(listed).not.toContain('Writer 0: Note 0');
  });
});

describe('kept out of the export, the trail and realtime', () => {
  test('sharing and unsharing write no trail and send no event; the export holds no notes', async () => {
    const s = await board();
    const { db, ownerDb } = await getHarness();
    heard.length = 0;
    expect(
      (await write(s, s.ana, s.docs.accounts, { text: SHARED, shared: true })).statusCode,
    ).toBe(200);
    expect(
      (await write(s, s.ana, s.docs.accounts, { text: SHARED, shared: false })).statusCode,
    ).toBe(200);
    await write(s, s.ana, s.docs.accounts, { text: SHARED, shared: true });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(heard).toEqual([]);

    const trail = await ownerDb
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, s.workspaceId));
    expect(JSON.stringify(trail)).not.toContain(SHARED);
    expect(trail.some((row) => row.eventType.includes('note'))).toBe(false);

    const base = `/workspaces/${s.workspaceId}/exports`;
    const asked = await request(base, { method: 'POST', actor: s.owner });
    expect(asked.statusCode).toBe(202);
    await runApiJobs(db, 'test-runner', quiet, {
      [WORKSPACE_EXPORT_JOB]: (payload) => runExportJob(db, localDiskStorage(MEDIA_ROOT), payload),
    });
    const exportId = asked.json().export.id as string;
    const link = await request(`${base}/${exportId}/link`, { method: 'POST', actor: s.owner });
    const got = await request((link.json().url as string).replace(/^\/api/, ''), {
      actor: s.owner,
    });
    expect(got.statusCode).toBe(200);
    const everything = readZip(new Uint8Array(got.rawPayload), 10_000_000)
      .map((entry) => new TextDecoder().decode(entry.data))
      .join('\n');
    expect(everything).toContain('Accounts');
    expect(everything).not.toContain(SHARED);
  });

  test('the writer’s account copy says which notes were shared', async () => {
    const s = await board();
    await write(s, s.ana, s.docs.accounts, { text: SHARED, shared: true });
    await write(s, s.ana, s.docs.plan, { text: 'Only mine' });
    const copy = await request('/me/export', {
      method: 'POST',
      actor: s.ana,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(copy.statusCode).toBe(200);
    expect(copy.json().paperNotes).toMatchObject([
      { paper: 'Accounts', note: SHARED, shared: true },
      { paper: 'Plan for the year', note: 'Only mine', shared: false },
    ]);
    // Ben reads it under the paper, but it is not his to keep.
    const bens = await request('/me/export', {
      method: 'POST',
      actor: s.ben,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(JSON.stringify(bens.json())).not.toContain(SHARED);
  });
});
