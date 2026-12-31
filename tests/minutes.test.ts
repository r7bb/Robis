import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { checkProofText, proofKeysFrom } from '@robis/api/proof-signing';
import {
  appendUpdate,
  auditEvents,
  compactDocument,
  documents,
  documentText,
  documentUpdates,
  documentVersions,
  isMinutesLocked,
  loadDocument,
  MinutesLockedError,
  meetingAgendaItems,
  meetings,
  minutes,
  minutesVersions,
  motions,
  recordUpdate,
  removeWorkspace,
  restoreVersion,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import { type MINUTES_CHECK_RESULTS, minutesStatement } from '@robis/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
  TEST_PROOF_SIGNING_KEY,
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * Minutes (organization mode, O5). The meeting's chair drafts them from
 * the record, edits and submits them; a motion at a later meeting approves
 * them, which fixes the text: hashed, signed with the proof key, kept as
 * version 1, and the document locked against every write. Only a
 * correcting motion, adopted, writes the next version, and the versions
 * before it stay as they were approved.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type View = {
  id: string;
  meetingId: string;
  state: 'draft' | 'submitted' | 'approved';
  version: number;
  document: { id: string; title: string };
  approvedAt: string | null;
  approvedBy: { motionId: string; meetingId: string; meetingTitle: string } | null;
  contentHash: string | null;
  check: { result: (typeof MINUTES_CHECK_RESULTS)[number] } | null;
  submittedHash: string | null;
  versions: { version: number; contentHash: string; signed: boolean }[];
};
type Answer = { minutes: View | null; you: { mayDraft: boolean } };

type Board = { motions: { id: string; state: string; minutes: unknown }[] };

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

async function addSeat(ws: string, owner: Actor, name: string, holder: Actor) {
  const made = await request(`${ws}/seats`, {
    method: 'POST',
    actor: owner,
    payload: { name, voting: true },
  });
  expect(made.statusCode).toBe(201);
  const seat = made.json().seat as { id: string; name: string };
  const term = await request(`${ws}/seats/${seat.id}/terms`, {
    method: 'POST',
    actor: owner,
    payload: { userId: holder.id },
  });
  expect(term.statusCode).toBe(201);
  return seat;
}

async function meeting(ws: string, chair: Actor, title: string, hoursAhead: number) {
  const made = await request(`${ws}/meetings`, {
    method: 'POST',
    actor: chair,
    payload: { title, startsAt: new Date(Date.now() + hoursAhead * 3_600_000) },
  });
  expect(made.statusCode).toBe(201);
  return made.json().meeting.id as string;
}

/**
 * A student senate with three voting seats; its January meeting, and the
 * one after it where minutes are approved, both organised by the chair;
 * a guest, an observer, an agent, a member with no part and a stranger.
 */
async function senate() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Student Senate');
  await turnOnOrganizationMode(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const chair = await createActor('Chair');
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const cy = await createActor('Cy');
  const member = await createActor('Mo');
  const guest = await createActor('Guest');
  const watcher = await createActor('Advisor');
  const stranger = await createActor('Stranger');
  for (const one of [chair, ana, ben, cy, member]) {
    await addMember(owner, workspace.id, one, 'MEMBER');
  }
  await addMember(owner, workspace.id, guest, 'GUEST');
  await addMember(owner, workspace.id, watcher, 'GUEST');
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(workspaceMembers)
    .set({ observerSince: new Date() })
    .where(
      and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, watcher.id)),
    );
  const president = await addSeat(ws, owner, 'President', ana);
  const treasurer = await addSeat(ws, owner, 'Treasurer', ben);
  const secretary = await addSeat(ws, owner, 'Secretary', cy);

  const agentMade = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Minutes bot', role: 'MEMBER' },
  });
  expect(agentMade.statusCode).toBe(201);
  const agent = { authorization: `Bearer ${agentMade.json().token.secret}` };

  const januaryId = await meeting(ws, chair, 'Senate, 12 January', 1);
  const februaryId = await meeting(ws, chair, 'Senate, 9 February', 24 * 28);
  return {
    owner,
    workspace,
    ws,
    chair,
    ana,
    ben,
    cy,
    member,
    guest,
    watcher,
    stranger,
    agent,
    seats: { president, treasurer, secretary },
    january: { id: januaryId, url: `${ws}/meetings/${januaryId}` },
    february: { id: februaryId, url: `${ws}/meetings/${februaryId}` },
  };
}

type Senate = Awaited<ReturnType<typeof senate>>;

const call = (
  url: string,
  actor: Actor,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'POST',
  payload?: object,
) => request(url, { method, actor, ...(payload ? { payload } : {}) });

async function ok<T>(response: Awaited<ReturnType<typeof request>>, status = 200): Promise<T> {
  if (response.statusCode !== status) {
    throw new Error(`Expected ${status}, got ${response.statusCode}: ${response.body}`);
  }
  return response.json() as T;
}

async function present(s: Senate, meetingUrl: string, people: Actor[]) {
  for (const person of people) {
    await ok(
      await call(`${meetingUrl}/attendance`, s.chair, 'PUT', { userId: person.id, present: true }),
    );
  }
}

/** Move a motion at a meeting, second it, debate it, vote by voice and close it adopted. */
async function adopt(s: Senate, meetingUrl: string, body: object) {
  await present(s, meetingUrl, [s.ana, s.ben, s.cy]);
  const moved = await ok<Board>(await call(`${meetingUrl}/motions`, s.ana, 'POST', body), 201);
  const id = moved.motions.at(-1)!.id;
  await ok(await call(`${s.ws}/motions/${id}/second`, s.ben, 'POST', {}));
  await ok(await call(`${s.ws}/motions/${id}/debate`, s.chair));
  await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'voice' }));
  const closed = await ok<Board>(
    await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {
      totals: { yes: 3, no: 0, abstain: 0 },
    }),
  );
  expect(closed.motions.find((m) => m.id === id)!.state).toBe('adopted');
  return id;
}

