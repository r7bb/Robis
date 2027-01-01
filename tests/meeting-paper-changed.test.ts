import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { appendUpdate, documents, loadDocument, meetingPaperReads } from '@robis/database';
import { and, eq } from 'drizzle-orm';
import * as Y from 'yjs';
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
 * A meeting paper changed since you read it: a read keeps the version of
 * the words it was marked for, so once the words change its reader sees
 * the paper as changed and not read, and the count leaves it out until
 * they mark it again. A read kept before versions were stands; and only
 * the people who may open a paper learn anything of its words.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Paper = {
  documentId: string;
  readByMe: boolean;
  changedSinceRead: boolean;
  readCount: number;
};

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

async function makeDocument(ws: string, actor: Actor, title: string, extra: object = {}) {
  const made = await request(`${ws}/documents`, {
    method: 'POST',
    actor,
    payload: { title, ...extra },
  });
  expect(made.statusCode).toBe(201);
  return (made.json().document as { id: string }).id;
}

/** A meeting with two papers with words in them, its organiser and two members asked to it. */
async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  const ws = `/workspaces/${workspace.id}`;
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  for (const member of [ana, ben]) await addMember(owner, workspace.id, member, 'MEMBER');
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
  const accounts = await makeDocument(ws, owner, 'Accounts');
  const plan = await makeDocument(ws, owner, 'Plan for the year');
  await writeText(accounts, 'Income 100, spending 80.');
  await writeText(plan, 'Open a second site.');
  const papers = `${ws}/meetings/${meetingId}/papers`;
  const set = await request(papers, {
    method: 'PUT',
    actor: owner,
    payload: { documentIds: [accounts, plan] },
  });
  expect(set.statusCode).toBe(200);
  return { ws, workspaceId: workspace.id, meetingId, papers, owner, ana, ben, accounts, plan };
}

type Board = Awaited<ReturnType<typeof board>>;

async function listed(s: Board, actor: Actor): Promise<Paper[]> {
  const read = await request(s.papers, { actor });
  expect(read.statusCode).toBe(200);
  return read.json().papers as Paper[];
}

async function paperOf(s: Board, actor: Actor, documentId: string) {
  const paper = (await listed(s, actor)).find((one) => one.documentId === documentId);
  if (!paper) throw new Error('That paper is not listed');
  return paper;
}

async function mark(s: Board, actor: Actor, documentId: string) {
  const marked = await request(`${s.papers}/${documentId}/read`, { method: 'POST', actor });
  expect(marked.statusCode).toBe(204);
}

async function storedRead(s: Board, actor: Actor, documentId: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select({ textHash: meetingPaperReads.textHash, readAt: meetingPaperReads.readAt })
    .from(meetingPaperReads)
    .where(
      and(
        eq(meetingPaperReads.meetingId, s.meetingId),
        eq(meetingPaperReads.documentId, documentId),
        eq(meetingPaperReads.userId, actor.id),
      ),
    );
  return row;
}

/** Type words at the end of a document, as the editor sends them: an update on the log. */
async function typeInto(documentId: string, words: string) {
  const { ownerDb } = await getHarness();
  const doc = await loadDocument(ownerDb, documentId);
  const before = Y.encodeStateVector(doc);
  const content = doc.getText('content');
  content.insert(content.length, words);
  await appendUpdate(ownerDb, documentId, Y.encodeStateAsUpdate(doc, before));
}

