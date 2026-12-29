import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  auditEvents,
  documents,
  documentText,
  documentUpdates,
  documentVersions,
  loadDocument,
  recordVersion,
  subscribeToDocumentUpdates,
  textSnapshot,
  VERSIONS_KEPT,
} from '@robis/database';
import { and, asc, eq } from 'drizzle-orm';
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
 * Restore this version (R6): putting an old version of a document back
 * writes its words into the document as one edit and keeps them as a new
 * version, after keeping the words it replaces. Nothing is ever taken
 * away: every older version is still there, word for word, however many
 * there are. Whoever may edit the document may restore; a guest, who may
 * read it and its history, may not; an outsider is told it is not there.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const MINUTE = 60_000;

/** A document that reads `now` today, with versions kept an hour, two and three ago. */
async function documentWithHistory(now = 'Third draft, and more') {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const { db } = await getHarness();
  const [document] = await db
    .insert(documents)
    .values({
      workspaceId: workspace.id,
      title: 'Plan',
      createdBy: owner.id,
      snapshot: textSnapshot(now),
    })
    .returning();
  const ago = (hours: number) => new Date(Date.now() - hours * 60 * MINUTE);
  await recordVersion(db, document!.id, 'First draft', ago(3));
  await recordVersion(db, document!.id, 'Second draft', ago(2));
  await recordVersion(db, document!.id, 'Third draft', ago(1));
  return {
    owner,
    workspace,
    document: document!,
    ws: `/workspaces/${workspace.id}`,
  };
}

async function versionsOf(documentId: string) {
  const { db } = await getHarness();
  return db
    .select({
      id: documentVersions.id,
      text: documentVersions.text,
      at: documentVersions.createdAt,
    })
    .from(documentVersions)
    .where(eq(documentVersions.documentId, documentId))
    .orderBy(asc(documentVersions.createdAt));
}

const restore = (actor: Actor, ws: string, documentId: string, versionId: string) =>
  request(`${ws}/documents/${documentId}/versions/${versionId}/restore`, {
    method: 'POST',
    actor,
    payload: {},
  });

async function idOf(documentId: string, text: string) {
  const found = (await versionsOf(documentId)).find((v) => v.text === text);
  if (!found) throw new Error(`no version reads ${text}`);
  return found.id;
}

