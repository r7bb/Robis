import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  compactDocument,
  documentAuthorCounts,
  documents,
  documentText,
  documentUpdates,
  loadDocument,
  recordUpdate,
  type Tx,
  WRITING_REPLAY_MAX,
  type WritingAsked,
  writingInPeriod,
} from '@robis/database';
import { asc, eq, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  resetDatabase,
} from './harness.ts';

/**
 * Document update authors (C1). The gateway stores each batch of edits with
 * the person who typed it, and compaction keeps per author counts of the
 * characters put in and taken out as it folds the log away. Done when: two
 * people editing one document have the right counts after compaction.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function setUp() {
  const { db } = await getHarness();
  const alice = await createActor('Alice');
  const bob = await createActor('Bob');
  const workspace = await createWorkspace(alice);
  await addMember(alice, workspace.id, bob, 'MEMBER');
  const [document] = await db
    .insert(documents)
    .values({ workspaceId: workspace.id, title: 'Plan', createdBy: alice.id })
    .returning();
  return { db, alice, bob, workspace, document: document! };
}

/** Each person's own replica, kept in step as the gateway would keep them. */
class Editor {
  readonly doc = new Y.Doc();
  constructor(readonly actor: Actor | null) {}

  /** Make an edit, store it as this person's, and pass it to the others. */
  async edit(documentId: string, change: (text: Y.Text) => void, others: Editor[]) {
    const { db } = await getHarness();
    const before = Y.encodeStateVector(this.doc);
    change(this.doc.getText('content'));
    const update = Y.encodeStateAsUpdate(this.doc, before);
    for (const other of others) Y.applyUpdate(other.doc, update);
    await recordUpdate(db, documentId, update, undefined, this.actor?.id ?? null);
  }
}

/** A period's writing, read as the record reads it: in one repeatable read snapshot. */
async function writing(asked: WritingAsked) {
  const { db } = await getHarness();
  return db.transaction((tx: Tx) => writingInPeriod(tx, asked), {
    isolationLevel: 'repeatable read',
    accessMode: 'read only',
  });
}

/** Today, a day either side. */
function aroundNow() {
  const now = Date.now();
  return { from: new Date(now - 86_400_000), to: new Date(now + 86_400_000) };
}

/** Each person's counts for a document, every day added up. */
async function countsOf(documentId: string) {
  const { db } = await getHarness();
  const inserted = sql<number>`sum(${documentAuthorCounts.inserted})::int`;
  return db
    .select({
      userId: documentAuthorCounts.userId,
      inserted,
      removed: sql<number>`sum(${documentAuthorCounts.removed})::int`,
    })
    .from(documentAuthorCounts)
    .where(eq(documentAuthorCounts.documentId, documentId))
    .groupBy(documentAuthorCounts.userId)
    .orderBy(asc(inserted));
}

