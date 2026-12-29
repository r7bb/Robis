import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { deciderIds } from '@robis/api/reimbursement-access';
import {
  auditEvents,
  notifications,
  processErasureRequests,
  reimbursementReceipts,
  reimbursementRequests,
  workspaceMembers,
} from '@robis/database';
import { REIMBURSEMENT_RECEIPTS_MAX, seatToday } from '@robis/shared';
import { and, eq, like } from 'drizzle-orm';
import sharp from 'sharp';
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
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * Reimbursement requests (organization mode): a member files one with its
 * receipts; it goes to the Treasurer, then the President, each step decided
 * by whoever holds that seat today; the Treasurer records it paid. Nobody
 * approves their own request or approves one twice; a former holder no
 * longer decides; no receipt, no request. Only the requester, the chain's
 * seats and the admins read a request; guests and agents take no part,
 * strangers and other workspaces find nothing, and with organization mode
 * off the routes are not there.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Step = {
  position: number;
  seatName: string;
  decision: string | null;
  reason: string | null;
  holder: { id: string | null; name: string | null } | null;
};
type Detail = {
  id: string;
  state: string;
  round: number;
  amountMinor: number;
  currency: string;
  waitingOn: { seatName: string; holderName: string | null } | null;
  sentBackReason: string | null;
  receiptCount: number;
  paidOn: string | null;
  steps: Step[];
  receipts: { id: string; url: string; contentType: string }[];
  may: { edit: boolean; submit: boolean; withdraw: boolean; decide: boolean; pay: boolean };
};

const TODAY = seatToday();
const LONG_AGO = '2026-01-01';
const LATER = '2099-12-31';

async function receiptImage() {
  return sharp({ create: { width: 60, height: 40, channels: 3, background: '#f5f5f4' } })
    .png()
    .toBuffer();
}

async function club() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Chess Club');
  await turnOnOrganizationMode(owner, workspace.id);
  const people: Actor[] = [];
  for (const name of ['Dana', 'Eli', 'Sam', 'Ada', 'Advisor', 'Olu', 'Stranger']) {
    people.push(await createActor(name));
  }
  const [dana, eli, sam, ada, guest, other, stranger] = people;
  for (const member of [dana, eli, sam, other]) {
    await addMember(owner, workspace.id, member!, 'MEMBER');
  }
  await addMember(owner, workspace.id, ada!, 'ADMIN');
  await addMember(owner, workspace.id, guest!, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  const seat = async (name: string) => {
    const made = await request(`${ws}/seats`, { method: 'POST', actor: owner, payload: { name } });
    expect(made.statusCode).toBe(201);
    return made.json().seat.id as string;
  };
  const treasurer = await seat('Treasurer');
  const president = await seat('President');
  await giveTerm(ws, owner, treasurer, dana!.id, LONG_AGO);
  await giveTerm(ws, owner, president, eli!.id, LONG_AGO);
  return {
    owner,
    dana: dana!,
    eli: eli!,
    sam: sam!,
    ada: ada!,
    guest: guest!,
    other: other!,
    stranger: stranger!,
    workspace,
    ws,
    treasurer,
    president,
  };
}

async function giveTerm(
  ws: string,
  owner: Actor,
  seatId: string,
  userId: string,
  startsOn: string,
) {
  const given = await request(`${ws}/seats/${seatId}/terms`, {
    method: 'POST',
    actor: owner,
    payload: { userId, startsOn, endsOn: LATER },
  });
  expect(given.statusCode).toBe(201);
}

async function addReceipt(ws: string, actor: Actor, requestId: string, type = 'image/png') {
  const { app } = await getHarness();
  return app.inject({
    method: 'POST',
    url: `${ws}/reimbursements/${requestId}/receipts`,
    headers: { cookie: actor.cookie, 'content-type': type },
    payload: type === 'image/png' ? await receiptImage() : Buffer.from('just some words'),
  });
}

const DRAFT = {
  purpose: 'Pizza for the open evening',
  amountMinor: 1250,
  currency: 'EUR',
  spentOn: TODAY,
};

async function draft(ws: string, actor: Actor, payload: Record<string, unknown> = DRAFT) {
  const made = await request(`${ws}/reimbursements`, { method: 'POST', actor, payload });
  expect(made.statusCode).toBe(201);
  return made.json().request as Detail;
}

