import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  auditEvents,
  charterAgreements,
  documents,
  loadDocument,
  recordUpdate,
} from '@robis/database';
import { CHARTER_QUIET_MS, charterVersion } from '@robis/shared';
import { runCharterChangesScan } from '@robis/worker/charter-changes';
import { and, eq } from 'drizzle-orm';
import * as Y from 'yjs';
import {
  ACTOR_PASSWORD,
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
 * The team charter (D4): an admin makes a text document the workspace's
 * charter and the team is asked to agree; each person in the team agrees
 * to its words as they read them, recorded with the version (a fingerprint
 * of the words) and as a `charter.agreed` audit event. When the words
 * change, earlier agreements stop counting and, once the typing settles,
 * every member is asked again, once. Guests and agents never agree, and
 * another workspace sees and touches nothing. Agreements are personal
 * data: in the account copy, gone when the person leaves.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const WORDS = '# Team charter\n\n## Roles\n\nAna leads, Bo builds.\n';

type Person = { userId: string; name: string; agreedVersion: string | null };
type State = {
  charter: { documentId: string; version: string; people: Person[] } | null;
  mayChoose: boolean;
  mayAgree: boolean;
};

async function team() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const ana = await createActor('Ana');
  const bo = await createActor('Bo');
  const guest = await createActor('Guest');
  await addMember(owner, workspace.id, ana, 'MEMBER');
  await addMember(owner, workspace.id, bo, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  // A text document with words in it, started from a template as people do.
  const template = await request(`${ws}/document-templates`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Team charter', content: WORDS },
  });
  expect(template.statusCode).toBe(201);
  const started = await request(
    `${ws}/document-templates/${template.json().template.id}/documents`,
    { method: 'POST', actor: owner, payload: {} },
  );
  expect(started.statusCode).toBe(201);
  const documentId = started.json().document.id as string;
  const charter = `${ws}/documents/${documentId}/charter`;
  return { owner, workspace, ana, bo, guest, ws, documentId, charter };
}

const read = async (url: string, actor: Actor) => {
  const response = await request(url, { actor });
  expect(response.statusCode).toBe(200);
  return response.json() as State;
};

const choose = (url: string, actor: Actor) => request(url, { method: 'PUT', actor });

const agree = (url: string, actor: Actor, version: string) =>
  request(`${url}/agree`, { method: 'POST', actor, payload: { version } });

/** Type into the document as the live gateway stores an edit, words and all. */
async function type(documentId: string, words: string, authorId: string) {
  const { ownerDb } = await getHarness();
  const doc = await loadDocument(ownerDb, documentId);
  const before = Y.encodeStateVector(doc);
  doc.getText('content').insert(doc.getText('content').length, words);
  await recordUpdate(
    ownerDb,
    documentId,
    Y.encodeStateAsUpdate(doc, before),
    doc.getText('content').toString(),
    authorId,
  );
}

async function charterNotices(actor: Actor) {
  const response = await request('/notifications', { actor });
  expect(response.statusCode).toBe(200);
  return (
    response.json().notifications as {
      kind: string;
      entityId: string | null;
      payload: { documentId?: string; change?: string };
    }[]
  ).filter((notice) => notice.kind === 'charter');
}