describe('who wrote what', () => {
  test('each stored edit names its author; an agent’s names nobody', async () => {
    const { db, alice, document } = await setUp();
    const mine = new Editor(alice);
    const agent = new Editor(null);
    await mine.edit(document.id, (t) => t.insert(0, 'Mine'), [agent]);
    await agent.edit(document.id, (t) => t.insert(4, ' and the agent’s'), [mine]);
    const rows = await db
      .select({ authorId: documentUpdates.authorId })
      .from(documentUpdates)
      .where(eq(documentUpdates.documentId, document.id))
      .orderBy(asc(documentUpdates.seq));
    expect(rows.map((row) => row.authorId)).toEqual([alice.id, null]);
  });

  test('two people editing one document have the right counts after compaction', async () => {
    const { db, alice, bob, document } = await setUp();
    const a = new Editor(alice);
    const b = new Editor(bob);
    // Alice writes 13, Bob adds 9, Bob takes out 6 of Alice's, Alice adds 4.
    await a.edit(document.id, (t) => t.insert(0, 'Draft opening'), [b]);
    await b.edit(document.id, (t) => t.insert(13, ' by Bob, '), [a]);
    await b.edit(document.id, (t) => t.delete(0, 6), [a]);
    await a.edit(document.id, (t) => t.insert(0, 'New '), [b]);

    await compactDocument(db, document.id);

    expect(documentText(await loadDocument(db, document.id))).toBe(
      a.doc.getText('content').toString(),
    );
    const counts = await countsOf(document.id);
    expect(counts).toEqual([
      { userId: bob.id, inserted: 9, removed: 6 },
      { userId: alice.id, inserted: 17, removed: 0 },
    ]);
    // Folded: nothing is left in the log to count twice.
    const left = await db
      .select({ seq: documentUpdates.seq })
      .from(documentUpdates)
      .where(eq(documentUpdates.documentId, document.id));
    expect(left).toEqual([]);
  });

  test('compacting twice at once counts each edit once', async () => {
    const { db, alice, document } = await setUp();
    const a = new Editor(alice);
    for (const word of ['one ', 'two ', 'three']) {
      await a.edit(document.id, (t) => t.insert(t.length, word), []);
    }
    await Promise.all([compactDocument(db, document.id), compactDocument(db, document.id)]);
    expect(await countsOf(document.id)).toEqual([{ userId: alice.id, inserted: 13, removed: 0 }]);
  });

  test('a period’s writing adds what was folded to what is still in the log', async () => {
    const { db, alice, bob, workspace, document } = await setUp();
    const a = new Editor(alice);
    const b = new Editor(bob);
    await a.edit(document.id, (t) => t.insert(0, 'Folded'), [b]);
    await compactDocument(db, document.id);
    await a.edit(document.id, (t) => t.insert(6, ' and not'), [b]);
    await b.edit(document.id, (t) => t.insert(0, 'Bob: '), [a]);

    const got = await writing({
      workspaceId: workspace.id,
      userId: alice.id,
      viewerId: bob.id,
      ...aroundNow(),
    });
    expect(got.partial).toBe(false);
    expect(
      got.writing.map(({ documentId, inserted, removed }) => ({ documentId, inserted, removed })),
    ).toEqual([{ documentId: document.id, inserted: 14, removed: 0 }]);
    // Another workspace's reader asks for nothing of this one's.
    const elsewhere = await createWorkspace(alice, 'Elsewhere');
    expect(
      await writing({
        workspaceId: elsewhere.id,
        userId: alice.id,
        viewerId: alice.id,
        ...aroundNow(),
      }),
    ).toEqual({ writing: [], partial: false });
  });

  test('a draft someone else cannot open is neither counted nor replayed for them', async () => {
    const { db, bob, alice, workspace } = await setUp();
    const [draft] = await db
      .insert(documents)
      .values({ workspaceId: workspace.id, title: 'Bob’s draft', createdBy: bob.id, draft: true })
      .returning();
    const b = new Editor(bob);
    await b.edit(draft!.id, (t) => t.insert(0, 'Folded part'), []);
    await compactDocument(db, draft!.id);
    await b.edit(draft!.id, (t) => t.insert(0, 'Log part '), []);

    const asked = { workspaceId: workspace.id, userId: bob.id, ...aroundNow() };
    expect(await writing({ ...asked, viewerId: alice.id })).toEqual({
      writing: [],
      partial: false,
    });
    const own = await writing({ ...asked, viewerId: bob.id });
    expect(own.writing.map(({ inserted }) => inserted)).toEqual([20]);
  });

  test('past the most documents replayed at once, the newest are and the result says partial', async () => {
    const { db, alice, workspace } = await setUp();
    const made = await db
      .insert(documents)
      .values(
        Array.from({ length: WRITING_REPLAY_MAX + 2 }, (_, i) => ({
          workspaceId: workspace.id,
          title: `Note ${i}`,
          createdBy: alice.id,
        })),
      )
      .returning({ id: documents.id });
    for (const { id } of made) {
      await new Editor(alice).edit(id, (t) => t.insert(0, 'abc'), []);
    }
    const got = await writing({
      workspaceId: workspace.id,
      userId: alice.id,
      viewerId: alice.id,
      ...aroundNow(),
    });
    expect(got.partial).toBe(true);
    expect(got.writing).toHaveLength(WRITING_REPLAY_MAX);
    // The two written first are the two left out.
    const left = made.slice(0, 2).map(({ id }) => id);
    expect(got.writing.some(({ documentId }) => left.includes(documentId))).toBe(false);
  });
});