async function draft(s: Senate) {
  const answer = await ok<Answer>(await call(`${s.january.url}/minutes`, s.chair), 201);
  return answer.minutes!;
}

async function submitted(s: Senate) {
  const drafted = await draft(s);
  const answer = await ok<Answer>(await call(`${s.ws}/minutes/${drafted.id}/submit`, s.chair));
  expect(answer.minutes!.state).toBe('submitted');
  return answer.minutes!;
}

async function approved(s: Senate) {
  const sent = await submitted(s);
  const motionId = await adopt(s, s.february.url, {
    minutes: { id: sent.id, action: 'approve' },
  });
  const answer = await ok<Answer>(await call(`${s.january.url}/minutes`, s.chair, 'GET'));
  return { view: answer.minutes!, motionId };
}

async function textOf(documentId: string) {
  const { db } = await getHarness();
  return documentText(await loadDocument(db, documentId));
}

/** An edit as the editor makes one: words added at the end of the shared text. */
async function editFor(documentId: string, words: string) {
  const { db } = await getHarness();
  const doc = await loadDocument(db, documentId);
  const before = Y.encodeStateVector(doc);
  const content = doc.getText('content');
  content.insert(content.length, words);
  return Y.encodeStateAsUpdate(doc, before);
}

/** Minutes' guards in the database, by table, as migration 0239 (and 0237) names them. */
const GUARDS = [
  ['document_updates', 'document_updates_minutes_lock'],
  ['document_updates', 'document_updates_minutes_guard'],
  ['documents', 'documents_minutes_guard'],
  ['minutes', 'minutes_approved_guard'],
  ['minutes_versions', 'minutes_versions_kept'],
] as const;

/**
 * Change the tables as someone able to lift the lock would: the database's
 * owner, the guards turned off for one transaction. What the check on
 * read is for.
 */
async function pastTheLock(change: (tx: Tx) => Promise<unknown>) {
  const { ownerDb } = await getHarness();
  await ownerDb.transaction(async (tx) => {
    for (const [table, trigger] of GUARDS) {
      await tx.execute(sql.raw(`alter table ${table} disable trigger ${trigger}`));
    }
    await change(tx);
    for (const [table, trigger] of GUARDS) {
      await tx.execute(sql.raw(`alter table ${table} enable trigger ${trigger}`));
    }
  });
}

async function trail(entityId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
    .from(auditEvents)
    .where(and(eq(auditEvents.entityType, 'minutes'), eq(auditEvents.entityId, entityId)))
    .orderBy(asc(auditEvents.seq));
  return rows.map((row) => ({ ...row, payload: JSON.parse(row.payload) }));
}