describe('restoring a version', () => {
  test('adds versions and keeps every older one, word for word', async () => {
    const { owner, document, ws } = await documentWithHistory();
    const before = await versionsOf(document.id);
    expect(before).toHaveLength(3);

    const restored = await restore(owner, ws, document.id, await idOf(document.id, 'First draft'));
    expect(restored.statusCode).toBe(200);
    const body = restored.json<{ version: { id: string; createdAt: string }; kept: boolean }>();
    // The words there now differed from every version: kept first, so this too can be undone.
    expect(body.kept).toBe(true);

    const after = await versionsOf(document.id);
    expect(after).toHaveLength(before.length + 2);
    for (const old of before) {
      const still = after.find((v) => v.id === old.id);
      expect(still?.text).toBe(old.text);
      expect(still?.at.getTime()).toBe(old.at.getTime());
    }
    // Newest last: the words it replaced, then the restored words as a new version.
    expect(after.at(-2)?.text).toBe('Third draft, and more');
    expect(after.at(-1)?.text).toBe('First draft');
    expect(after.at(-1)?.id).toBe(body.version.id);
    expect(after.at(-1)!.at.getTime()).toBeGreaterThan(after.at(-2)!.at.getTime());
  });

  test('puts the words into the document as one edit by whoever restored it', async () => {
    const { owner, document, ws } = await documentWithHistory();
    const { db } = await getHarness();
    await restore(owner, ws, document.id, await idOf(document.id, 'Second draft'));
    expect(documentText(await loadDocument(db, document.id))).toBe('Second draft');
    const edits = await db
      .select({ authorId: documentUpdates.authorId })
      .from(documentUpdates)
      .where(eq(documentUpdates.documentId, document.id));
    expect(edits).toEqual([{ authorId: owner.id }]);
    const [row] = await db
      .select({ searchText: documents.searchText })
      .from(documents)
      .where(eq(documents.id, document.id));
    expect(row?.searchText).toBe('Second draft');
  });

  test('keeps nothing twice: words already kept as the latest version are not kept again', async () => {
    const { owner, document, ws } = await documentWithHistory('Third draft');
    const before = await versionsOf(document.id);
    const restored = await restore(owner, ws, document.id, await idOf(document.id, 'First draft'));
    expect(restored.json<{ kept: boolean }>().kept).toBe(false);
    expect(await versionsOf(document.id)).toHaveLength(before.length + 1);
  });

  test('removes nothing even with the history full', async () => {
    const { owner, document, ws } = await documentWithHistory();
    const { db } = await getHarness();
    // Full: the oldest go as ordinary edits keep more, so fifty in all.
    const start = Date.now() - 2 * VERSIONS_KEPT * 11 * MINUTE;
    await db.delete(documentVersions).where(eq(documentVersions.documentId, document.id));
    for (let i = 0; i < VERSIONS_KEPT + 2; i++) {
      await recordVersion(db, document.id, `Draft ${i}`, new Date(start + i * 11 * MINUTE));
    }
    const before = await versionsOf(document.id);
    expect(before).toHaveLength(VERSIONS_KEPT);

    const oldest = before[0]!;
    const restored = await restore(owner, ws, document.id, oldest.id);
    expect(restored.statusCode).toBe(200);
    const after = await versionsOf(document.id);
    expect(after).toHaveLength(VERSIONS_KEPT + 2);
    expect(
      after.filter((v) => before.some((b) => b.id === v.id && b.text === v.text)),
    ).toHaveLength(VERSIONS_KEPT);
    expect(after.at(-1)?.text).toBe(oldest.text);
  });

  test('a version that reads as the document does now is not restored', async () => {
    const { owner, document, ws } = await documentWithHistory('Third draft');
    const before = await versionsOf(document.id);
    const same = await restore(owner, ws, document.id, await idOf(document.id, 'Third draft'));
    expect(same.statusCode).toBe(409);
    expect(await versionsOf(document.id)).toHaveLength(before.length);
  });

  test('is written to the audit trail as document.version_restored', async () => {
    const { owner, document, ws, workspace } = await documentWithHistory();
    const { ownerDb } = await getHarness();
    const versionId = await idOf(document.id, 'First draft');
    const restored = (await restore(owner, ws, document.id, versionId)).json<{
      version: { id: string };
    }>();
    const events = await ownerDb
      .select({
        type: auditEvents.eventType,
        actorId: auditEvents.actorId,
        payload: auditEvents.payload,
      })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.entityType, 'document'),
          eq(auditEvents.entityId, document.id),
        ),
      );
    const event = events.find((e) => e.type === 'document.version_restored');
    expect(event?.actorId).toBe(owner.id);
    const payload =
      typeof event?.payload === 'string' ? JSON.parse(event.payload) : (event?.payload ?? {});
    expect(payload).toMatchObject({
      title: 'Plan',
      versionId,
      newVersionId: restored.version.id,
      keptBefore: true,
    });
    // The words themselves are not copied into the trail.
    expect(JSON.stringify(payload)).not.toContain('First draft');
  });

  test('tells the live gateways, so editors with it open see the words change', async () => {
    const { owner, document, ws } = await documentWithHistory();
    const listener = postgres(TEST_URL, { max: 1, prepare: false, onnotice: () => {} });
    const heard: { documentId: string; seq: number }[] = [];
    const stop = await subscribeToDocumentUpdates(listener, (notice) => heard.push(notice));
    try {
      await restore(owner, ws, document.id, await idOf(document.id, 'First draft'));
      for (let i = 0; i < 50 && heard.length === 0; i++) await Bun.sleep(20);
      const { db } = await getHarness();
      const [edit] = await db
        .select({ seq: documentUpdates.seq })
        .from(documentUpdates)
        .where(eq(documentUpdates.documentId, document.id));
      expect(heard).toEqual([expect.objectContaining({ documentId: document.id, seq: edit!.seq })]);
    } finally {
      await stop();
      await listener.end({ timeout: 5 });
    }
  });
});