/** A request filed with one receipt and submitted: with the Treasurer. */
async function filed(ws: string, actor: Actor, payload: Record<string, unknown> = DRAFT) {
  const made = await draft(ws, actor, payload);
  expect((await addReceipt(ws, actor, made.id)).statusCode).toBe(201);
  const submitted = await request(`${ws}/reimbursements/${made.id}/submit`, {
    method: 'POST',
    actor,
  });
  expect(submitted.statusCode).toBe(200);
  return submitted.json().request as Detail;
}

function act(ws: string, actor: Actor, id: string, what: string, payload?: unknown) {
  return request(`${ws}/reimbursements/${id}/${what}`, { method: 'POST', actor, payload });
}

const approve = (
  ws: string,
  actor: Actor,
  row: { id: string; amountMinor: number; currency: string },
) => act(ws, actor, row.id, 'approve', { amountMinor: row.amountMinor, currency: row.currency });

async function queue(ws: string, actor: Actor) {
  const listed = await request(`${ws}/reimbursements?view=queue`, { actor });
  expect(listed.statusCode).toBe(200);
  return (listed.json().requests as { id: string }[]).map((row) => row.id);
}

async function told(userId: string) {
  const { db } = await getHarness();
  const rows = await db
    .select({ payload: notifications.payload })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.kind, 'reimbursement')));
  return rows.map((row) => (JSON.parse(row.payload) as { change: string }).change).sort();
}

describe('the chain: Treasurer, then President, then paid', () => {
  test('goes seat by seat, each holder told in turn, and the requester told of each outcome', async () => {
    const { ws, sam, dana, eli } = await club();
    const row = await filed(ws, sam);
    expect(row).toMatchObject({
      state: 'submitted',
      round: 1,
      waitingOn: { seatName: 'Treasurer', holderName: 'Dana' },
      receiptCount: 1,
    });
    expect(row.steps.map((step) => step.seatName)).toEqual(['Treasurer', 'President']);
    expect(await queue(ws, dana)).toEqual([row.id]);
    expect(await queue(ws, eli)).toEqual([]);
    expect(await told(dana.id)).toEqual(['waiting']);

    // The President cannot jump the queue.
    expect((await approve(ws, eli, row)).statusCode).toBe(403);
    const first = await approve(ws, dana, row);
    expect(first.statusCode).toBe(200);
    expect(first.json().request).toMatchObject({
      state: 'submitted',
      waitingOn: { seatName: 'President', holderName: 'Eli' },
    });
    expect(await queue(ws, eli)).toEqual([row.id]);
    expect(await told(eli.id)).toEqual(['waiting']);

    const last = await approve(ws, eli, row);
    expect(last.json().request).toMatchObject({ state: 'approved', waitingOn: null });
    expect(await told(sam.id)).toEqual(['approved']);
    // The Treasurer, who pays, hears it is ready to pay.
    expect(await told(dana.id)).toEqual(['to_pay', 'waiting']);
    expect(await told(eli.id)).toEqual(['waiting']);
    // Paid by the Treasurer, the first seat; never by the President.
    expect((await act(ws, eli, row.id, 'paid', { paidOn: TODAY })).statusCode).toBe(403);
    const paid = await act(ws, dana, row.id, 'paid', { paidOn: TODAY });
    expect(paid.statusCode).toBe(200);
    expect(paid.json().request).toMatchObject({ state: 'paid', paidOn: TODAY });
    expect(await told(sam.id)).toEqual(['approved', 'paid']);
  });

  test('a holder made a guest no longer holds the seat: it falls to the admins, who are told', async () => {
    const { ws, workspace, sam, dana, ada, owner } = await club();
    const { db } = await getHarness();
    // The Treasurer is made a guest, their term still running.
    await db
      .update(workspaceMembers)
      .set({ role: 'GUEST' })
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, dana.id)),
      );
    const row = await filed(ws, sam);
    expect(await told(dana.id)).toEqual([]);
    expect(await told(ada.id)).toEqual(['waiting']);
    expect(await told(owner.id)).toEqual(['waiting']);
    const first = await approve(ws, ada, row);
    expect(first.statusCode).toBe(200);
    expect(first.json().request).toMatchObject({ waitingOn: { seatName: 'President' } });
  });

  test('every step is in the audit trail, and none of it holds a receipt', async () => {
    const { ws, workspace, sam, dana, eli } = await club();
    const row = await filed(ws, sam);
    await approve(ws, dana, row);
    await approve(ws, eli, row);
    await act(ws, dana, row.id, 'paid', { paidOn: TODAY });
    const { db } = await getHarness();
    const events = await db
      .select({ type: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          like(auditEvents.eventType, 'reimbursement.%'),
        ),
      )
      .orderBy(auditEvents.seq);
    expect(events.map((event) => event.type)).toEqual([
      'reimbursement.created',
      'reimbursement.receipt_added',
      'reimbursement.submitted',
      'reimbursement.approved',
      'reimbursement.approved',
      'reimbursement.paid',
    ]);
    for (const event of events) {
      expect(event.payload).not.toContain('storage');
      expect(event.payload).not.toContain('receipts/');
    }
    // Not in every member's activity feed: the request is not theirs to read.
    const feed = await request(`${ws}/activity`, { actor: sam });
    expect(feed.statusCode).toBe(200);
    expect(
      (feed.json().events as { eventType: string }[]).some((e) =>
        e.eventType.startsWith('reimbursement.'),
      ),
    ).toBe(false);
  });
});

