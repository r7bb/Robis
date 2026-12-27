import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  auditEvents,
  compactDocument,
  documents,
  recordAudit,
  recordUpdate,
  timeEntries,
} from '@robis/database';
import { CONTRIBUTION_FROM_TABLES, CONTRIBUTION_FROM_TRAIL, recordDigest } from '@robis/shared';
import { and, eq, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Contribution records (Milestone C): one person's record for a period,
 * worked out from the trail and the tables already kept. Done when: a
 * seeded history gives the answers worked out by hand below, each
 * category on its own and the ten rule applied; a person reads their own,
 * a member the team's, a guest neither and a stranger nothing; and the
 * file names a stretch of the trail that verifies, until one event in it is
 * changed, when the check names that event.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY = 86_400_000;

type Item = {
  at: string;
  kind: string | null;
  ref: { type: string; id?: string; key?: string; title?: string | null };
  written: { inserted: number; removed: number } | null;
  minutes: number | null;
};
type Category = {
  category: string;
  count: number | null;
  items: Item[];
  more: boolean;
  total: { inserted: number; removed: number; minutes: number } | null;
};
type ContributionRecord = {
  user: { id: string; name: string };
  from: string;
  to: string;
  timeZone: string;
  categories: Category[];
};

async function setUp() {
  const owner = await createActor('Olive');
  const ada = await createActor('Ada');
  const ben = await createActor('Ben');
  const guest = await createActor('Gus');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, ada, 'MEMBER');
  await addMember(owner, workspace.id, ben, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const project = await createProject(owner, workspace.id);
  return { owner, ada, ben, guest, workspace, project, ws: `/workspaces/${workspace.id}` };
}

async function file(
  actor: Actor,
  ws: string,
  projectId: string,
  title: string,
  assigneeId?: string,
) {
  const made = await request(`${ws}/projects/${projectId}/issues`, {
    method: 'POST',
    actor,
    payload: { title, ...(assigneeId ? { assigneeId } : {}) },
  });
  expect(made.statusCode).toBe(201);
  return made.json().issue.id as string;
}

async function move(actor: Actor, ws: string, issueId: string, status: string) {
  const moved = await request(`${ws}/issues/${issueId}`, {
    method: 'PATCH',
    actor,
    payload: { status },
  });
  expect(moved.statusCode).toBe(200);
}

async function comment(actor: Actor, ws: string, issueId: string, body: string) {
  const made = await request(`${ws}/issues/${issueId}/comments`, {
    method: 'POST',
    actor,
    payload: { body },
  });
  expect(made.statusCode).toBe(201);
}

async function record(actor: Actor, ws: string, query: Record<string, string> = {}) {
  const reply = await request(`${ws}/contribution?${new URLSearchParams(query)}`, { actor });
  expect(reply.statusCode).toBe(200);
  return reply.json() as ContributionRecord;
}

function category(got: ContributionRecord, name: string): Category {
  const found = got.categories.find((c) => c.category === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
}

/** The titles behind a category, oldest first, for comparing with the hand count. */
function titles(got: ContributionRecord, name: string): (string | null | undefined)[] {
  return category(got, name)
    .items.map((item) => item.ref.title)
    .reverse();
}

describe('the record, worked out by hand', () => {
  test('issues finished, filed, reviewed and unblocked', async () => {
    const { owner, ada, ben, ws, project } = await setUp();
    // Filed by Ada: three. A1 and A2 are hers; A3 is Ben's.
    const a1 = await file(ada, ws, project.id, 'A1', ada.id);
    const a2 = await file(ada, ws, project.id, 'A2', ada.id);
    const a3 = await file(ada, ws, project.id, 'A3', ben.id);
    // Filed by others for Ada and Ben: not hers to count as filed.
    const hers = await file(owner, ws, project.id, 'Hers', ada.id);
    const bens = await file(ben, ws, project.id, 'Bens', ben.id);
    const review = await file(ben, ws, project.id, 'Review me', ben.id);

    // A1 waits on Ben's work: finishing A1 unblocks him. A2 unblocks only Ada.
    for (const [blocked, blockerId] of [
      [bens, a1],
      [hers, a2],
    ] as const) {
      const linked = await request(`${ws}/issues/${blocked}/blocked-by`, {
        method: 'POST',
        actor: owner,
        payload: { blockerId },
      });
      expect(linked.statusCode).toBeLessThan(300);
    }

    // Finished: A1 (done twice, counted once) and A2 (Ben moved it, still
    // Ada's). A3 Ada moved to done, but it is Ben's.
    await move(ada, ws, a1, 'DONE');
    await move(ada, ws, a1, 'TODO');
    await move(ada, ws, a1, 'DONE');
    await move(ben, ws, a2, 'DONE');
    await move(ada, ws, a3, 'DONE');

    // Reviews: a comment while Ben's issue was in progress is not one; one
    // while it was in review is, and so is moving it on from review. A
    // comment on her own issue is not.
    await move(ben, ws, review, 'IN_PROGRESS');
    await comment(ada, ws, review, 'Early thought');
    await move(ben, ws, review, 'IN_REVIEW');
    await comment(ada, ws, review, 'Looks right to me');
    await move(ada, ws, review, 'DONE');
    await comment(ada, ws, a1, 'Note to self');

    const got = await record(ada, ws);
    expect(got.user).toEqual({ id: ada.id, name: 'Ada' });
    expect(titles(got, 'filed')).toEqual(['A1', 'A2', 'A3']);
    expect(titles(got, 'finished')).toEqual(['A1', 'A2']);
    expect(titles(got, 'unblocked')).toEqual(['A1']);
    expect(
      category(got, 'reviews')
        .items.map((item) => item.kind)
        .reverse(),
    ).toEqual(['comment', 'moved']);
    expect(titles(got, 'reviews')).toEqual(['Review me', 'Review me']);
    // Below ten: the list, never a figure.
    for (const c of got.categories) {
      expect(c.count).toBeNull();
      expect(c.total).toBeNull();
    }
    // Ben finished nothing of his own: A3 and Review me are his, moved by Ada.
    const bensRecord = await record(ben, ws);
    expect(titles(bensRecord, 'finished')).toEqual(['A3', 'Review me']);
    expect(titles(bensRecord, 'filed')).toEqual(['Bens', 'Review me']);
  });

  test('documents, decisions, answers, meetings, notes and time', async () => {
    const { owner, ada, ben, workspace, ws, project } = await setUp();
    const { db, ownerDb } = await getHarness();

    // Documents: Ada writes 5 then 6 characters in a shared document (one
    // edit folded, one still in the log), and 4 in her own draft.
    const [shared] = await db
      .insert(documents)
      .values({ workspaceId: workspace.id, title: 'Shared plan', createdBy: owner.id })
      .returning();
    const [draft] = await db
      .insert(documents)
      .values({ workspaceId: workspace.id, title: 'My draft', createdBy: ada.id, draft: true })
      .returning();
    const replica = new Y.Doc();
    const typed = async (documentId: string, doc: Y.Doc, words: string, authorId: string) => {
      const before = Y.encodeStateVector(doc);
      doc.getText('content').insert(doc.getText('content').length, words);
      await recordUpdate(db, documentId, Y.encodeStateAsUpdate(doc, before), undefined, authorId);
    };
    await typed(shared!.id, replica, 'Hello', ada.id);
    await compactDocument(db, shared!.id);
    await typed(shared!.id, replica, ' there', ada.id);
    await typed(shared!.id, replica, '!!', ben.id);
    await typed(draft!.id, new Y.Doc(), 'Mine', ada.id);

    // Decisions: one proposed by Ada, one by Ben.
    for (const [actor, action] of [
      [ada, 'decision.proposed'],
      [ben, 'decision.decided'],
    ] as const) {
      await ownerDb.transaction((tx) =>
        recordAudit(
          tx,
          { id: actor.id, kind: 'human' },
          {
            workspaceId: workspace.id,
            entityType: 'decision',
            entityId: crypto.randomUUID(),
            eventType: action,
            payload: { title: `Use Postgres (${actor.name})` },
          },
        ),
      );
    }

    // Answers: Ben asks in a space; Ada's reply is marked the answer.
    const space = await request(`${ws}/spaces`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Help desk', description: 'Ask anything' },
    });
    const thread = await request(`${ws}/spaces/${space.json().space.id}/threads`, {
      method: 'POST',
      actor: ben,
      payload: { kind: 'question', title: 'Which database?', body: 'For the new service.' },
    });
    const threadId = thread.json().thread.id as string;
    const answer = await request(`${ws}/space-threads/${threadId}/replies`, {
      method: 'POST',
      actor: ada,
      payload: { body: 'Postgres.' },
    });
    const solved = await request(`${ws}/space-threads/${threadId}/answer`, {
      method: 'PUT',
      actor: ben,
      payload: { replyId: answer.json().reply.id },
    });
    expect(solved.statusCode).toBe(200);

    // Meetings: Ada says yes to one and no to another; a third she said
    // yes to is called off. She saves the first one's notes twice.
    const meeting = async (title: string) => {
      const made = await request(`${ws}/meetings`, {
        method: 'POST',
        actor: owner,
        payload: { title, startsAt: new Date().toISOString(), attendeeIds: [ada.id] },
      });
      expect(made.statusCode).toBe(201);
      return made.json().meeting.id as string;
    };
    const respond = (meetingId: string, response: string) =>
      request(`${ws}/meetings/${meetingId}/response`, {
        method: 'POST',
        actor: ada,
        payload: { response },
      });
    const standUp = await meeting('Stand up');
    const planning = await meeting('Planning');
    const offsite = await meeting('Offsite');
    await respond(standUp, 'yes');
    await respond(planning, 'no');
    await respond(offsite, 'yes');
    const off = await request(`${ws}/meetings/${offsite}`, { method: 'DELETE', actor: owner });
    expect(off.statusCode).toBe(204);
    let basedOn: string | null = null;
    for (const notes of ['Agreed: ship Friday', 'Agreed: ship Friday. Ada to write it up']) {
      const saved = await request(`${ws}/meetings/${standUp}/notes`, {
        method: 'PUT',
        actor: ada,
        payload: { notes, basedOn },
      });
      expect(saved.statusCode).toBe(200);
      basedOn = saved.json().updatedAt;
    }

    // Time: eleven entries of 15 minutes, so the ten rule gives a figure;
    // one from before the period is not in it.
    const issueId = await file(ada, ws, project.id, 'Timed', ada.id);
    const today = new Date().toISOString().slice(0, 10);
    const longAgo = new Date(Date.now() - 60 * DAY).toISOString().slice(0, 10);
    await ownerDb.insert(timeEntries).values([
      ...Array.from({ length: 11 }, () => ({
        workspaceId: workspace.id,
        issueId,
        userId: ada.id,
        minutes: 15,
        spentOn: today,
      })),
      { workspaceId: workspace.id, issueId, userId: ada.id, minutes: 600, spentOn: longAgo },
    ]);

    const got = await record(ada, ws);
    const writing = category(got, 'documents').items.map((item) => [item.ref.title, item.written]);
    expect(writing).toEqual(
      expect.arrayContaining([
        ['Shared plan', { inserted: 11, removed: 0 }],
        ['My draft', { inserted: 4, removed: 0 }],
      ]),
    );
    expect(writing).toHaveLength(2);
    expect(category(got, 'decisions').items.map((item) => [item.kind, item.ref.title])).toEqual([
      ['decision.proposed', 'Use Postgres (Ada)'],
    ]);
    expect(category(got, 'answers').items.map((item) => [item.kind, item.ref.title])).toEqual([
      ['thread', 'Which database?'],
    ]);
    expect(titles(got, 'meetings')).toEqual(['Stand up']);
    expect(titles(got, 'meetingNotes')).toEqual(['Stand up']);
    const time = category(got, 'time');
    expect(time.count).toBe(11);
    expect(time.total?.minutes).toBe(165);
    expect(time.items.every((item) => item.minutes === 15)).toBe(true);

    // Ben, reading Ada's record, does not see her draft.
    const asBen = await record(ben, ws, { user: ada.id });
    expect(category(asBen, 'documents').items.map((item) => item.ref.title)).toEqual([
      'Shared plan',
    ]);
    // Asked for a longer period, the old entry counts too.
    const longer = await record(ada, ws, {
      from: new Date(Date.now() - 90 * DAY).toISOString().slice(0, 10),
      to: today,
    });
    expect(category(longer, 'time').total?.minutes).toBe(165 + 600);
  });

  test('an event outside the period is not in the record', async () => {
    const { ada, ws, project } = await setUp();
    const { ownerDb } = await getHarness();
    const old = await file(ada, ws, project.id, 'Old', ada.id);
    await file(ada, ws, project.id, 'New', ada.id);
    await ownerDb.transaction(async (tx) => {
      await tx.execute(sql`alter table audit_events disable trigger audit_events_append_only`);
      await tx
        .update(auditEvents)
        .set({ createdAt: new Date(Date.now() - 40 * DAY) })
        .where(and(eq(auditEvents.entityId, old), eq(auditEvents.eventType, 'issue.created')));
      await tx.execute(sql`alter table audit_events enable trigger audit_events_append_only`);
    });
    expect(titles(await record(ada, ws), 'filed')).toEqual(['New']);
  });

  test('days are counted on the clock of the zone asked for, not UTC', async () => {
    const { ada, ws, project } = await setUp();
    const { ownerDb } = await getHarness();
    // 03:00 UTC on the 10th is still the evening of the 9th in New York.
    const late = await file(ada, ws, project.id, 'Late on the 9th', ada.id);
    const noon = await file(ada, ws, project.id, 'Noon on the 10th', ada.id);
    const when = new Map([
      [late, new Date('2026-12-10T03:00:00.000Z')],
      [noon, new Date('2026-12-10T12:00:00.000Z')],
    ]);
    await ownerDb.transaction(async (tx) => {
      await tx.execute(sql`alter table audit_events disable trigger audit_events_append_only`);
      for (const [issueId, at] of when) {
        await tx
          .update(auditEvents)
          .set({ createdAt: at })
          .where(
            and(eq(auditEvents.entityId, issueId), eq(auditEvents.eventType, 'issue.created')),
          );
      }
      await tx.execute(sql`alter table audit_events enable trigger audit_events_append_only`);
    });
    const tenth = { from: '2026-12-10', to: '2026-12-10' };
    const ninth = { from: '2026-12-09', to: '2026-12-09' };
    const boston = { timeZone: 'America/New_York' };

    const utc = await record(ada, ws, tenth);
    expect(utc.timeZone).toBe('UTC');
    expect(titles(utc, 'filed')).toEqual(['Late on the 9th', 'Noon on the 10th']);
    const there = await record(ada, ws, { ...tenth, ...boston });
    expect(there.timeZone).toBe('America/New_York');
    expect(titles(there, 'filed')).toEqual(['Noon on the 10th']);
    expect(titles(await record(ada, ws, { ...ninth, ...boston }), 'filed')).toEqual([
      'Late on the 9th',
    ]);
    // A zone the runtime does not know is refused, not read as UTC.
    const bad = await request(
      `${ws}/contribution?${new URLSearchParams({ ...tenth, timeZone: 'Mars/Olympus' })}`,
      { actor: ada },
    );
    expect(bad.statusCode).toBe(400);
  });
});

describe('who may read it', () => {
  test('your own, a member the team’s, a guest neither, a stranger nothing', async () => {
    const { ada, ben, guest, ws } = await setUp();
    const stranger = await createActor('Stranger');
    const ask = (actor: Actor, query: Record<string, string> = {}) =>
      request(`${ws}/contribution?${new URLSearchParams(query)}`, { actor });

    expect((await ask(ada)).statusCode).toBe(200);
    expect((await ask(ben, { user: ada.id })).statusCode).toBe(200);
    expect((await ask(guest)).statusCode).toBe(403);
    expect((await ask(guest, { user: ada.id })).statusCode).toBe(403);
    expect((await ask(stranger, { user: ada.id })).statusCode).toBe(404);
    // Someone outside the workspace has no record in it, nor does a guest,
    // who is outside the team.
    expect((await ask(ben, { user: stranger.id })).statusCode).toBe(404);
    expect((await ask(ben, { user: guest.id })).statusCode).toBe(404);
    // And the file and the check are no different.
    expect((await request(`${ws}/contribution/export`, { actor: guest })).statusCode).toBe(403);
  });

  test('a period must run forwards and last a year at most', async () => {
    const { ada, ws } = await setUp();
    const ask = (from: string, to: string) =>
      request(`${ws}/contribution?${new URLSearchParams({ from, to })}`, { actor: ada });
    expect((await ask('2026-12-10', '2026-12-01')).statusCode).toBe(400);
    expect((await ask('2025-01-01', '2026-12-01')).statusCode).toBe(400);
    expect((await ask('2026-01-01', '2026-12-31')).statusCode).toBe(200);
  });
});

describe('the file and its check', () => {
  test('names the stretch of the trail it was built from, which verifies until an event in it changes', async () => {
    const { owner, ada, ws, project, workspace } = await setUp();
    const { ownerDb } = await getHarness();
    for (const title of ['One', 'Two', 'Three']) await file(ada, ws, project.id, title, ada.id);

    const exported = await request(`${ws}/contribution/export`, { actor: ada });
    expect(exported.statusCode).toBe(200);
    const body = exported.json() as {
      format: string;
      record: ContributionRecord;
      digest: { algorithm: string; value: string };
      audit: {
        covers: string[];
        notCovered: string[];
        range: { fromSeq: number; toSeq: number; toHash: string } | null;
        head: { seq: number; hash: string } | null;
      };
    };
    expect(body.format).toBe('robis-contribution');
    // The digest is of the record as it arrived, and says which parts the check covers.
    expect(body.digest).toEqual({ algorithm: 'sha256', value: await recordDigest(body.record) });
    expect(body.audit.covers).toEqual([...CONTRIBUTION_FROM_TRAIL]);
    expect(body.audit.notCovered).toEqual([...CONTRIBUTION_FROM_TABLES]);
    expect(titles(body.record, 'filed')).toEqual(['One', 'Two', 'Three']);
    const { range, head } = body.audit;
    expect(range).not.toBeNull();
    expect(head).not.toBeNull();
    // Everything in the workspace happened today, so the range is the whole trail.
    expect(range!.fromSeq).toBe(1);
    expect(range!.toSeq).toBe(head!.seq);
    expect(range!.toHash).toBe(head!.hash);

    const verify = (actor: Actor = ada) =>
      request(
        `${ws}/contribution/verify?${new URLSearchParams({
          fromSeq: String(range!.fromSeq),
          toSeq: String(range!.toSeq),
          toHash: range!.toHash,
        })}`,
        { actor },
      );
    const clean = await verify();
    expect(clean.statusCode).toBe(200);
    expect(clean.json() as unknown).toEqual({
      ok: true,
      checked: range!.toSeq - range!.fromSeq + 1,
      broken: null,
    });

    // Change one event in the middle of the range.
    const [target] = await ownerDb
      .select({ id: auditEvents.id, seq: auditEvents.seq })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.workspaceId, workspace.id), eq(auditEvents.eventType, 'issue.created')),
      )
      .orderBy(auditEvents.seq)
      .limit(1);
    await ownerDb.transaction(async (tx) => {
      await tx.execute(sql`alter table audit_events disable trigger audit_events_append_only`);
      await tx
        .update(auditEvents)
        .set({ payload: '{"title":"Not what was filed"}' })
        .where(eq(auditEvents.id, target!.id));
      await tx.execute(sql`alter table audit_events enable trigger audit_events_append_only`);
    });

    // A member is told which event and why, and nothing more.
    const broken = await verify();
    expect(broken.statusCode).toBe(200);
    expect(broken.json().ok).toBe(false);
    expect(broken.json().broken).toEqual({
      seq: target!.seq,
      eventId: null,
      reason: 'altered',
      detail: null,
    });
    // Someone who may read the audit trail is told its id and the detail too.
    const forOwner = await verify(owner);
    expect(forOwner.json().broken).toMatchObject({
      seq: target!.seq,
      eventId: target!.id,
      reason: 'altered',
    });
    expect(typeof forOwner.json().broken.detail).toBe('string');
  });

  test('a range that runs backwards is refused', async () => {
    const { ada, ws } = await setUp();
    const reply = await request(
      `${ws}/contribution/verify?fromSeq=5&toSeq=2&toHash=${'a'.repeat(64)}`,
      { actor: ada },
    );
    expect(reply.statusCode).toBe(400);
    expect(reply.json().error).toBe('bad_range');
  });

  test('a range too long, past the chain’s head or past safe numbers is refused', async () => {
    const { owner, ada, ben, ws, project } = await setUp();
    await file(ada, ws, project.id, 'One', ada.id);
    const hash = 'a'.repeat(64);
    const ask = (actor: Actor, fromSeq: string, toSeq: string) =>
      request(
        `${ws}/contribution/verify?${new URLSearchParams({ fromSeq, toSeq, toHash: hash })}`,
        { actor },
      );

    const tooLong = await ask(ada, '1', '50002');
    expect(tooLong.statusCode).toBe(400);
    expect(tooLong.json().error).toBe('range_too_large');

    // The trail here is a handful of events: a range ending far past them is refused.
    const pastHead = await ask(ben, '1', '5000');
    expect(pastHead.statusCode).toBe(400);
    expect(pastHead.json().error).toBe('bad_range');

    const unsafe = await ask(owner, '1', '9007199254740993');
    expect(unsafe.statusCode).toBe(400);
  });

  test('a workspace’s checks are limited together, not only each person’s', async () => {
    const { owner, ada, ben, workspace, ws, project } = await setUp();
    await file(ada, ws, project.id, 'One', ada.id);
    // Two people a minute each: enough people, in turn, reach the workspace's limit.
    const people: Actor[] = [owner, ada, ben];
    for (let i = 0; i < 3; i++) {
      const extra = await createActor(`Extra ${i}`);
      await addMember(owner, workspace.id, extra, 'MEMBER');
      people.push(extra);
    }
    const ask = (actor: Actor) =>
      request(`${ws}/contribution/verify?fromSeq=1&toSeq=1&toHash=${'a'.repeat(64)}`, { actor });
    const codes: number[] = [];
    for (const actor of people) {
      for (let i = 0; i < 2; i++) codes.push((await ask(actor)).statusCode);
    }
    // Ten in a minute for the workspace, two for each person.
    expect(codes.slice(0, 10).every((code) => code !== 429)).toBe(true);
    expect(codes.slice(10)).toEqual([429, 429]);
  });
});