describe('drafting', () => {
  test('the chair drafts minutes from the record: attendance, quorum, agenda, motions and decisions', async () => {
    const s = await senate();
    await ok(await call(s.january.url, s.chair, 'PATCH', { agenda: '1. Spring fair' }));
    await adopt(s, s.january.url, { text: 'Hold the spring fair on the lawn.' });

    const drafted = await draft(s);
    expect(drafted.state).toBe('draft');
    expect(drafted.document.title).toBe('Minutes: Senate, 12 January');
    const text = await textOf(drafted.document.id);
    expect(text).toStartWith('# Minutes: Senate, 12 January');
    expect(text).toContain('## Agenda\n\n1. Spring fair');
    expect(text).toContain('Present: Ana, Ben, Cy.');
    expect(text).toContain('Quorum: 3 of 3 voting seats present, 2 needed. Quorum was met.');
    expect(text).toContain('> Hold the spring fair on the lawn.');
    expect(text).toContain('Moved by President (Ana); seconded by Treasurer (Ben).');
    expect(text).toContain('Voted on by voice vote: adopted. 3 yes, 0 no, 0 abstaining.');
    expect(text).toMatch(/- DEC-\d+: Hold the spring fair on the lawn\./);

    // One set of minutes per meeting.
    const again = await call(`${s.january.url}/minutes`, s.chair);
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('minutes_exist');

    expect((await trail(drafted.id)).map((e) => e.eventType)).toEqual(['minutes.drafted']);
  });

  test('follow the agenda: its items numbered in order, never a linked document’s title', async () => {
    const s = await senate();
    const doc = await ok<{ document: { id: string } }>(
      await call(`${s.ws}/documents`, s.chair, 'POST', { title: 'Confidential salary review' }),
      201,
    );
    await ok(await call(s.january.url, s.chair, 'PATCH', { agenda: 'Papers went out on Monday.' }));
    await ok(
      await call(`${s.january.url}/agenda`, s.chair, 'PUT', {
        items: [
          { title: 'Apologies', purpose: 'information' },
          {
            title: 'Budget for 2027',
            purpose: 'decision',
            minutes: 20,
            presenterId: s.ana.id,
            documentId: doc.document.id,
          },
          { title: 'Any other business', minutes: 1 },
        ],
      }),
    );

    const text = await textOf((await draft(s)).document.id);
    expect(text).toContain(
      '## Agenda\n\nPapers went out on Monday.\n\n1. Apologies (For information)\n2. Budget for 2027 (For decision, 20 minutes, presented by Ana)\n3. Any other business (For discussion, 1 minute)\n\n## Notes and reports',
    );
    expect(text).not.toContain('Confidential salary review');
  });

  test('an item run in the meeting says what it took; one never run reads as planned', async () => {
    const s = await senate();
    const set = await call(`${s.january.url}/agenda`, s.chair, 'PUT', {
      items: [
        { title: 'Budget for 2027', purpose: 'decision', minutes: 20, presenterId: s.ana.id },
        { title: 'Any other business', minutes: 5 },
      ],
    });
    const [budget] = (await ok<{ items: { id: string }[] }>(set)).items;
    const { ownerDb } = await getHarness();
    const started = new Date(Date.UTC(2030, 0, 12, 18, 0));
    await ownerDb
      .update(meetingAgendaItems)
      .set({ startedAt: started, endedAt: new Date(started.getTime() + 24 * 60_000) })
      .where(eq(meetingAgendaItems.id, budget!.id));

    const text = await textOf((await draft(s)).document.id);
    expect(text).toContain(
      '1. Budget for 2027 (For decision, 20 minutes, presented by Ana; took 24 minutes)\n2. Any other business (For discussion, 5 minutes)\n',
    );
  });

  test('in the drafter’s language', async () => {
    const s = await senate();
    const { ownerDb } = await getHarness();
    await ownerDb.update(users).set({ locale: 'es' }).where(eq(users.id, s.chair.id));
    const drafted = await draft(s);
    expect(drafted.document.title).toBe('Actas: Senate, 12 January');
    expect(await textOf(drafted.document.id)).toContain('## Orden del día');
  });

  test('never holds a secret ballot’s choices, nor a breakdown of fewer than three votes', async () => {
    const s = await senate();
    await present(s, s.january.url, [s.ana, s.ben, s.cy]);
    const run = async (
      text: string,
      method: string,
      votes: [Actor, string][],
      totals?: { yes: number; no: number; abstain: number },
    ) => {
      const moved = await ok<Board>(
        await call(`${s.january.url}/motions`, s.ana, 'POST', { text }),
        201,
      );
      const id = moved.motions.at(-1)!.id;
      await ok(await call(`${s.ws}/motions/${id}/second`, s.ben, 'POST', {}));
      await ok(await call(`${s.ws}/motions/${id}/debate`, s.chair));
      await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method }));
      for (const [who, vote] of votes) {
        await ok(await call(`${s.ws}/motions/${id}/votes`, who, 'POST', { vote }));
      }
      await ok(
        await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', totals ? { totals } : {}),
      );
    };
    // Two hands up: too few to show how the votes fell.
    await run('Elect an events officer.', 'hands', [], { yes: 2, no: 0, abstain: 0 });
    await run('Buy a new banner.', 'secret', [
      [s.ana, 'no'],
      [s.ben, 'yes'],
      [s.cy, 'yes'],
    ]);
    await run('Paint the hall.', 'roll_call', [
      [s.ana, 'no'],
      [s.ben, 'yes'],
      [s.cy, 'yes'],
    ]);

    const text = await textOf((await draft(s)).document.id);
    expect(text).toContain(
      'Voted on by show of hands: adopted. Too few votes to show a breakdown.',
    );
    expect(text).toContain('Voted on by secret ballot: adopted. 2 yes, 1 no, 0 abstaining.');
    // The roll call names its votes, and only its own.
    expect(text).toContain('President: no; Secretary: yes; Treasurer: yes.');
    expect(text.match(/President: /g)).toHaveLength(1);
    expect(text).not.toContain('2 yes, 0 no');
  });

  test('name the seats that declared an interest and did not vote', async () => {
    const s = await senate();
    await present(s, s.january.url, [s.ana, s.ben, s.cy]);
    const moved = await ok<Board>(
      await call(`${s.january.url}/motions`, s.ana, 'POST', { text: 'Hire the band.' }),
      201,
    );
    const id = moved.motions.at(-1)!.id;
    await ok(await call(`${s.ws}/motions/${id}/second`, s.ben, 'POST', {}));
    await ok(await call(`${s.ws}/motions/${id}/debate`, s.chair));
    await ok(
      await call(`${s.ws}/motions/${id}/interests`, s.cy, 'POST', { note: 'I play in the band.' }),
    );
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'roll_call' }));
    for (const voter of [s.ana, s.ben]) {
      await ok(await call(`${s.ws}/motions/${id}/votes`, voter, 'POST', { vote: 'yes' }));
    }
    await ok(await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {}));

    const text = await textOf((await draft(s)).document.id);
    expect(text).toContain('President: yes; Treasurer: yes.');
    expect(text).toContain('- Declared an interest and did not vote: Secretary.');
  });
});

describe('who may draft and submit', () => {
  test('a stranger or an old observer finds nothing; a guest, an agent or another member may not', async () => {
    const s = await senate();
    for (const path of [`${s.january.url}/minutes`]) {
      expect((await call(path, s.stranger, 'GET')).statusCode).toBe(404);
      expect((await call(path, s.stranger)).statusCode).toBe(404);
      // A seat still marked as a course's observer opens nothing.
      expect((await call(path, s.watcher, 'GET')).statusCode).toBe(404);
    }
    for (const actor of [s.guest, s.member, s.ana]) {
      const refused = await call(`${s.january.url}/minutes`, actor);
      expect(refused.statusCode).toBe(403);
    }
    const byAgent = await request(`${s.january.url}/minutes`, {
      method: 'POST',
      headers: s.agent,
    });
    expect(byAgent.statusCode).toBe(403);

    // A guest reads the meeting, so reads its minutes; may not draft them.
    const read = await ok<Answer>(await call(`${s.january.url}/minutes`, s.guest, 'GET'));
    expect(read).toEqual({ minutes: null, you: { mayDraft: false } });
    expect(
      (await ok<Answer>(await call(`${s.january.url}/minutes`, s.chair, 'GET'))).you.mayDraft,
    ).toBe(true);

    const drafted = await draft(s);
    expect((await call(`${s.ws}/minutes/${drafted.id}/submit`, s.stranger)).statusCode).toBe(404);
    for (const actor of [s.guest, s.member, s.ana]) {
      expect((await call(`${s.ws}/minutes/${drafted.id}/submit`, actor)).statusCode).toBe(403);
    }
    const agentSubmit = await request(`${s.ws}/minutes/${drafted.id}/submit`, {
      method: 'POST',
      headers: s.agent,
    });
    expect(agentSubmit.statusCode).toBe(403);
    // An admin chairs any meeting, so may submit.
    const byAdmin = await ok<Answer>(await call(`${s.ws}/minutes/${drafted.id}/submit`, s.owner));
    expect(byAdmin.minutes!.state).toBe('submitted');
    const twice = await call(`${s.ws}/minutes/${drafted.id}/submit`, s.chair);
    expect(twice.statusCode).toBe(409);
  });

  test('another workspace’s minutes are not there, by id or by motion', async () => {
    const s = await senate();
    const drafted = await submitted(s);
    const other = await createWorkspace(s.owner, 'Elsewhere');
    await turnOnOrganizationMode(s.owner, other.id);
    const away = `/workspaces/${other.id}`;
    expect((await call(`${away}/minutes/${drafted.id}/submit`, s.owner)).statusCode).toBe(404);
    expect((await call(`${away}/minutes`, s.owner, 'GET')).json().minutes).toEqual([]);
    // A motion here naming minutes from elsewhere finds none.
    const otherSeat = await addSeat(away, s.owner, 'Chair', s.owner);
    expect(otherSeat.id).toBeTruthy();
    const laterThere = await meeting(away, s.owner, 'Later', 24 * 40);
    const refused = await call(`${away}/meetings/${laterThere}/motions`, s.owner, 'POST', {
      minutes: { id: drafted.id, action: 'approve' },
    });
    expect(refused.statusCode).toBe(404);
  });
});