describe('sent back', () => {
  test('goes back to the requester with a reason, to change and submit again from the first seat', async () => {
    const { ws, sam, dana } = await club();
    const row = await filed(ws, sam);
    expect((await act(ws, dana, row.id, 'send-back', { reason: '   ' })).statusCode).toBe(400);
    const back = await act(ws, dana, row.id, 'send-back', {
      reason: 'The receipt is for 12, not 12.50',
    });
    expect(back.statusCode).toBe(200);
    expect(back.json().request).toMatchObject({
      state: 'sent_back',
      sentBackReason: 'The receipt is for 12, not 12.50',
    });
    expect(await told(sam.id)).toEqual(['sent_back']);
    expect(await queue(ws, dana)).toEqual([]);

    const changed = await request(`${ws}/reimbursements/${row.id}`, {
      method: 'PATCH',
      actor: sam,
      payload: { amountMinor: 1200 },
    });
    expect(changed.statusCode).toBe(200);
    const again = await act(ws, sam, row.id, 'submit');
    expect(again.json().request).toMatchObject({
      state: 'submitted',
      round: 2,
      waitingOn: { seatName: 'Treasurer' },
    });
    // An approval for the amount first asked is refused: it changed since.
    const stale = await approve(ws, dana, { ...row, amountMinor: 1250 });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error).toBe('changed');
    expect((await approve(ws, dana, { ...row, amountMinor: 1200 })).statusCode).toBe(200);
  });

  test('a submitted request cannot be changed, and is withdrawn by its requester only before approval', async () => {
    const { ws, sam, dana, eli } = await club();
    const row = await filed(ws, sam);
    const edit = await request(`${ws}/reimbursements/${row.id}`, {
      method: 'PATCH',
      actor: sam,
      payload: { amountMinor: 99999 },
    });
    expect(edit.statusCode).toBe(409);
    expect((await addReceipt(ws, sam, row.id)).statusCode).toBe(409);
    expect((await act(ws, dana, row.id, 'withdraw')).statusCode).toBe(403);
    const other = await filed(ws, sam, { ...DRAFT, purpose: 'Chess clocks' });
    await approve(ws, dana, other);
    await approve(ws, eli, other);
    expect((await act(ws, sam, other.id, 'withdraw')).statusCode).toBe(409);
    const gone = await act(ws, sam, row.id, 'withdraw');
    expect(gone.json().request.state).toBe('withdrawn');
    expect(await queue(ws, dana)).toEqual([]);
  });
});

