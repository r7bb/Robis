import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { textHash } from '@robis/api/document-confirm-version';
import { documentConfirmPeople, documentConfirmRounds } from '@robis/database';
import { eq } from 'drizzle-orm';
import {
  act,
  ask,
  makeDocument,
  names,
  noticesOf,
  office,
  read,
  trail,
  writeText,
} from './document-confirmations-fixture.ts';
import { closeHarness, getHarness, refusal, request, resetDatabase } from './harness.ts';

/**
 * Read and confirm: whoever may edit a published document asks everyone,
 * or chosen people, to confirm they have read it as it reads now; each
 * person asked confirms for themselves, the confirmation naming the text
 * it was for; a changed text is asked again in a new round.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

describe('asking', () => {
  test('everyone means every member who may open it: not guests, not agents', async () => {
    const s = await office();
    const asked = await ask(s, s.ana, { everyone: true, dueOn: '2099-01-31' });
    expect(asked.statusCode).toBe(201);
    const { round, canManage } = asked.json();
    expect(canManage).toBe(true);
    expect(round.everyone).toBe(true);
    expect(round.dueOn).toBe('2099-01-31');
    expect(round.askedByName).toBe('Ana');
    expect(names(round).sort()).toEqual(['Adam Admin', 'Ana', 'Ben', 'Olive Owner']);
    expect(round.progress).toEqual({ confirmed: 0, total: 4 });
    expect(round.changed).toBe(false);
    expect(round.version).toBe(textHash('Be kind. Ask for help.').slice(0, 12));

    const [entry] = await trail('document.confirm_asked');
    expect(entry).toMatchObject({ title: 'Staff handbook', people: 4, everyone: true });
    // Told, the asker aside.
    expect((await noticesOf(s.ben.id))[0]).toMatchObject({ change: 'confirm_asked' });
    expect(await noticesOf(s.ana.id)).toEqual([]);
    expect(await noticesOf(s.guest.id)).toEqual([]);
  });

  test('chosen people, a guest among them', async () => {
    const s = await office();
    const asked = await ask(s, s.admin, { userIds: [s.ben.id, s.guest.id] });
    expect(asked.statusCode).toBe(201);
    expect(names(asked.json().round)).toEqual(['Ben', 'Gus Guest']);
    const guestView = await read(s, s.guest);
    expect(guestView.canManage).toBe(false);
    expect(guestView.round?.me).toEqual({ asked: true, confirmedAt: null });
    // Only whoever may manage it sees who was asked.
    expect(guestView.round?.people).toBeNull();
    expect(guestView.round?.progress).toBeNull();
  });

  test.each([
    ['neither everyone nor people', {}],
    [
      'both everyone and people',
      { everyone: true, userIds: ['00000000-0000-4000-8000-000000000001'] },
    ],
  ])('refuses %s', async (_name, body) => {
    const s = await office();
    expect((await ask(s, s.owner, body)).statusCode).toBe(400);
  });

  test('refuses someone elsewhere, an agent and nobody at all', async () => {
    const s = await office();
    for (const id of [s.stranger.id, s.agent.id, crypto.randomUUID()]) {
      const refused = await ask(s, s.owner, { userIds: [id] });
      expect(refused.statusCode).toBe(400);
      expect(refused.json().error).toBe('person_not_found');
    }
    expect((await read(s, s.owner)).round).toBeNull();
  });

  test('a guest and an agent may not ask', async () => {
    const s = await office();
    expect((await ask(s, s.guest, { everyone: true })).statusCode).toBe(403);
    expect((await ask(s, null, { everyone: true })).statusCode).toBe(403);
  });

  test('one open round per document', async () => {
    const s = await office();
    expect((await ask(s, s.owner, { everyone: true })).statusCode).toBe(201);
    const again = await ask(s, s.ana, { userIds: [s.ben.id] });
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('round_open');
    // The database refuses a second open round whatever the code above it does.
    const { ownerDb } = await getHarness();
    const [open] = await ownerDb.select().from(documentConfirmRounds);
    const twin = ownerDb.insert(documentConfirmRounds).values({
      workspaceId: s.workspaceId,
      documentId: s.handbook,
      contentHash: open!.contentHash,
    });
    expect(await refusal(Promise.resolve(twin))).toContain('document_confirm_rounds_open_key');
  });

  test('not for a draft', async () => {
    const s = await office();
    const draft = await makeDocument(s.ana, s.ws, { title: 'Not yet', draft: true });
    const refused = await ask(s, s.ana, { everyone: true }, draft);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('draft_not_asked');
  });

  test('another workspace’s document is not found', async () => {
    const s = await office();
    const res = await request(`${s.elsewhere}/documents/${s.handbook}/confirmations`, {
      method: 'POST',
      actor: s.stranger,
      payload: { everyone: true },
    });
    expect(res.statusCode).toBe(404);
    expect(
      (await request(`${s.ws}/documents/${s.handbook}/confirmations`, { actor: s.stranger }))
        .statusCode,
    ).toBe(404);
  });
});

describe('confirming', () => {
  test('records who, when and the hash of the text they read', async () => {
    const s = await office();
    await ask(s, s.owner, { everyone: true });
    const done = await act(s, s.ben, 'confirm');
    expect(done.statusCode).toBe(200);
    expect(done.json().round.me.confirmedAt).not.toBeNull();
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select()
      .from(documentConfirmPeople)
      .where(eq(documentConfirmPeople.userId, s.ben.id));
    expect(row?.confirmedHash).toBe(textHash('Be kind. Ask for help.'));
    expect((await trail('document.confirmed'))[0]).toMatchObject({ title: 'Staff handbook' });

    // Again changes nothing.
    const first = row?.confirmedAt?.toISOString();
    expect((await act(s, s.ben, 'confirm')).statusCode).toBe(200);
    expect(await trail('document.confirmed')).toHaveLength(1);
    expect((await read(s, s.ben)).round?.me.confirmedAt).toBe(first ?? null);
    expect((await read(s, s.owner)).round?.progress).toEqual({ confirmed: 1, total: 4 });
  });

  test('someone not asked, or with no round open, is refused; so is an agent', async () => {
    const s = await office();
    const none = await act(s, s.ben, 'confirm');
    expect(none.statusCode).toBe(403);
    expect(none.json().error).toBe('not_asked');
    await ask(s, s.owner, { userIds: [s.ana.id] });
    const notAsked = await act(s, s.ben, 'confirm');
    expect(notAsked.statusCode).toBe(403);
    expect(notAsked.json().error).toBe('not_asked');
    expect((await act(s, null, 'confirm')).statusCode).toBe(403);
  });
});

describe('a changed text', () => {
  test('is flagged, and asking again opens a new round and keeps the old one closed', async () => {
    const s = await office();
    await ask(s, s.owner, { everyone: true });
    await act(s, s.ben, 'confirm');
    const unchanged = await act(s, s.owner, 'again');
    expect(unchanged.statusCode).toBe(409);
    expect(unchanged.json().error).toBe('text_unchanged');

    await writeText(s.handbook, 'Be kind. Ask for help. Lock the door.');
    const before = await read(s, s.owner);
    expect(before.round?.changed).toBe(true);
    // A reader who may not edit it does not see it.
    expect((await read(s, s.guest)).round?.changed).toBe(false);

    const again = await act(s, s.owner, 'again');
    expect(again.statusCode).toBe(201);
    const round = again.json().round;
    expect(round.id).not.toBe(before.round?.id);
    expect(round.changed).toBe(false);
    expect(round.everyone).toBe(true);
    expect(round.version).toBe(textHash('Be kind. Ask for help. Lock the door.').slice(0, 12));
    // Ben's confirmation was for the old text: it does not carry.
    expect(round.progress).toEqual({ confirmed: 0, total: 4 });
    expect((await read(s, s.ben)).round?.me).toEqual({ asked: true, confirmedAt: null });

    const { ownerDb } = await getHarness();
    const rounds = await ownerDb.select().from(documentConfirmRounds);
    expect(rounds).toHaveLength(2);
    expect(rounds.filter((r) => r.closedAt === null)).toHaveLength(1);
    expect((await trail('document.confirm_asked'))[1]).toMatchObject({ again: true });
  });

  test('asking again keeps the due day unless another is given', async () => {
    const s = await office();
    await ask(s, s.owner, { everyone: true, dueOn: '2099-01-31' });
    await writeText(s.handbook, 'Be kind. Ask for help. Lock the door.');
    const again = await act(s, s.owner, 'again');
    expect(again.json().round.dueOn).toBe('2099-01-31');
    await writeText(s.handbook, 'Be kind.');
    const none = await act(s, s.owner, 'again', s.handbook, { dueOn: null });
    expect(none.json().round.dueOn).toBeNull();
  });

  test('a confirmation after the change names the text it was for', async () => {
    const s = await office();
    await ask(s, s.owner, { userIds: [s.ana.id, s.ben.id] });
    await writeText(s.handbook, 'A new rule.');
    await act(s, s.ana, 'confirm');
    const ana = (await read(s, s.owner)).round?.people?.find((p) => p.name === 'Ana');
    expect(ana?.forAskedText).toBe(false);
    expect(ana?.version).toBe(textHash('A new rule.').slice(0, 12));
  });
});

describe('reminding and closing', () => {
  test('remind tells only those who have not confirmed, at most once a day', async () => {
    const s = await office();
    await ask(s, s.owner, { userIds: [s.ana.id, s.ben.id] });
    await act(s, s.ana, 'confirm');
    expect((await act(s, s.ben, 'remind')).statusCode).toBe(200);
    expect((await noticesOf(s.ben.id)).map((n) => n.change)).toEqual(['confirm_asked']);
    // Ben reminded himself: the notice goes to nobody else waiting, but the day is spent.
    const twice = await act(s, s.owner, 'remind');
    expect(twice.statusCode).toBe(409);
    expect(twice.json().error).toBe('reminded_recently');

    const { ownerDb } = await getHarness();
    await ownerDb
      .update(documentConfirmRounds)
      .set({ lastRemindedAt: new Date(Date.now() - 25 * 3600 * 1000) });
    const next = await act(s, s.owner, 'remind');
    expect(next.statusCode).toBe(200);
    expect(next.json().round.lastRemindedAt).not.toBeNull();
    expect((await noticesOf(s.ben.id)).map((n) => n.change)).toEqual([
      'confirm_asked',
      'confirm_reminder',
    ]);
    expect(await noticesOf(s.ana.id)).toHaveLength(1);
    expect(await trail('document.confirm_reminded')).toHaveLength(2);
  });

  test('a guest and an agent may not remind or close', async () => {
    const s = await office();
    await ask(s, s.owner, { userIds: [s.guest.id] });
    expect((await act(s, s.guest, 'remind')).statusCode).toBe(403);
    expect((await act(s, s.guest, 'close')).statusCode).toBe(403);
    expect((await act(s, null, 'close')).statusCode).toBe(403);
  });

  test('close keeps the round, shown, and nobody more confirms it', async () => {
    const s = await office();
    await ask(s, s.owner, { userIds: [s.ana.id, s.ben.id] });
    await act(s, s.ana, 'confirm');
    const closed = await act(s, s.admin, 'close');
    expect(closed.statusCode).toBe(200);
    expect(closed.json().round.closedAt).not.toBeNull();
    expect(closed.json().round.progress).toEqual({ confirmed: 1, total: 2 });
    expect((await trail('document.confirm_closed'))[0]).toMatchObject({ confirmed: 1, total: 2 });
    expect((await act(s, s.ben, 'confirm')).statusCode).toBe(403);
    expect((await act(s, s.owner, 'close')).json().error).toBe('no_round');
    expect((await act(s, s.owner, 'remind')).json().error).toBe('no_round');
    // A new round may be asked now.
    expect((await ask(s, s.owner, { everyone: true })).statusCode).toBe(201);
  });
});

describe('notices', () => {
  test('the inbox lists them', async () => {
    const s = await office();
    await ask(s, s.owner, { everyone: true });
    const inbox = await request('/notifications', { actor: s.ben });
    expect(inbox.statusCode).toBe(200);
    const item = inbox
      .json()
      .notifications.find((n: { kind: string }) => n.kind === 'document_confirm');
    expect(item?.payload).toMatchObject({
      documentId: s.handbook,
      title: 'Staff handbook',
      change: 'confirm_asked',
    });
  });
});