describe('a paper changed since you read it', () => {
  test('a read of words that have not changed stays read, and marking again changes nothing', async () => {
    const s = await board();
    await mark(s, s.ana, s.accounts);
    expect(await paperOf(s, s.ana, s.accounts)).toMatchObject({
      readByMe: true,
      changedSinceRead: false,
      readCount: 1,
    });
    const first = await storedRead(s, s.ana, s.accounts);
    expect(first?.textHash).toBe(sha256('Income 100, spending 80.'));

    await mark(s, s.ana, s.accounts);
    expect(await storedRead(s, s.ana, s.accounts)).toEqual(first);
  });

  test('once the words change, the read is shown as changed, not read, and drops out of the count', async () => {
    const s = await board();
    await mark(s, s.ana, s.accounts);
    await mark(s, s.ben, s.accounts);
    await mark(s, s.ana, s.plan);
    await writeText(s.accounts, 'Income 100, spending 95.');

    const asAna = await listed(s, s.ana);
    expect(asAna).toMatchObject([
      { documentId: s.accounts, readByMe: false, changedSinceRead: true, readCount: 0 },
      // The other paper, whose words did not change, keeps its read.
      { documentId: s.plan, readByMe: true, changedSinceRead: false, readCount: 1 },
    ]);
    // Someone who never read it sees no change, only the count.
    expect(await paperOf(s, s.owner, s.accounts)).toMatchObject({
      readByMe: false,
      changedSinceRead: false,
      readCount: 0,
    });
  });

  test('words typed on the update log count as a change too', async () => {
    const s = await board();
    await mark(s, s.ana, s.plan);
    await typeInto(s.plan, ' And a third.');
    expect(await paperOf(s, s.ana, s.plan)).toMatchObject({
      readByMe: false,
      changedSinceRead: true,
      readCount: 0,
    });
  });

  test('marking it read again keeps the new words, and it counts again', async () => {
    const s = await board();
    await mark(s, s.ana, s.accounts);
    await mark(s, s.ben, s.accounts);
    const before = await storedRead(s, s.ana, s.accounts);
    await writeText(s.accounts, 'Income 100, spending 95.');

    await mark(s, s.ana, s.accounts);
    expect(await paperOf(s, s.ana, s.accounts)).toMatchObject({
      readByMe: true,
      changedSinceRead: false,
      readCount: 1,
    });
    const after = await storedRead(s, s.ana, s.accounts);
    expect(after?.textHash).toBe(sha256('Income 100, spending 95.'));
    expect(after?.readAt.getTime()).toBeGreaterThanOrEqual(before?.readAt.getTime() ?? 0);
    // Ben read the old words, and is still shown the change.
    expect(await paperOf(s, s.ben, s.accounts)).toMatchObject({
      readByMe: false,
      changedSinceRead: true,
    });
  });

  test('a read kept before versions were stays read and counts, whatever the words', async () => {
    const s = await board();
    await mark(s, s.ana, s.accounts);
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetingPaperReads)
      .set({ textHash: null })
      .where(eq(meetingPaperReads.userId, s.ana.id));
    await writeText(s.accounts, 'Income 100, spending 95.');

    expect(await paperOf(s, s.ana, s.accounts)).toMatchObject({
      readByMe: true,
      changedSinceRead: false,
      readCount: 1,
    });
  });

  test('a person who may no longer open the paper learns nothing of it', async () => {
    const s = await board();
    await mark(s, s.ana, s.accounts);
    await mark(s, s.owner, s.accounts);
    const made = await request(`${s.ws}/projects`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Hush', key: 'HUSH', private: true },
    });
    expect(made.statusCode).toBe(201);
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(documents)
      .set({ projectId: made.json().project.id })
      .where(eq(documents.id, s.accounts));
    await writeText(s.accounts, 'Income 100, spending 95.');

    // Ana, not on the private board, sees only the other paper.
    expect((await listed(s, s.ana)).map((paper) => paper.documentId)).toEqual([s.plan]);
    const again = await request(`${s.papers}/${s.accounts}/read`, {
      method: 'POST',
      actor: s.ana,
    });
    expect(again.statusCode).toBe(404);
    // The owner, who may open it, sees their own read as changed.
    expect(await paperOf(s, s.owner, s.accounts)).toMatchObject({
      readByMe: false,
      changedSinceRead: true,
      readCount: 0,
    });
  });
});