describe('approval by motion', () => {
  test('a motion at a later meeting approves them: hashed, signed, kept as version 1, and locked', async () => {
    const s = await senate();
    const { view, motionId } = await approved(s);
    expect(view.state).toBe('approved');
    expect(view.version).toBe(1);
    expect(view.approvedBy).toEqual({
      motionId,
      meetingId: s.february.id,
      meetingTitle: 'Senate, 9 February',
    });
    const text = await textOf(view.document.id);
    expect(view.contentHash).toBe(sha256(text));
    expect(view.check).toEqual({ result: 'intact' });

    const { ownerDb } = await getHarness();
    const [row] = await ownerDb.select().from(minutes).where(eq(minutes.id, view.id));
    expect(row!.approvedByMotionId).toBe(motionId);
    const keys = proofKeysFrom(TEST_PROOF_SIGNING_KEY, '');
    expect(row!.keyId).toBe(keys.signer!.keyId);
    const statement = minutesStatement({
      minutesId: view.id,
      version: 1,
      contentHash: sha256(text),
      approvedAt: row!.approvedAt!.toISOString(),
    });
    expect(
      checkProofText(keys, statement, row!.keyId!, row!.signature!, row!.approvedAt!.toISOString()),
    ).toEqual({ ok: true, keyId: keys.signer!.keyId });

    const kept = await ownerDb
      .select()
      .from(minutesVersions)
      .where(eq(minutesVersions.minutesId, view.id));
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ version: 1, text, contentHash: sha256(text), motionId });

    const events = await trail(view.id);
    expect(events.map((e) => e.eventType)).toEqual([
      'minutes.drafted',
      'minutes.submitted',
      'minutes.approved',
    ]);
    expect(events[2]!.payload).toMatchObject({ contentHash: sha256(text), version: 1, motionId });
  });

  test('is moved only at a later meeting, only once submitted, and one motion at a time', async () => {
    const s = await senate();
    const drafted = await draft(s);
    await present(s, s.february.url, [s.ana]);
    const early = await call(`${s.february.url}/motions`, s.ana, 'POST', {
      minutes: { id: drafted.id, action: 'approve' },
    });
    expect(early.statusCode).toBe(409);
    expect(early.json().error).toBe('minutes_not_submitted');

    await ok(await call(`${s.ws}/minutes/${drafted.id}/submit`, s.chair));
    const same = await call(`${s.january.url}/motions`, s.ana, 'POST', {
      minutes: { id: drafted.id, action: 'approve' },
    });
    expect(same.statusCode).toBe(409);
    expect(same.json().error).toBe('not_a_later_meeting');

    const first = await call(`${s.february.url}/motions`, s.ana, 'POST', {
      minutes: { id: drafted.id, action: 'approve' },
    });
    expect(first.statusCode).toBe(201);
    const second = await call(`${s.february.url}/motions`, s.ben, 'POST', {
      minutes: { id: drafted.id, action: 'approve' },
    });
    expect(second.statusCode).toBe(409);
    expect(second.json().error).toBe('minutes_motion_open');

    // Not yet approved: nothing to correct.
    const early2 = await call(`${s.february.url}/motions`, s.ben, 'POST', {
      minutes: { id: drafted.id, action: 'correct', text: 'Something else.' },
    });
    expect(early2.statusCode).toBe(409);
  });

  test('a failed approval leaves them submitted, and the chair takes them back to draft to edit', async () => {
    const s = await senate();
    const sent = await submitted(s);
    await present(s, s.february.url, [s.ana, s.ben, s.cy]);
    const moved = await ok<Board>(
      await call(`${s.february.url}/motions`, s.ana, 'POST', {
        minutes: { id: sent.id, action: 'approve' },
      }),
      201,
    );
    const id = moved.motions.at(-1)!.id;
    await ok(await call(`${s.ws}/motions/${id}/second`, s.ben, 'POST', {}));
    await ok(await call(`${s.ws}/motions/${id}/debate`, s.chair));
    // Not while the motion is open.
    const tooSoon = await call(`${s.ws}/minutes/${sent.id}/withdraw`, s.chair);
    expect(tooSoon.statusCode).toBe(409);
    expect(tooSoon.json().error).toBe('minutes_motion_open');
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'voice' }));
    await ok(
      await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {
        totals: { yes: 0, no: 3, abstain: 0 },
      }),
    );
    const view = (await ok<Answer>(await call(`${s.january.url}/minutes`, s.chair, 'GET')))
      .minutes!;
    expect(view.state).toBe('submitted');
    // Still frozen as submitted.
    const { db } = await getHarness();
    const frozen = await appendUpdate(
      db,
      sent.document.id,
      await editFor(sent.document.id, '\nA late line.'),
    ).catch((e) => e);
    expect(frozen).toBeInstanceOf(MinutesLockedError);
    expect((frozen as MinutesLockedError).state).toBe('submitted');

    // Only the chair takes them back.
    expect((await call(`${s.ws}/minutes/${sent.id}/withdraw`, s.ana)).statusCode).toBe(403);
    const back = await ok<Answer>(await call(`${s.ws}/minutes/${sent.id}/withdraw`, s.chair));
    expect(back.minutes).toMatchObject({ state: 'draft', submittedAt: null, submittedHash: null });
    await appendUpdate(db, sent.document.id, await editFor(sent.document.id, '\nA late line.'));
    expect(await textOf(sent.document.id)).toEndWith('A late line.');
    expect((await trail(sent.id)).map((e) => e.eventType)).toEqual([
      'minutes.drafted',
      'minutes.submitted',
      'minutes.withdrawn',
    ]);
  });
});