describe('nobody approves their own request', () => {
  test('the Treasurer’s own request skips to an admin for that step, and they never pay themselves', async () => {
    const { ws, dana, eli, ada, owner } = await club();
    const row = await filed(ws, dana);
    expect(row.may.decide).toBe(false);
    // Her step is not shown as waiting for her, since she may not decide it.
    expect(row.steps[0]).toMatchObject({ seatName: 'Treasurer', holder: null });
    expect(row.waitingOn).toMatchObject({ seatName: 'Treasurer', holderName: null });
    expect((await approve(ws, dana, row)).statusCode).toBe(403);
    expect(await queue(ws, dana)).toEqual([]);
    // The owners and admins are told, as the step is theirs.
    expect(await told(ada.id)).toEqual(['waiting']);
    expect(await told(owner.id)).toEqual(['waiting']);
    expect(await queue(ws, ada)).toEqual([row.id]);
    expect((await approve(ws, ada, row)).statusCode).toBe(200);
    // Ada approved one step: she does not approve the next for Eli.
    expect((await approve(ws, ada, row)).statusCode).toBe(403);
    expect((await approve(ws, eli, row)).statusCode).toBe(200);
    expect((await act(ws, dana, row.id, 'paid', { paidOn: TODAY })).statusCode).toBe(403);
    expect((await act(ws, ada, row.id, 'paid', { paidOn: TODAY })).statusCode).toBe(200);
  });

  test('one person holding both seats approves once; the second step goes to an admin', async () => {
    const { ws, owner, sam, dana, ada, president } = await club();
    await giveTerm(ws, owner, president, dana.id, TODAY);
    const row = await filed(ws, sam);
    const first = await approve(ws, dana, row);
    expect(first.statusCode).toBe(200);
    // Dana holds the President's seat too, but approved already: not waiting on her.
    expect(first.json().request.steps[1]).toMatchObject({ seatName: 'President', holder: null });
    expect((await approve(ws, dana, row)).statusCode).toBe(403);
    expect((await approve(ws, ada, row)).statusCode).toBe(200);
  });
});

describe('approvals belong to the seat, not the person', () => {
  test('a former holder cannot decide once their term ends; the new holder can', async () => {
    const { ws, owner, sam, dana, other, treasurer } = await club();
    const row = await filed(ws, sam);
    // Olu takes the seat from today: Dana's term ended yesterday.
    await giveTerm(ws, owner, treasurer, other.id, TODAY);
    const terms = await request(`${ws}/seats/${treasurer}`, { actor: owner });
    expect(terms.json().seat.holder.userId).toBe(other.id);
    expect((await approve(ws, dana, row)).statusCode).toBe(404);
    expect(await queue(ws, dana)).toEqual([]);
    expect(await queue(ws, other)).toEqual([row.id]);
    const seen = await request(`${ws}/reimbursements/${row.id}`, { actor: other });
    expect(seen.json().request.waitingOn).toMatchObject({
      seatName: 'Treasurer',
      holderName: 'Olu',
    });
    expect((await approve(ws, other, row)).statusCode).toBe(200);
  });
});

describe('no receipt, no request', () => {
  test('a draft without a receipt is not submitted; a receipt is an image or a PDF only', async () => {
    const { ws, sam } = await club();
    const row = await draft(ws, sam);
    expect(row.may.submit).toBe(false);
    const refused = await act(ws, sam, row.id, 'submit');
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('no_receipt');
    expect((await addReceipt(ws, sam, row.id, 'text/plain')).statusCode).toBe(415);
    const added = await addReceipt(ws, sam, row.id);
    expect(added.statusCode).toBe(201);
    const receiptId = added.json().receipt.id as string;
    const removed = await request(`${ws}/reimbursements/${row.id}/receipts/${receiptId}`, {
      method: 'DELETE',
      actor: sam,
    });
    expect(removed.statusCode).toBe(204);
    expect((await act(ws, sam, row.id, 'submit')).statusCode).toBe(409);
  });

  test('receipts are not added or taken off once submitted, and a request keeps at most ten', async () => {
    const { ws, sam } = await club();
    const row = await filed(ws, sam);
    const [receipt] = row.receipts;
    const late = await addReceipt(ws, sam, row.id);
    expect(late.statusCode).toBe(409);
    expect(late.json().error).toBe('not_editable');
    const removed = await request(`${ws}/reimbursements/${row.id}/receipts/${receipt!.id}`, {
      method: 'DELETE',
      actor: sam,
    });
    expect(removed.statusCode).toBe(409);
    const { db } = await getHarness();
    const kept = await db
      .select({ id: reimbursementReceipts.id })
      .from(reimbursementReceipts)
      .where(eq(reimbursementReceipts.requestId, row.id));
    expect(kept).toEqual([{ id: receipt!.id }]);

    const full = await draft(ws, sam);
    for (let n = 0; n < REIMBURSEMENT_RECEIPTS_MAX; n += 1) {
      expect((await addReceipt(ws, sam, full.id)).statusCode).toBe(201);
    }
    const over = await addReceipt(ws, sam, full.id);
    expect(over.statusCode).toBe(409);
    expect(over.json().error).toBe('too_many');
  });

  test('taking off the last receipt while submitting never leaves a submitted request without one', async () => {
    const { ws, sam } = await club();
    const row = await draft(ws, sam);
    const added = await addReceipt(ws, sam, row.id);
    const receiptId = added.json().receipt.id as string;
    const [submitted, removed] = await Promise.all([
      act(ws, sam, row.id, 'submit'),
      request(`${ws}/reimbursements/${row.id}/receipts/${receiptId}`, {
        method: 'DELETE',
        actor: sam,
      }),
    ]);
    // One of the two goes first; the other sees it under the lock and is refused.
    const after = (await request(`${ws}/reimbursements/${row.id}`, { actor: sam })).json()
      .request as Detail;
    if (submitted.statusCode === 200) {
      expect(removed.statusCode).toBe(409);
      expect(after).toMatchObject({ state: 'submitted', receiptCount: 1 });
    } else {
      expect(submitted.statusCode).toBe(409);
      expect(removed.statusCode).toBe(204);
      expect(after).toMatchObject({ state: 'draft', receiptCount: 0 });
    }
  });

  test('amounts outside the allowed range, unknown currencies and future days are refused', async () => {
    const { ws, sam } = await club();
    for (const payload of [
      { ...DRAFT, amountMinor: 0 },
      { ...DRAFT, amountMinor: 12.5 },
      { ...DRAFT, amountMinor: 10_000_001 },
      { ...DRAFT, currency: 'BTC' },
      { ...DRAFT, purpose: '' },
    ]) {
      const made = await request(`${ws}/reimbursements`, { method: 'POST', actor: sam, payload });
      expect(made.statusCode).toBe(400);
    }
    const future = await request(`${ws}/reimbursements`, {
      method: 'POST',
      actor: sam,
      payload: { ...DRAFT, spentOn: '2099-01-01' },
    });
    expect(future.statusCode).toBe(400);
    expect(future.json().error).toBe('spent_in_future');
  });
});