describe('who may restore', () => {
  test('a member may; a guest reads the history but may not restore', async () => {
    const { owner, document, ws, workspace } = await documentWithHistory();
    const member = await createActor('Member');
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, member, 'MEMBER');
    await addMember(owner, workspace.id, guest, 'GUEST');
    const versionId = await idOf(document.id, 'First draft');

    const listed = await request(`${ws}/documents/${document.id}/versions`, { actor: guest });
    expect(listed.statusCode).toBe(200);
    const read = await request(`${ws}/documents/${document.id}/versions/${versionId}`, {
      actor: guest,
    });
    expect(read.statusCode).toBe(200);

    const count = (await versionsOf(document.id)).length;
    expect((await restore(guest, ws, document.id, versionId)).statusCode).toBe(403);
    expect(await versionsOf(document.id)).toHaveLength(count);
    expect((await restore(member, ws, document.id, versionId)).statusCode).toBe(200);
  });

  test('someone outside the workspace, or naming it from theirs, is told it is not there', async () => {
    const { document, ws } = await documentWithHistory();
    const versionId = await idOf(document.id, 'First draft');
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    expect((await restore(stranger, ws, document.id, versionId)).statusCode).toBe(404);
    expect(
      (await restore(stranger, `/workspaces/${theirs.id}`, document.id, versionId)).statusCode,
    ).toBe(404);
  });

  test('a version of another document, or none, is not found', async () => {
    const { owner, document, ws, workspace } = await documentWithHistory();
    const { db } = await getHarness();
    const [other] = await db
      .insert(documents)
      .values({ workspaceId: workspace.id, title: 'Other', createdBy: owner.id })
      .returning();
    const versionId = await idOf(document.id, 'First draft');
    expect((await restore(owner, ws, other!.id, versionId)).statusCode).toBe(404);
    expect((await restore(owner, ws, document.id, 'not-a-version')).statusCode).toBe(404);
  });

  test('a document on a private board is not there for a member who is not on it', async () => {
    const { owner, document, ws, workspace } = await documentWithHistory();
    const outsider = await createActor('Outsider');
    await addMember(owner, workspace.id, outsider, 'MEMBER');
    const made = await request(`${ws}/projects`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Hush', key: 'HUSH', private: true },
    });
    expect(made.statusCode).toBe(201);
    const { db } = await getHarness();
    await db
      .update(documents)
      .set({ projectId: made.json().project.id })
      .where(eq(documents.id, document.id));
    const versionId = await idOf(document.id, 'First draft');
    expect(
      (await request(`${ws}/documents/${document.id}/versions`, { actor: outsider })).statusCode,
    ).toBe(404);
    expect((await restore(outsider, ws, document.id, versionId)).statusCode).toBe(404);
    expect((await restore(owner, ws, document.id, versionId)).statusCode).toBe(200);
  });

  test('someone else’s draft is not there, even for an admin', async () => {
    const { owner, workspace, ws } = await documentWithHistory();
    const writer = await createActor('Writer');
    await addMember(owner, workspace.id, writer, 'MEMBER');
    const { db } = await getHarness();
    const [draft] = await db
      .insert(documents)
      .values({
        workspaceId: workspace.id,
        title: 'Mine',
        createdBy: writer.id,
        draft: true,
        snapshot: textSnapshot('Now'),
      })
      .returning();
    await recordVersion(db, draft!.id, 'Earlier', new Date(Date.now() - 60 * MINUTE));
    const versionId = await idOf(draft!.id, 'Earlier');
    expect((await restore(owner, ws, draft!.id, versionId)).statusCode).toBe(404);
    expect((await restore(writer, ws, draft!.id, versionId)).statusCode).toBe(200);
  });
});