describe('what a motion about minutes names (review H1, H2)', () => {
  test('Robis writes its words, naming the submitted text’s hash; a text of the mover’s own is refused', async () => {
    const s = await senate();
    const sent = await submitted(s);
    const text = await textOf(sent.document.id);
    expect(sent.submittedHash).toBe(sha256(text));
    await present(s, s.february.url, [s.ana]);
    const chosen = await call(`${s.february.url}/motions`, s.ana, 'POST', {
      text: 'That anything at all be approved.',
      minutes: { id: sent.id, action: 'approve' },
    });
    expect(chosen.statusCode).toBe(400);
    expect(chosen.json().error).toBe('motion_text_generated');
    const moved = await ok<Board>(
      await call(`${s.february.url}/motions`, s.ana, 'POST', {
        minutes: { id: sent.id, action: 'approve' },
      }),
      201,
    );
    const motion = moved.motions.at(-1)! as Board['motions'][number] & {
      text: string;
      minutes: { textHash: string; text: string | null; documentId: string };
    };
    expect(motion.text).toBe(
      `That the minutes of Senate, 12 January, as submitted (SHA-256 ${sha256(text).slice(0, 16)}), be approved.`,
    );
    expect(motion.minutes).toMatchObject({
      textHash: sha256(text),
      text: null,
      documentId: sent.document.id,
    });
    // A plain motion still needs its words.
    const wordless = await call(`${s.february.url}/motions`, s.ben, 'POST', {});
    expect(wordless.statusCode).toBe(400);
  });

  test('a correction’s text and hash are shown to everyone who reads the meeting, and checked again on adoption', async () => {
    const s = await senate();
    const { view } = await approved(s);
    const first = await textOf(view.document.id);
    const corrected = first.replace('No notes were taken.', 'The fair raised 300.');
    const march = await meeting(s.ws, s.chair, 'Senate, 9 March', 24 * 56);
    const marchUrl = `${s.ws}/meetings/${march}`;
    await present(s, marchUrl, [s.ana, s.ben, s.cy]);
    const moved = await ok<Board>(
      await call(`${marchUrl}/motions`, s.ana, 'POST', {
        minutes: { id: view.id, action: 'correct', text: corrected },
      }),
      201,
    );
    const id = moved.motions.at(-1)!.id;
    // A guest reads the meeting, and so the correction, whole, with its hash.
    const seen = await ok<{
      motions: { id: string; minutes: { text: string; textHash: string } }[];
    }>(await call(`${marchUrl}/motions`, s.guest, 'GET'));
    expect(seen.motions.find((m) => m.id === id)!.minutes).toMatchObject({
      text: corrected,
      textHash: sha256(corrected),
    });

    // The words changed after the motion was moved, behind the app's back: refused on adoption.
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(motions)
      .set({ minutesText: `${corrected} And more.` })
      .where(eq(motions.id, id));
    await ok(await call(`${s.ws}/motions/${id}/second`, s.ben, 'POST', {}));
    await ok(await call(`${s.ws}/motions/${id}/debate`, s.chair));
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'voice' }));
    const refused = await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {
      totals: { yes: 3, no: 0, abstain: 0 },
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('minutes_changed');
    expect(await textOf(view.document.id)).toBe(first);
    const still = (await ok<Answer>(await call(`${s.january.url}/minutes`, s.chair, 'GET')))
      .minutes!;
    expect(still.version).toBe(1);
  });

  test('an approval is refused if the submitted text was changed behind the app’s back', async () => {
    const s = await senate();
    const sent = await submitted(s);
    await present(s, s.february.url, [s.ana, s.ben, s.cy]);
    const moved = await ok<Board>(
      await call(`${s.february.url}/motions`, s.ana, 'POST', {
        minutes: { id: sent.id, action: 'approve' },
      }),
      201,
    );
    const id = moved.motions.at(-1)!.id;
    await pastTheLock(async (tx) =>
      tx
        .insert(documentUpdates)
        .values({ documentId: sent.document.id, update: await editFor(sent.document.id, '!') }),
    );
    await ok(await call(`${s.ws}/motions/${id}/second`, s.ben, 'POST', {}));
    await ok(await call(`${s.ws}/motions/${id}/debate`, s.chair));
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'voice' }));
    const refused = await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {
      totals: { yes: 3, no: 0, abstain: 0 },
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('minutes_changed');
  });

  test('the later-meeting rule is checked again on adoption', async () => {
    const s = await senate();
    const sent = await submitted(s);
    await present(s, s.february.url, [s.ana, s.ben, s.cy]);
    const moved = await ok<Board>(
      await call(`${s.february.url}/motions`, s.ana, 'POST', {
        minutes: { id: sent.id, action: 'approve' },
      }),
      201,
    );
    const id = moved.motions.at(-1)!.id;
    await ok(await call(`${s.ws}/motions/${id}/second`, s.ben, 'POST', {}));
    await ok(await call(`${s.ws}/motions/${id}/debate`, s.chair));
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'voice' }));
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetings)
      .set({ startsAt: new Date(Date.now() - 24 * 3_600_000) })
      .where(eq(meetings.id, s.february.id));
    const refused = await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {
      totals: { yes: 3, no: 0, abstain: 0 },
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('not_a_later_meeting');
  });
});