describe('who takes part', () => {
  test('a guest and an agent are refused; a stranger finds nothing', async () => {
    const { ws, owner, guest, stranger, sam, workspace } = await club();
    const row = await filed(ws, sam);
    expect((await request(`${ws}/reimbursements`, { actor: guest })).statusCode).toBe(403);
    expect(
      (await request(`${ws}/reimbursements`, { method: 'POST', actor: guest, payload: DRAFT }))
        .statusCode,
    ).toBe(403);
    expect((await request(`${ws}/reimbursements/${row.id}`, { actor: stranger })).statusCode).toBe(
      404,
    );
    const agent = await request(`/workspaces/${workspace.id}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Bookkeeper', role: 'MEMBER' },
    });
    expect(agent.statusCode).toBe(201);
    const headers = { authorization: `Bearer ${agent.json().token.secret}` };
    expect((await request(`${ws}/reimbursements`, { headers })).statusCode).toBe(403);
    expect(
      (await request(`${ws}/reimbursements`, { method: 'POST', headers, payload: DRAFT }))
        .statusCode,
    ).toBe(403);
    expect(
      (
        await request(`${ws}/reimbursement-settings`, {
          method: 'PUT',
          headers,
          payload: { seatIds: [], currency: 'EUR' },
        })
      ).statusCode,
    ).toBe(403);
  });

  test('only members who may file requests are told a step waits on them: never a guest or an agent', async () => {
    const { workspace, owner, guest, ada, sam } = await club();
    const agent = await request(`/workspaces/${workspace.id}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Bookkeeper', role: 'MEMBER' },
    });
    expect(agent.statusCode).toBe(201);
    const agentId = agent.json().agent.id as string;
    const { db } = await getHarness();
    const ask = (holderId: string | null) =>
      deciderIds(db, workspace.id, { holderId, requesterId: sam.id, earlierApprovers: [] });
    expect(await ask(ada.id)).toEqual([ada.id]);
    expect(await ask(guest.id)).toEqual([]);
    expect(await ask(agentId)).toEqual([]);
    // Nobody holds the seat: the owners and admins who are people, not the requester.
    expect((await ask(null)).sort()).toEqual([owner.id, ada.id].sort());
  });

  test('the chain is set by an admin, in order; a member may not', async () => {
    const { ws, sam, ada, dana, president, treasurer } = await club();
    const shown = await request(`${ws}/reimbursement-settings`, { actor: sam });
    expect(shown.json()).toMatchObject({
      isDefault: true,
      currency: 'EUR',
      mayManage: false,
      chain: [
        { seatId: treasurer, name: 'Treasurer', holder: { name: 'Dana' } },
        { seatId: president, name: 'President', holder: { name: 'Eli' } },
      ],
    });
    const payload = { seatIds: [president], currency: 'GBP' };
    expect(
      (await request(`${ws}/reimbursement-settings`, { method: 'PUT', actor: sam, payload }))
        .statusCode,
    ).toBe(403);
    const set = await request(`${ws}/reimbursement-settings`, {
      method: 'PUT',
      actor: ada,
      payload,
    });
    expect(set.statusCode).toBe(200);
    expect(set.json()).toMatchObject({
      isDefault: false,
      currency: 'GBP',
      chain: [{ name: 'President' }],
    });
    // A request submitted now goes to the President alone, who also pays.
    const row = await filed(ws, sam);
    expect(row.steps.map((step) => step.seatName)).toEqual(['President']);
    expect(await queue(ws, dana)).toEqual([]);
  });
});