describe('choosing a charter', () => {
  test('an admin makes a text document the charter; the team is asked, guests are not', async () => {
    const { owner, ana, bo, guest, charter, documentId } = await team();
    expect((await read(charter, owner)).charter).toBeNull();

    const chosen = await choose(charter, owner);
    expect(chosen.statusCode).toBe(200);
    const state = chosen.json() as State;
    expect(state.charter?.documentId).toBe(documentId);
    expect(state.charter?.version).toBe(await charterVersion(WORDS));
    // The people in the team, by name; never the guest.
    expect(state.charter?.people.map((p) => p.name).sort()).toEqual(['Ana', 'Bo', 'Owner']);

    for (const member of [ana, bo]) {
      const notices = await charterNotices(member);
      expect(notices).toHaveLength(1);
      expect(notices[0]?.payload).toMatchObject({ documentId, change: 'chosen' });
    }
    // Neither the admin who chose it nor the guest is asked.
    expect(await charterNotices(owner)).toHaveLength(0);
    expect(await charterNotices(guest)).toHaveLength(0);
    // The guest reads it, and is told they are not asked.
    const guestView = await read(charter, guest);
    expect(guestView.charter?.documentId).toBe(documentId);
    expect(guestView.mayAgree).toBe(false);
  });

  test('only an admin chooses, and only a published text document', async () => {
    const { owner, ana, ws, charter } = await team();
    expect((await choose(charter, ana)).statusCode).toBe(403);
    const board = await request(`${ws}/documents`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Sketch', kind: 'whiteboard' },
    });
    const refused = await choose(`${ws}/documents/${board.json().document.id}/charter`, owner);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('not_text');
  });

  test('choosing another document replaces the charter; stopping leaves the document', async () => {
    const { owner, workspace, ws, charter, documentId } = await team();
    await choose(charter, owner);
    const other = await request(`${ws}/documents`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Ground rules' },
    });
    const otherCharter = `${ws}/documents/${other.json().document.id}/charter`;
    expect((await choose(otherCharter, owner)).statusCode).toBe(200);
    expect((await read(charter, owner)).charter).toBeNull();

    const stopped = await request(otherCharter, { method: 'DELETE', actor: owner });
    expect(stopped.statusCode).toBe(200);
    expect((stopped.json() as State).charter).toBeNull();
    expect((await request(otherCharter, { method: 'DELETE', actor: owner })).statusCode).toBe(404);

    const { ownerDb } = await getHarness();
    const events = await ownerDb
      .select({ eventType: auditEvents.eventType })
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, workspace.id));
    const kinds = events.map((event) => event.eventType);
    expect(kinds.filter((kind) => kind === 'charter.chosen')).toHaveLength(2);
    expect(kinds).toContain('charter.cleared');
    const [still] = await ownerDb
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.id, documentId));
    expect(still?.id).toBe(documentId);
  });
});