describe('submitted minutes are frozen (review H2, L3, L4)', () => {
  test('every write to their document answers 409 minutes_submitted', async () => {
    const s = await senate();
    const sent = await submitted(s);
    const doc = `${s.ws}/documents/${sent.document.id}`;
    const before = await textOf(sent.document.id);
    for (const [method, path, body] of [
      ['PATCH', doc, { title: 'Better minutes' }],
      ['DELETE', doc, undefined],
    ] as const) {
      const refused = await call(path, s.owner, method, body);
      expect(refused.statusCode).toBe(409);
      expect(refused.json().error).toBe('minutes_submitted');
    }
    const { db, gatewayDb } = await getHarness();
    const edit = await editFor(sent.document.id, ' More.');
    expect(appendUpdate(db, sent.document.id, edit)).rejects.toBeInstanceOf(MinutesLockedError);
    const gateway = await recordUpdate(gatewayDb, sent.document.id, edit, 'x', null).catch(
      (e) => e,
    );
    expect(isMinutesLocked(gateway)).toBe(true);
    expect(await textOf(sent.document.id)).toBe(before);
  });

  test('not submitted at a cancelled meeting, and not drafted while a vote is under way', async () => {
    const s = await senate();
    const drafted = await draft(s);
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetings)
      .set({ canceledAt: new Date() })
      .where(eq(meetings.id, s.january.id));
    const refused = await call(`${s.ws}/minutes/${drafted.id}/submit`, s.chair);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('meeting_canceled');

    await present(s, s.february.url, [s.ana, s.ben, s.cy]);
    const moved = await ok<Board>(
      await call(`${s.february.url}/motions`, s.ana, 'POST', { text: 'Buy chairs.' }),
      201,
    );
    const id = moved.motions.at(-1)!.id;
    await ok(await call(`${s.ws}/motions/${id}/second`, s.ben, 'POST', {}));
    await ok(await call(`${s.ws}/motions/${id}/debate`, s.chair));
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'roll_call' }));
    const voting = await call(`${s.february.url}/minutes`, s.chair);
    expect(voting.statusCode).toBe(409);
    expect(voting.json().error).toBe('motion_voting');
  });
});

describe('the database guards approved minutes (review L1, L2)', () => {
  /** Approved minutes whose document still has an edit in its log, kept from when it was a draft. */
  async function approvedWithLog() {
    const s = await senate();
    const drafted = await draft(s);
    const { db } = await getHarness();
    await appendUpdate(db, drafted.document.id, await editFor(drafted.document.id, '\nSigned.'));
    await ok(await call(`${s.ws}/minutes/${drafted.id}/submit`, s.chair));
    await adopt(s, s.february.url, { minutes: { id: drafted.id, action: 'approve' } });
    return { s, minutesId: drafted.id, documentId: drafted.document.id };
  }

  test('their update log, snapshot, title, row and versions refuse a change by any role', async () => {
    const { minutesId, documentId } = await approvedWithLog();
    const before = await textOf(documentId);
    const { db, gatewayDb, ownerDb } = await getHarness();
    const refusals = [
      db.delete(documentUpdates).where(eq(documentUpdates.documentId, documentId)),
      gatewayDb.delete(documentUpdates).where(eq(documentUpdates.documentId, documentId)),
      db
        .update(documentUpdates)
        .set({ update: new Uint8Array([0]) })
        .where(eq(documentUpdates.documentId, documentId)),
      db.update(documents).set({ title: 'Renamed' }).where(eq(documents.id, documentId)),
      ownerDb
        .update(documents)
        .set({ snapshot: new Uint8Array([0, 0]) })
        .where(eq(documents.id, documentId)),
      ownerDb.update(minutes).set({ state: 'draft' }).where(eq(minutes.id, minutesId)),
      ownerDb.delete(minutes).where(eq(minutes.id, minutesId)),
      ownerDb
        .update(minutesVersions)
        .set({ text: 'Forged.' })
        .where(eq(minutesVersions.minutesId, minutesId)),
      ownerDb.delete(minutesVersions).where(eq(minutesVersions.minutesId, minutesId)),
    ];
    for (const attempt of refusals) {
      const error = await attempt.then(
        () => null,
        (e: unknown) => e,
      );
      expect(isMinutesLocked(error)).toBe(true);
    }
    // Deleting their meeting or document outright is refused by the keys.
    const meetingGone = await ownerDb
      .delete(meetings)
      .where(eq(meetings.id, (await minutesRow(minutesId)).meetingId))
      .then(
        () => null,
        (e: unknown) => e,
      );
    expect(meetingGone).not.toBeNull();
    expect(await textOf(documentId)).toBe(before);
  });

  test('compaction still folds their log, keeping the words', async () => {
    const { documentId } = await approvedWithLog();
    const before = await textOf(documentId);
    const { db, ownerDb } = await getHarness();
    await compactDocument(db, documentId);
    expect(
      await ownerDb
        .select({ seq: documentUpdates.seq })
        .from(documentUpdates)
        .where(eq(documentUpdates.documentId, documentId)),
    ).toEqual([]);
    expect(await textOf(documentId)).toBe(before);
  });

  test('a draft’s document is deleted with its minutes; a workspace goes with approved minutes in it', async () => {
    const s = await senate();
    const drafted = await draft(s);
    const removed = await call(`${s.ws}/documents/${drafted.document.id}`, s.owner, 'DELETE');
    expect(removed.statusCode).toBe(204);
    const { db, ownerDb } = await getHarness();
    expect(await ownerDb.select().from(minutes).where(eq(minutes.id, drafted.id))).toEqual([]);

    const { s: other, minutesId } = await approvedWithLog();
    await db.transaction((tx) => removeWorkspace(tx, other.workspace.id));
    expect(await ownerDb.select().from(minutes).where(eq(minutes.id, minutesId))).toEqual([]);
    expect(
      await ownerDb.select().from(minutesVersions).where(eq(minutesVersions.minutesId, minutesId)),
    ).toEqual([]);
  });
});