describe('who reads a request', () => {
  test('its requester, its chain’s holders and the admins; never another member, nor a draft but its own', async () => {
    const { ws, sam, dana, eli, ada, other } = await club();
    const row = await filed(ws, sam);
    for (const reader of [sam, dana, eli, ada]) {
      expect((await request(`${ws}/reimbursements/${row.id}`, { actor: reader })).statusCode).toBe(
        200,
      );
    }
    expect((await request(`${ws}/reimbursements/${row.id}`, { actor: other })).statusCode).toBe(
      404,
    );
    const all = await request(`${ws}/reimbursements?view=all`, { actor: other });
    expect(all.json().requests).toEqual([]);
    const receipt = row.receipts[0]!;
    expect(receipt.url).toBe(`${ws}/reimbursements/${row.id}/receipts/${receipt.id}`);
    const file = await request(receipt.url, { actor: dana });
    expect(file.statusCode).toBe(200);
    expect(file.headers['content-type']).toBe('image/png');
    expect((await request(receipt.url, { actor: other })).statusCode).toBe(404);

    const mine = await draft(ws, sam, { ...DRAFT, purpose: 'Not sent yet' });
    expect((await request(`${ws}/reimbursements/${mine.id}`, { actor: ada })).statusCode).toBe(404);
    const adaAll = await request(`${ws}/reimbursements?view=all`, { actor: ada });
    expect((adaAll.json().requests as { id: string }[]).map((r) => r.id)).toEqual([row.id]);
  });
});

describe('the treasurer’s CSV', () => {
  test('holds the approved and paid requests, with each approving seat, and no formula', async () => {
    const { ws, sam, dana, eli, other } = await club();
    const paid = await filed(ws, sam, { ...DRAFT, purpose: '=HYPERLINK("http://x")' });
    await approve(ws, dana, paid);
    await approve(ws, eli, paid);
    await act(ws, dana, paid.id, 'paid', { paidOn: TODAY });
    const waiting = await filed(ws, sam, { ...DRAFT, purpose: 'Still waiting', amountMinor: 700 });
    const csv = await request(`${ws}/reimbursements/csv`, { actor: dana });
    expect(csv.statusCode).toBe(200);
    const lines = (csv.json().csv as string).trim().split('\r\n');
    expect(lines[0]).toBe(
      'Day spent,Purpose,Amount,Currency,Status,Requester,Submitted,Approved,Paid,Approved by',
    );
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe(
      `${TODAY},"'=HYPERLINK(""http://x"")",12.50,EUR,paid,Sam,${TODAY},${TODAY},${TODAY},Treasurer: Dana; President: Eli`,
    );
    expect(csv.json().csv).not.toContain(waiting.id);
    // Another member reads none of it.
    const theirs = await request(`${ws}/reimbursements/csv`, { actor: other });
    expect((theirs.json().csv as string).trim().split('\r\n')).toHaveLength(1);
  });
});