describe('agreeing', () => {
  test('a member agrees to the words as they read; it is recorded with the version and audited', async () => {
    const { owner, ana, workspace, charter, documentId } = await team();
    await choose(charter, owner);
    const version = (await read(charter, ana)).charter!.version;

    const agreed = await agree(charter, ana, version);
    expect(agreed.statusCode).toBe(200);
    const mine = (agreed.json() as State).charter!.people.find((p) => p.userId === ana.id);
    expect(mine?.agreedVersion).toBe(version);

    // Agreeing again to the same words records nothing new.
    expect((await agree(charter, ana, version)).statusCode).toBe(200);

    const { ownerDb } = await getHarness();
    const events = await ownerDb
      .select({ payload: auditEvents.payload, actorId: auditEvents.actorId })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.workspaceId, workspace.id), eq(auditEvents.eventType, 'charter.agreed')),
      );
    expect(events).toHaveLength(1);
    expect(events[0]?.actorId).toBe(ana.id);
    expect(JSON.parse(events[0]!.payload)).toMatchObject({ version });

    const rows = await ownerDb
      .select()
      .from(charterAgreements)
      .where(eq(charterAgreements.documentId, documentId));
    expect(rows.map((row) => [row.userId, row.workspaceId, row.documentVersion])).toEqual([
      [ana.id, workspace.id, version],
    ]);
  });

  test('words that changed while someone read are refused, so nobody agrees to words unseen', async () => {
    const { owner, ana, charter, documentId } = await team();
    await choose(charter, owner);
    const seen = (await read(charter, ana)).charter!.version;
    await type(documentId, '\nBo also reviews.', owner.id);
    const refused = await agree(charter, ana, seen);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('charter_changed');
  });

  test('a document that is not the charter cannot be agreed to', async () => {
    const { ana, charter } = await team();
    const refused = await agree(charter, ana, await charterVersion(WORDS));
    expect(refused.statusCode).toBe(404);
  });

  test('a guest and an agent are refused', async () => {
    const { owner, guest, workspace, charter } = await team();
    await choose(charter, owner);
    const version = (await read(charter, owner)).charter!.version;
    expect((await agree(charter, guest, version)).statusCode).toBe(403);

    const agent = await request(`/workspaces/${workspace.id}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Note taker', role: 'MEMBER' },
    });
    expect(agent.statusCode).toBe(201);
    const refused = await request(`${charter}/agree`, {
      method: 'POST',
      headers: { authorization: `Bearer ${agent.json().token.secret}` },
      payload: { version },
    });
    expect(refused.statusCode).toBe(403);
    // An agent is never among the people asked.
    const people = (await read(charter, owner)).charter!.people;
    expect(people.map((p) => p.name)).not.toContain('Note taker');
  });

  test('another workspace neither reads nor agrees to the charter', async () => {
    const { owner, charter, documentId } = await team();
    await choose(charter, owner);
    const version = (await read(charter, owner)).charter!.version;
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Elsewhere');
    // Not a member of the charter's workspace: as if it were not there.
    expect((await request(charter, { actor: stranger })).statusCode).toBe(404);
    expect((await agree(charter, stranger, version)).statusCode).toBe(404);
    // Their own workspace, the same document id: not theirs to find.
    const through = `/workspaces/${theirs.id}/documents/${documentId}/charter`;
    expect((await request(through, { actor: stranger })).statusCode).toBe(404);
    expect((await agree(through, stranger, version)).statusCode).toBe(404);
    expect((await choose(through, stranger)).statusCode).toBe(404);
  });
});

describe('when the charter changes', () => {
  test('changing the charter asks every member again, once the typing settles', async () => {
    const { owner, ana, bo, guest, charter, documentId } = await team();
    await choose(charter, owner);
    const first = (await read(charter, owner)).charter!.version;
    for (const member of [owner, ana, bo]) {
      expect((await agree(charter, member, first)).statusCode).toBe(200);
    }
    expect(
      (await read(charter, owner)).charter!.people.every((p) => p.agreedVersion === first),
    ).toBe(true);

    // Someone changes the words, in two bursts of typing.
    await type(documentId, '\n## How often we meet\n\nMondays', ana.id);
    await type(documentId, ' at ten.', ana.id);

    // At once, nobody's agreement counts: everyone stands as changed since.
    const after = (await read(charter, bo)).charter!;
    expect(after.version).not.toBe(first);
    expect(after.people.every((p) => p.agreedVersion === first)).toBe(true);
    expect(after.people.some((p) => p.agreedVersion === after.version)).toBe(false);

    const { workerDb } = await getHarness();
    const askedBefore = new Map<string, number>();
    for (const member of [owner, ana, bo]) {
      askedBefore.set(member.id, (await charterNotices(member)).length);
    }
    // While it may still be being typed, nobody is told.
    await runCharterChangesScan(workerDb, new Date());
    for (const member of [owner, ana, bo]) {
      expect((await charterNotices(member)).length).toBe(askedBefore.get(member.id) ?? 0);
    }

    // Once it has been quiet a while, every member is asked again, once.
    const later = new Date(Date.now() + CHARTER_QUIET_MS + 60_000);
    await runCharterChangesScan(workerDb, later);
    await runCharterChangesScan(workerDb, new Date(later.getTime() + 60_000));
    for (const member of [owner, ana, bo]) {
      const changed = (await charterNotices(member)).filter((n) => n.payload.change === 'changed');
      expect(changed).toHaveLength(1);
      expect(changed[0]?.payload.documentId).toBe(documentId);
    }
    expect(await charterNotices(guest)).toHaveLength(0);

    // Agreeing to the new words counts again.
    expect((await agree(charter, ana, after.version)).statusCode).toBe(200);
    const now = (await read(charter, owner)).charter!;
    expect(now.people.find((p) => p.userId === ana.id)?.agreedVersion).toBe(after.version);
  });

  test('an edit that leaves the words as they read asks nobody', async () => {
    const { owner, ana, charter, documentId } = await team();
    await choose(charter, owner);
    const version = (await read(charter, owner)).charter!.version;
    await agree(charter, ana, version);
    // Only spaces at the end: nothing anyone can see changed.
    await type(documentId, '   \n\n', owner.id);
    expect((await read(charter, ana)).charter!.version).toBe(version);
    const { workerDb } = await getHarness();
    await runCharterChangesScan(workerDb, new Date(Date.now() + CHARTER_QUIET_MS + 60_000));
    expect((await charterNotices(ana)).filter((n) => n.payload.change === 'changed')).toHaveLength(
      0,
    );
  });
});

describe('agreements are personal data', () => {
  test('in the account copy, and gone when the person leaves the workspace', async () => {
    const { owner, ana, workspace, charter } = await team();
    await choose(charter, owner);
    const version = (await read(charter, ana)).charter!.version;
    await agree(charter, ana, version);

    const copy = await request('/me/export', {
      method: 'POST',
      actor: ana,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(copy.statusCode).toBe(200);
    expect(copy.json().charterAgreements).toEqual([
      expect.objectContaining({ workspace: workspace.name, document: 'Team charter', version }),
    ]);

    const left = await request(`/workspaces/${workspace.id}/members/me`, {
      method: 'DELETE',
      actor: ana,
    });
    expect(left.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    const kept = await ownerDb
      .select()
      .from(charterAgreements)
      .where(eq(charterAgreements.userId, ana.id));
    expect(kept).toHaveLength(0);
  });
});