async function minutesRow(minutesId: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb.select().from(minutes).where(eq(minutes.id, minutesId));
  return row!;
}

describe('approved minutes refuse every write to their document', () => {
  test('rename, move and delete answer 409; the text is as approved', async () => {
    const s = await senate();
    const { view } = await approved(s);
    const doc = `${s.ws}/documents/${view.document.id}`;
    const before = await textOf(view.document.id);

    const rename = await call(doc, s.owner, 'PATCH', { title: 'Better minutes' });
    expect(rename.statusCode).toBe(409);
    expect(rename.json().error).toBe('minutes_approved');

    const parent = await ok<{ document: { id: string } }>(
      await call(`${s.ws}/documents`, s.owner, 'POST', { title: 'Archive' }),
      201,
    );
    const move = await call(`${doc}/parent`, s.owner, 'PUT', { parentId: parent.document.id });
    expect(move.statusCode).toBe(409);
    expect(move.json().error).toBe('minutes_approved');

    const remove = await call(doc, s.owner, 'DELETE');
    expect(remove.statusCode).toBe(409);
    expect(remove.json().error).toBe('minutes_approved');

    // Reading it, keeping a version and making a template from it change nothing.
    const got = await ok<{ document: { title: string; minutes: unknown } }>(
      await call(doc, s.owner, 'GET'),
    );
    expect(got.document.minutes).toEqual({
      id: view.id,
      meetingId: s.january.id,
      state: 'approved',
    });
    expect((await call(`${doc}/versions`, s.owner)).statusCode).toBe(200);
    const template = await call(`${doc}/template`, s.owner, 'POST', { name: 'Minutes' });
    expect(template.statusCode).toBe(201);
    expect(await textOf(view.document.id)).toBe(before);
    expect(got.document.title).toBe('Minutes: Senate, 12 January');
  });

  test('a stored edit is refused, as the API, as the gateway’s role and in plain SQL', async () => {
    const s = await senate();
    const { view } = await approved(s);
    const documentId = view.document.id;
    const before = await textOf(documentId);
    const edit = await editFor(documentId, '\nA line added after approval.');
    const { db, gatewayDb, ownerDb } = await getHarness();

    // The API's own write, as any server code would make it.
    expect(appendUpdate(db, documentId, edit)).rejects.toBeInstanceOf(MinutesLockedError);
    // The live gateway's write (editing, and restoring from history, both go this way).
    const refused = await recordUpdate(gatewayDb, documentId, edit, 'x', null).catch((e) => e);
    expect(isMinutesLocked(refused)).toBe(true);
    // Straight into the table, as the database's owner: the trigger refuses it.
    const raw = await ownerDb
      .insert(documentUpdates)
      .values({ documentId, update: edit })
      .catch((e) => e);
    expect(isMinutesLocked(raw)).toBe(true);

    expect(
      await ownerDb
        .select({ seq: documentUpdates.seq })
        .from(documentUpdates)
        .where(eq(documentUpdates.documentId, documentId)),
    ).toEqual([]);
    expect(await textOf(documentId)).toBe(before);
    const again = (await ok<Answer>(await call(`${s.january.url}/minutes`, s.chair, 'GET')))
      .minutes!;
    expect(again.check).toEqual({ result: 'intact' });
  });

  test('restoring a version from history answers 409 and adds no version', async () => {
    const s = await senate();
    const { view } = await approved(s);
    const documentId = view.document.id;
    const before = await textOf(documentId);
    const { db } = await getHarness();
    const [old] = await db
      .insert(documentVersions)
      .values({ documentId, text: 'Words from before approval.', createdAt: new Date(0) })
      .returning({ id: documentVersions.id });
    const countVersions = async () =>
      (
        await db
          .select({ id: documentVersions.id })
          .from(documentVersions)
          .where(eq(documentVersions.documentId, documentId))
      ).length;
    const versionsBefore = await countVersions();

    const restore = await call(
      `${s.ws}/documents/${documentId}/versions/${old!.id}/restore`,
      s.owner,
      'POST',
    );
    expect(restore.statusCode).toBe(409);
    expect(restore.json().error).toBe('minutes_approved');
    // The helper itself, as any server code would call it, is refused by the trigger.
    const direct = await db
      .transaction((tx) => restoreVersion(tx, documentId, old!.id, null))
      .catch((e) => e);
    expect(isMinutesLocked(direct)).toBe(true);

    expect(await countVersions()).toBe(versionsBefore);
    expect(await textOf(documentId)).toBe(before);
  });

  test('other documents are edited as ever', async () => {
    const s = await senate();
    await approved(s);
    const other = await ok<{ document: { id: string } }>(
      await call(`${s.ws}/documents`, s.owner, 'POST', { title: 'Plans' }),
      201,
    );
    const { db } = await getHarness();
    await appendUpdate(db, other.document.id, await editFor(other.document.id, 'Hello'));
    expect(await textOf(other.document.id)).toBe('Hello');
  });
});