describe('where it is not', () => {
  test('organization mode off answers 404, and nothing is deleted', async () => {
    const { ws, owner, sam } = await club();
    const row = await filed(ws, sam);
    const off = await request(`${ws}/organization`, {
      method: 'PUT',
      actor: owner,
      payload: { on: false },
    });
    expect(off.statusCode).toBe(200);
    expect((await request(`${ws}/reimbursements`, { actor: sam })).statusCode).toBe(404);
    expect((await request(`${ws}/reimbursements/${row.id}`, { actor: sam })).statusCode).toBe(404);
    await request(`${ws}/organization`, { method: 'PUT', actor: owner, payload: { on: true } });
    expect((await request(`${ws}/reimbursements/${row.id}`, { actor: sam })).statusCode).toBe(200);
  });

  test('another workspace’s request is never found, nor listed', async () => {
    const { ws, owner, sam } = await club();
    const row = await filed(ws, sam);
    const other = await createWorkspace(owner, 'Drama Society');
    await turnOnOrganizationMode(owner, other.id);
    const away = `/workspaces/${other.id}`;
    expect((await request(`${away}/reimbursements/${row.id}`, { actor: owner })).statusCode).toBe(
      404,
    );
    expect(
      (await request(`${away}/reimbursements?view=all`, { actor: owner })).json().requests,
    ).toEqual([]);
    const receipt = row.receipts[0]!;
    expect(
      (await request(`${away}/reimbursements/${row.id}/receipts/${receipt.id}`, { actor: owner }))
        .statusCode,
    ).toBe(404);
    expect((await approve(away, owner, row)).statusCode).toBe(404);
  });

  test('a deleted account’s unsettled requests go, receipts, notices and all; approved and paid ones stay', async () => {
    const { ws, workspace, sam, dana, eli } = await club();
    const unsent = await draft(ws, sam, { ...DRAFT, purpose: 'Unsent snacks' });
    await addReceipt(ws, sam, unsent.id);
    const waiting = await filed(ws, sam, { ...DRAFT, purpose: 'Waiting for the Treasurer' });
    const back = await filed(ws, sam, { ...DRAFT, purpose: 'Sent back for a clearer receipt' });
    expect((await act(ws, dana, back.id, 'send-back', { reason: 'Blurry' })).statusCode).toBe(200);
    const withdrawn = await filed(ws, sam, { ...DRAFT, purpose: 'Changed my mind' });
    expect((await act(ws, sam, withdrawn.id, 'withdraw')).statusCode).toBe(200);
    const approved = await filed(ws, sam, { ...DRAFT, purpose: 'Approved chess clocks' });
    await approve(ws, dana, approved);
    await approve(ws, eli, approved);
    const paid = await filed(ws, sam, { ...DRAFT, purpose: 'Paid board game night' });
    await approve(ws, dana, paid);
    await approve(ws, eli, paid);
    expect((await act(ws, dana, paid.id, 'paid', { paidOn: TODAY })).statusCode).toBe(200);

    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: sam,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    const { db, eraserDb } = await getHarness();
    const kept = [approved.id, paid.id].sort();
    const left = await db.select({ id: reimbursementRequests.id }).from(reimbursementRequests);
    expect(left.map((row) => row.id).sort()).toEqual(kept);
    const receipts = await db
      .select({ requestId: reimbursementReceipts.requestId })
      .from(reimbursementReceipts);
    expect(receipts.map((row) => row.requestId).sort()).toEqual(kept);
    // The Treasurer is no longer told of a request that is gone.
    const notices = await db
      .select({ entityId: notifications.entityId })
      .from(notifications)
      .where(eq(notifications.kind, 'reimbursement'));
    for (const id of [waiting.id, back.id, withdrawn.id]) {
      expect(notices.map((row) => row.entityId)).not.toContain(id);
    }

    // What each was for was never in the hashed payload, and the erasure clears it.
    const trail = () =>
      db
        .select({ payload: auditEvents.payload, personal: auditEvents.personal })
        .from(auditEvents)
        .where(
          and(
            eq(auditEvents.workspaceId, workspace.id),
            like(auditEvents.eventType, 'reimbursement.%'),
          ),
        );
    const before = await trail();
    expect(before.some((event) => event.personal?.includes('Changed my mind'))).toBe(true);
    for (const event of before) expect(event.payload).not.toContain('Changed my mind');
    expect(await processErasureRequests(eraserDb)).toBe(1);
    for (const event of await trail()) {
      for (const purpose of ['Unsent snacks', 'Changed my mind', 'Approved chess clocks']) {
        expect(event.payload).not.toContain(purpose);
        expect(event.personal ?? '').not.toContain(purpose);
      }
    }
  });
});