describe('a correcting motion', () => {
  test('adopted, writes a new signed version and keeps the one before it as approved', async () => {
    const s = await senate();
    const { view } = await approved(s);
    const first = await textOf(view.document.id);
    const corrected = first.replace(
      'No notes were taken.',
      'The treasurer reported a balance of 420.',
    );
    expect(corrected).not.toBe(first);

    const unchanged = await call(`${s.february.url}/motions`, s.ana, 'POST', {
      minutes: { id: view.id, action: 'correct', text: first },
    });
    expect(unchanged.statusCode).toBe(400);
    expect(unchanged.json().error).toBe('nothing_corrected');

    const march = await meeting(s.ws, s.chair, 'Senate, 9 March', 24 * 56);
    const motionId = await adopt(s, `${s.ws}/meetings/${march}`, {
      minutes: { id: view.id, action: 'correct', text: corrected },
    });

    const after = (await ok<Answer>(await call(`${s.january.url}/minutes`, s.chair, 'GET')))
      .minutes!;
    expect(after.state).toBe('approved');
    expect(after.version).toBe(2);
    expect(after.approvedBy).toMatchObject({ motionId, meetingTitle: 'Senate, 9 March' });
    expect(after.contentHash).toBe(sha256(corrected));
    expect(after.check).toEqual({ result: 'intact' });
    expect(after.versions.map((v) => [v.version, v.contentHash, v.signed])).toEqual([
      [2, sha256(corrected), true],
      [1, sha256(first), true],
    ]);
    expect(await textOf(view.document.id)).toBe(corrected);

    const { ownerDb } = await getHarness();
    const kept = await ownerDb
      .select()
      .from(minutesVersions)
      .where(eq(minutesVersions.minutesId, view.id))
      .orderBy(asc(minutesVersions.version));
    expect(kept.map((v) => v.text)).toEqual([first, corrected]);
    const keys = proofKeysFrom(TEST_PROOF_SIGNING_KEY, '');
    for (const one of kept) {
      const statement = minutesStatement({
        minutesId: view.id,
        version: one.version,
        contentHash: one.contentHash,
        approvedAt: one.approvedAt.toISOString(),
      });
      expect(
        checkProofText(keys, statement, one.keyId!, one.signature!, one.approvedAt.toISOString())
          .ok,
      ).toBe(true);
    }

    // Still locked after the correction.
    const { db } = await getHarness();
    expect(
      appendUpdate(db, view.document.id, await editFor(view.document.id, 'x')),
    ).rejects.toBeInstanceOf(MinutesLockedError);
    const events = await trail(view.id);
    expect(events.at(-1)).toMatchObject({
      eventType: 'minutes.corrected',
      payload: { version: 2, contentHash: sha256(corrected), motionId },
    });
  });
});

describe('verify', () => {
  test('passes as approved and fails once the text, the signature or the document is tampered with', async () => {
    const s = await senate();
    const { view } = await approved(s);
    const read = async () =>
      (await ok<Answer>(await call(`${s.january.url}/minutes`, s.guest, 'GET'))).minutes!.check;
    expect(await read()).toEqual({ result: 'intact' });

    const { ownerDb } = await getHarness();
    const [kept] = await ownerDb
      .select()
      .from(minutesVersions)
      .where(eq(minutesVersions.minutesId, view.id));
    const setVersion = (values: Partial<typeof minutesVersions.$inferInsert>) =>
      pastTheLock((tx) =>
        tx.update(minutesVersions).set(values).where(eq(minutesVersions.id, kept!.id)),
      );
    const setMinutes = (values: Partial<typeof minutes.$inferInsert>) =>
      pastTheLock((tx) => tx.update(minutes).set(values).where(eq(minutes.id, view.id)));

    // The approved text changed behind the app's back.
    await setVersion({ text: `${kept!.text} Forged.` });
    expect(await read()).toEqual({ result: 'changed' });
    await setVersion({ text: kept!.text });
    expect(await read()).toEqual({ result: 'intact' });

    // A hash and text rewritten together: the signature no longer holds.
    const forged = `${kept!.text} Forged.`;
    await setVersion({ text: forged, contentHash: sha256(forged) });
    await setMinutes({ contentHash: sha256(forged) });
    expect(await read()).toEqual({ result: 'changed' });
    await setVersion({ text: kept!.text, contentHash: kept!.contentHash });
    await setMinutes({ contentHash: kept!.contentHash });

    // The signature altered.
    const flipped = `${kept!.signature!.startsWith('A') ? 'B' : 'A'}${kept!.signature!.slice(1)}`;
    await setMinutes({ signature: flipped });
    expect(await read()).toEqual({ result: 'bad_signature' });
    // Signed, it says, by a key this server does not know: said as such, not as a bad signature.
    await setMinutes({ signature: kept!.signature, keyId: 'not-a-key-here' });
    expect(await read()).toEqual({ result: 'unknown_key' });
    await setMinutes({ keyId: kept!.keyId });
    expect(await read()).toEqual({ result: 'intact' });

    // The document's words changed by someone able to lift the lock in the database.
    await pastTheLock(async (tx) =>
      tx
        .insert(documentUpdates)
        .values({ documentId: view.document.id, update: await editFor(view.document.id, '!') }),
    );
    expect(await read()).toEqual({ result: 'changed' });
  });
});

describe('listing', () => {
  test('the workspace’s minutes, newest meeting first, for moving a motion about them', async () => {
    const s = await senate();
    const drafted = await submitted(s);
    const listed = await ok<{ minutes: { id: string; meetingTitle: string; state: string }[] }>(
      await call(`${s.ws}/minutes`, s.ana, 'GET'),
    );
    expect(listed.minutes).toEqual([
      expect.objectContaining({
        id: drafted.id,
        meetingId: s.january.id,
        meetingTitle: 'Senate, 12 January',
        state: 'submitted',
      }),
    ]);
    expect((await call(`${s.ws}/minutes`, s.stranger, 'GET')).statusCode).toBe(404);
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select({ id: minutes.id })
      .from(minutes)
      .where(inArray(minutes.id, [drafted.id]));
    expect(rows).toHaveLength(1);
  });
});
