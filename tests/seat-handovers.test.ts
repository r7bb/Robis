import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runSeatHandovers } from '@robis/api/seat-handovers';
import { auditEvents, documents, handovers, seatHolders, workspaceMembers } from '@robis/database';
import { binderHeadings, seatToday, shiftDay } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';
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
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * Handovers between a seat's holders (O3), end to end on a frozen clock:
 * the API's scheduled look opens one two weeks before a term ends when the
 * seat has a next term, with a checklist from the binder and the seat's
 * open work; the outgoing holder writes the letter; both holders tick; it
 * completes on the incoming term's first day, recorded in the trail, and
 * makes the outgoing holder a guest only when an admin chose so. Who may
 * read and write it, and the retrospective that runs alongside.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

/** A frozen moment on a day: nine in the morning, UTC. */
const at = (day: string) => new Date(`${day}T09:00:00Z`);

type Detail = {
  handover: {
    id: string;
    state: string;
    opensOn: string;
    closesOn: string;
    removeAccess: boolean;
    from: { userId: string };
    to: { userId: string } | null;
    items: { id: string; label: string; doneAt: string | null; doneByName: string | null }[];
    letter: { id: string; title: string } | null;
    letterWritten: boolean;
    retro: { id: string; subjectName: string } | null;
  };
  may: { manage: boolean; tick: boolean; writeLetter: boolean; linkRetro: boolean };
  retroChoices: { start: { id: string; name: string }[]; link: { id: string }[] };
};

async function group() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Student Government');
  await turnOnOrganizationMode(owner, workspace.id);
  const dana = await createActor('Dana');
  const eli = await createActor('Eli');
  const sam = await createActor('Sam');
  const guest = await createActor('Guest');
  const stranger = await createActor('Stranger');
  await addMember(owner, workspace.id, dana, 'MEMBER');
  await addMember(owner, workspace.id, eli, 'MEMBER');
  await addMember(owner, workspace.id, sam, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  const seat = await request(`${ws}/seats`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Treasurer' },
  });
  expect(seat.statusCode).toBe(201);
  return { owner, dana, eli, sam, guest, stranger, workspace, ws, seatId: seat.json().seat.id };
}

async function giveTerm(
  ws: string,
  actor: Actor,
  seatId: string,
  payload: { userId: string; startsOn: string; endsOn?: string },
) {
  const given = await request(`${ws}/seats/${seatId}/terms`, { method: 'POST', actor, payload });
  expect(given.statusCode).toBe(201);
  return given.json().term.id as string;
}

async function handoverRows(workspaceId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select()
    .from(handovers)
    .where(eq(handovers.workspaceId, workspaceId))
    .orderBy(asc(handovers.createdAt));
}

async function trailOf(workspaceId: string, prefix: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({
      eventType: auditEvents.eventType,
      actorKind: auditEvents.actorKind,
      entityId: auditEvents.entityId,
      payload: auditEvents.payload,
    })
    .from(auditEvents)
    .where(eq(auditEvents.workspaceId, workspaceId))
    .orderBy(asc(auditEvents.seq));
  return rows
    .filter((row) => row.eventType.startsWith(prefix))
    .map((row) => ({ ...row, payload: JSON.parse(String(row.payload)) }));
}

const path = (ws: string, seatId: string, handoverId: string) =>
  `${ws}/seats/${seatId}/handovers/${handoverId}`;

const tick = (ws: string, seatId: string, d: Detail, i: number, actor: Actor, done = true) =>
  request(`${path(ws, seatId, d.handover.id)}/items/${d.handover.items[i]!.id}`, {
    method: 'PUT',
    actor,
    payload: { done },
  });

const LETTER = {
  wentWell: 'The budget passed early.',
  stop: 'Paying from a personal card.',
  watch: 'The audit in March.',
};

async function roleOf(workspaceId: string, userId: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));
  return row?.role;
}

describe('a handover, end to end on a frozen clock', () => {
  test('opens two weeks out, takes a letter and ticks, and completes on the new term’s first day', async () => {
    const { owner, dana, eli, sam, workspace, ws, seatId } = await group();
    const { db } = await getHarness();
    const today = seatToday();
    const lastDay = shiftDay(today, 14);
    const firstDay = shiftDay(today, 15);

    // The seat's open work: an issue on an open board, one on a private
    // board, a decision, and a closed issue that is no longer work.
    const board = await createProject(owner, workspace.id, 'Budget');
    const file = async (projectId: string, title: string) => {
      const made = await request(`${ws}/projects/${projectId}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title },
      });
      const id = made.json().issue.id as string;
      const given = await request(`${ws}/seat-owner`, {
        method: 'PUT',
        actor: owner,
        payload: { kind: 'issue', id, seatId },
      });
      expect(given.statusCode).toBe(200);
      return made.json().issue as { id: string; key: string };
    };
    const open = await file(board.id, 'File the reimbursements');
    const done = await file(board.id, 'Close last year’s books');
    await request(`${ws}/issues/${done.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'DONE' },
    });
    const hidden = await request(`${ws}/projects`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Payroll', private: true },
    });
    await file(hidden.json().project.id, 'Salaries for March');
    const proposed = await request(`${ws}/decisions`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Use one bank account', statement: 'All money goes through one.' },
    });
    const decision = proposed.json().decision as { id: string; key: string };
    await request(`${ws}/seat-owner`, {
      method: 'PUT',
      actor: owner,
      payload: { kind: 'decision', id: decision.id, seatId },
    });

    const danaTerm = await giveTerm(ws, owner, seatId, {
      userId: dana.id,
      startsOn: shiftDay(today, -300),
      endsOn: lastDay,
    });
    const eliTerm = await giveTerm(ws, owner, seatId, { userId: eli.id, startsOn: firstDay });

    // Fifteen days out: not yet.
    expect((await runSeatHandovers(db, at(shiftDay(today, -1)))).opened).toBe(0);
    expect(await handoverRows(workspace.id)).toEqual([]);

    // Fourteen days out, the scheduled look opens it, once.
    expect((await runSeatHandovers(db, at(today))).opened).toBe(1);
    expect((await runSeatHandovers(db, at(today))).opened).toBe(0);
    const [row] = await handoverRows(workspace.id);
    expect(row).toMatchObject({
      seatId,
      fromTermId: danaTerm,
      toTermId: eliTerm,
      opensOn: today,
      closesOn: firstDay,
      state: 'open',
      removeAccess: false,
    });

    const read = async (actor: Actor) => {
      const got = await request(path(ws, seatId, row!.id), { actor });
      expect(got.statusCode).toBe(200);
      return got.json() as Detail;
    };
    let detail = await read(dana);
    // The binder's sections, then the open work everyone may read: never
    // the private board's issue, never the finished one.
    expect(detail.handover.items.map((item) => item.label)).toEqual([
      ...binderHeadings('en').map((heading) => `Go through “${heading}” in the binder together`),
      `Hand on ${open.key}: File the reimbursements`,
      `Hand on ${decision.key}: Use one bank account`,
    ]);
    expect(JSON.stringify(detail)).not.toContain('Salaries for March');
    expect(detail.may).toEqual({ manage: false, tick: true, writeLetter: true, linkRetro: true });
    expect((await read(eli)).may).toMatchObject({ tick: true, writeLetter: false });
    expect((await read(sam)).may).toMatchObject({ tick: false, writeLetter: false });

    // The seat's page shows it.
    const page = await request(`${ws}/seats/${seatId}`, { actor: sam });
    expect(page.json().handovers).toMatchObject([
      { id: row!.id, state: 'open', fromName: 'Dana', toName: 'Eli', closesOn: firstDay },
    ]);

    // Dana writes the letter: a document owned by the seat, once.
    const letter = await request(`${path(ws, seatId, row!.id)}/letter`, {
      method: 'POST',
      actor: dana,
      payload: LETTER,
    });
    expect(letter.statusCode).toBe(201);
    detail = letter.json() as Detail;
    expect(detail.handover.letter?.title).toBe('Letter to the next Treasurer');
    const doc = await request(`${ws}/documents/${detail.handover.letter!.id}`, { actor: eli });
    expect(doc.json().document.ownerSeatId).toBe(seatId);
    expect(doc.json().document.text).toContain('## What to watch\n\nThe audit in March.');
    const again = await request(`${path(ws, seatId, row!.id)}/letter`, {
      method: 'POST',
      actor: dana,
      payload: LETTER,
    });
    expect(again.statusCode).toBe(409);
    const eliLetter = await request(`${path(ws, seatId, row!.id)}/letter`, {
      method: 'POST',
      actor: eli,
      payload: LETTER,
    });
    expect(eliLetter.statusCode).toBe(403);

    // Both holders tick; someone else may not.
    expect((await tick(ws, seatId, detail, 0, eli)).statusCode).toBe(200);
    const ticked = await tick(ws, seatId, detail, 1, dana);
    expect(ticked.statusCode).toBe(200);
    expect((ticked.json() as Detail).handover.items[1]).toMatchObject({ doneByName: 'Dana' });
    expect((await tick(ws, seatId, detail, 2, sam)).statusCode).toBe(403);

    // Dana's last day: still open, and the seat still hers.
    expect((await runSeatHandovers(db, at(lastDay))).completed).toBe(0);
    expect((await seatHolders(db, workspace.id, lastDay, [seatId])).get(seatId)?.userId).toBe(
      dana.id,
    );

    // The new term's first day: complete, and the seat (with all it owns) is Eli's.
    expect((await runSeatHandovers(db, at(firstDay))).completed).toBe(1);
    expect((await runSeatHandovers(db, at(firstDay))).completed).toBe(0);
    expect((await seatHolders(db, workspace.id, firstDay, [seatId])).get(seatId)?.userId).toBe(
      eli.id,
    );
    detail = await read(dana);
    expect(detail.handover.state).toBe('completed');
    expect(detail.may).toMatchObject({ tick: false, writeLetter: false, linkRetro: false });
    // The checklist is final: no more ticks.
    const late = await tick(ws, seatId, detail, 3, eli);
    expect(late.statusCode).toBe(409);
    expect(late.json().error).toBe('handover_closed');
    // Dana stays a member unless an admin chose otherwise: an alumna who still reads.
    expect(await roleOf(workspace.id, dana.id)).toBe('MEMBER');

    const trail = await trailOf(workspace.id, 'handover.');
    expect(trail.map((e) => [e.eventType, e.actorKind])).toEqual([
      ['handover.opened', 'system'],
      ['handover.letter_written', 'human'],
      ['handover.item_done', 'human'],
      ['handover.item_done', 'human'],
      ['handover.completed', 'system'],
    ]);
    expect(trail.every((e) => e.entityId === row!.id)).toBe(true);
    expect(trail.at(-1)?.payload).toMatchObject({
      name: 'Treasurer',
      done: 2,
      total: binderHeadings('en').length + 2,
      removeAccess: false,
      accessRemoved: false,
    });
    expect(await trailOf(workspace.id, 'member.role_changed')).toEqual([]);
  });

  test('the paying seat’s checklist names each dues record and budget in use; another seat’s does not', async () => {
    const { owner, dana, eli, sam, workspace, ws, seatId } = await group();
    const { db } = await getHarness();
    const today = seatToday();
    const period = (name: string) =>
      request(`${ws}/dues`, {
        method: 'POST',
        actor: owner,
        payload: { name, amountMinor: 1500, currency: 'GBP', dueOn: null },
      });
    expect((await period('Spring term')).statusCode).toBe(201);
    const budget = (name: string) =>
      request(`${ws}/budgets`, {
        method: 'POST',
        actor: owner,
        payload: {
          name,
          startsOn: shiftDay(today, -30),
          endsOn: shiftDay(today, 90),
          lines: [{ name: 'Snacks', kind: 'spending', plannedMinor: 10_000 }],
        },
      });
    expect((await budget('Spring 2027')).statusCode).toBe(201);
    const pastBudget = (await budget('Autumn 2026')).json().budget as { id: string };
    const shelved = await request(`${ws}/budgets/${pastBudget.id}/archive`, {
      method: 'POST',
      actor: owner,
    });
    expect(shelved.statusCode).toBe(200);
    const old = (await period('Last year')).json().period as { id: string };
    const archived = await request(`${ws}/dues/${old.id}/archive`, {
      method: 'POST',
      actor: owner,
    });
    expect(archived.statusCode).toBe(200);
    const other = await request(`${ws}/seats`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Secretary' },
    });
    const secretaryId = other.json().seat.id as string;
    for (const [seat, from, to] of [
      [seatId, dana, eli],
      [secretaryId, sam, owner],
    ] as const) {
      await giveTerm(ws, owner, seat, {
        userId: from.id,
        startsOn: shiftDay(today, -300),
        endsOn: shiftDay(today, 14),
      });
      await giveTerm(ws, owner, seat, { userId: to.id, startsOn: shiftDay(today, 15) });
    }

    expect((await runSeatHandovers(db, at(today))).opened).toBe(2);
    const labels = async (seat: string) => {
      const row = (await handoverRows(workspace.id)).find((r) => r.seatId === seat);
      const got = await request(path(ws, seat, row!.id), { actor: sam });
      return (got.json() as Detail).handover.items.map((item) => item.label);
    };
    const treasurer = await labels(seatId);
    expect(treasurer.slice(-2)).toEqual([
      'Hand on the “Spring term” dues record',
      'Hand on the “Spring 2027” budget',
    ]);
    expect(treasurer.join('\n')).not.toContain('Last year');
    expect(treasurer.join('\n')).not.toContain('Autumn 2026');
    const secretary = (await labels(secretaryId)).join('\n');
    expect(secretary).not.toContain('dues');
    expect(secretary).not.toContain('budget');
  });

  test('opens nothing for a term with no next term, until an admin names one', async () => {
    const { owner, dana, eli, workspace, ws, seatId } = await group();
    const { db } = await getHarness();
    const today = seatToday();
    await giveTerm(ws, owner, seatId, {
      userId: dana.id,
      startsOn: shiftDay(today, -100),
      endsOn: shiftDay(today, 3),
    });
    expect((await runSeatHandovers(db, at(today))).opened).toBe(0);

    // An admin opens it by hand and names Eli: Eli's term starts the day after Dana's.
    const opened = await request(`${ws}/seats/${seatId}/handovers`, {
      method: 'POST',
      actor: owner,
      payload: { incomingUserId: eli.id },
    });
    expect(opened.statusCode).toBe(201);
    const detail = opened.json() as Detail;
    expect(detail.handover).toMatchObject({
      state: 'open',
      opensOn: today,
      closesOn: shiftDay(today, 4),
      to: { userId: eli.id, startsOn: shiftDay(today, 4) },
    });
    const twice = await request(`${ws}/seats/${seatId}/handovers`, {
      method: 'POST',
      actor: owner,
      payload: {},
    });
    expect(twice.statusCode).toBe(409);
    expect(twice.json().error).toBe('handover_exists');
    expect((await runSeatHandovers(db, at(shiftDay(today, 4)))).completed).toBe(1);
    expect((await trailOf(workspace.id, 'handover.')).map((e) => e.actorKind)).toEqual([
      'human',
      'system',
    ]);
  });

  test('a handover opened with nobody named waits, and takes the next term once there is one', async () => {
    const { owner, dana, eli, workspace, ws, seatId } = await group();
    const { db } = await getHarness();
    const today = seatToday();
    await giveTerm(ws, owner, seatId, {
      userId: dana.id,
      startsOn: shiftDay(today, -100),
      endsOn: shiftDay(today, 5),
    });
    const opened = await request(`${ws}/seats/${seatId}/handovers`, {
      method: 'POST',
      actor: owner,
      payload: {},
    });
    expect(opened.statusCode).toBe(201);
    expect((opened.json() as Detail).handover).toMatchObject({
      to: null,
      closesOn: shiftDay(today, 6),
    });
    // Nobody to hand over to: it does not complete.
    expect((await runSeatHandovers(db, at(shiftDay(today, 6)))).completed).toBe(0);

    await giveTerm(ws, owner, seatId, { userId: eli.id, startsOn: shiftDay(today, 8) });
    const looked = await runSeatHandovers(db, at(shiftDay(today, 7)));
    expect(looked).toMatchObject({ linked: 1, completed: 0 });
    const [row] = await handoverRows(workspace.id);
    expect(row).toMatchObject({ closesOn: shiftDay(today, 8), state: 'open' });
    expect((await runSeatHandovers(db, at(shiftDay(today, 8)))).completed).toBe(1);
  });
});

describe('making the outgoing holder a guest at the end', () => {
  test('when an admin chose it, a member becomes a guest on completion, in the trail', async () => {
    const { owner, dana, eli, workspace, ws, seatId } = await group();
    const { db } = await getHarness();
    const today = seatToday();
    await giveTerm(ws, owner, seatId, {
      userId: dana.id,
      startsOn: shiftDay(today, -100),
      endsOn: shiftDay(today, 2),
    });
    const opened = await request(`${ws}/seats/${seatId}/handovers`, {
      method: 'POST',
      actor: owner,
      payload: { incomingUserId: eli.id, removeAccess: true },
    });
    expect(opened.statusCode).toBe(201);
    expect((opened.json() as Detail).handover.removeAccess).toBe(true);

    expect((await runSeatHandovers(db, at(shiftDay(today, 3)))).completed).toBe(1);
    expect(await roleOf(workspace.id, dana.id)).toBe('GUEST');
    const [changed] = await trailOf(workspace.id, 'member.role_changed');
    expect(changed).toMatchObject({
      actorKind: 'system',
      entityId: dana.id,
      payload: { from: 'MEMBER', to: 'GUEST' },
    });
    const [completed] = await trailOf(workspace.id, 'handover.completed');
    expect(completed?.payload).toMatchObject({ removeAccess: true, accessRemoved: true });
    // A guest still reads the seat and the handover: an alumna.
    const handoverId = (opened.json() as Detail).handover.id;
    expect((await request(path(ws, seatId, handoverId), { actor: dana })).statusCode).toBe(200);
  });

  test('is off by default, set by admins only, and an admin keeps their role', async () => {
    const { owner, dana, eli, sam, workspace, ws, seatId } = await group();
    const { db } = await getHarness();
    const today = seatToday();
    const promoted = await request(`${ws}/members/${dana.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { role: 'ADMIN' },
    });
    expect(promoted.statusCode).toBe(200);
    await giveTerm(ws, owner, seatId, {
      userId: dana.id,
      startsOn: shiftDay(today, -100),
      endsOn: shiftDay(today, 2),
    });
    await giveTerm(ws, owner, seatId, { userId: eli.id, startsOn: shiftDay(today, 3) });
    await runSeatHandovers(db, at(today));
    const [row] = await handoverRows(workspace.id);
    expect(row?.removeAccess).toBe(false);

    const set = (actor: Actor) =>
      request(path(ws, seatId, row!.id), {
        method: 'PATCH',
        actor,
        payload: { removeAccess: true },
      });
    expect((await set(sam)).statusCode).toBe(403);
    expect((await set(eli)).statusCode).toBe(403);
    const changed = await set(owner);
    expect(changed.statusCode).toBe(200);
    expect((changed.json() as Detail).handover.removeAccess).toBe(true);

    expect((await runSeatHandovers(db, at(shiftDay(today, 3)))).completed).toBe(1);
    expect(await roleOf(workspace.id, dana.id)).toBe('ADMIN');
    const [completed] = await trailOf(workspace.id, 'handover.completed');
    expect(completed?.payload).toMatchObject({ removeAccess: true, accessRemoved: false });
    expect(await trailOf(workspace.id, 'member.role_changed')).toHaveLength(1);
  });
});

describe('who may do what', () => {
  async function opened() {
    const setup = await group();
    const { owner, dana, eli, ws, seatId, workspace } = setup;
    const { db, ownerDb } = await getHarness();
    const today = seatToday();
    await giveTerm(ws, owner, seatId, {
      userId: dana.id,
      startsOn: shiftDay(today, -100),
      endsOn: shiftDay(today, 4),
    });
    await giveTerm(ws, owner, seatId, { userId: eli.id, startsOn: shiftDay(today, 5) });
    await runSeatHandovers(db, at(today));
    const [row] = await handoverRows(workspace.id);
    const detail = (await request(path(ws, seatId, row!.id), { actor: owner })).json() as Detail;
    // An observer is a guest an admin made the course team's observer.
    const observer = await createActor('Observer');
    await addMember(owner, workspace.id, observer, 'GUEST');
    await ownerDb
      .update(workspaceMembers)
      .set({ observerSince: new Date() })
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspace.id),
          eq(workspaceMembers.userId, observer.id),
        ),
      );
    const agent = await request(`${ws}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Note taker', role: 'MEMBER' },
    });
    expect(agent.statusCode).toBe(201);
    const agentHeaders = { authorization: `Bearer ${agent.json().token.secret}` };
    return { ...setup, detail, observer, agentHeaders };
  }

  test('a stranger finds nothing; another workspace’s handover is not found through yours', async () => {
    const { stranger, owner, ws, seatId, detail } = await opened();
    const here = path(ws, seatId, detail.handover.id);
    expect((await request(here, { actor: stranger })).statusCode).toBe(404);
    expect(
      (await request(`${ws}/seats/${seatId}/handovers`, { method: 'POST', actor: stranger }))
        .statusCode,
    ).toBe(404);
    const other = await createActor('Elsewhere');
    const away = await createWorkspace(other, 'Away');
    await turnOnOrganizationMode(other, away.id);
    const theirSeat = await request(`/workspaces/${away.id}/seats`, {
      method: 'POST',
      actor: other,
      payload: { name: 'Chair' },
    });
    const elsewhere = `/workspaces/${away.id}/seats/${theirSeat.json().seat.id}/handovers/${detail.handover.id}`;
    expect((await request(elsewhere, { actor: other })).statusCode).toBe(404);
    expect(
      (await request(path(ws, theirSeat.json().seat.id, detail.handover.id), { actor: owner }))
        .statusCode,
    ).toBe(404);
  });

  test('guests and agents read it and write nothing; an old observer seat opens nothing', async () => {
    const { guest, observer, agentHeaders, ws, seatId, detail } = await opened();
    const here = path(ws, seatId, detail.handover.id);
    const itemAt = `${here}/items/${detail.handover.items[0]!.id}`;
    expect((await request(here, { actor: observer })).statusCode).toBe(404);
    for (const actor of [guest]) {
      const got = await request(here, { actor });
      expect(got.statusCode).toBe(200);
      expect((got.json() as Detail).may).toEqual({
        manage: false,
        tick: false,
        writeLetter: false,
        linkRetro: false,
      });
      expect(
        (await request(itemAt, { method: 'PUT', actor, payload: { done: true } })).statusCode,
      ).toBe(403);
      expect(
        (await request(`${here}/letter`, { method: 'POST', actor, payload: LETTER })).statusCode,
      ).toBe(403);
    }
    expect((await request(here, { headers: agentHeaders })).statusCode).toBe(200);
    expect(
      (
        await request(itemAt, {
          method: 'PUT',
          headers: agentHeaders,
          payload: { done: true },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await request(`${here}/cancel`, { method: 'POST', headers: agentHeaders })).statusCode,
    ).toBe(403);
  });

  test('only admins open and cancel; a cancelled handover is not opened again by itself', async () => {
    const { owner, dana, sam, workspace, ws, seatId, detail } = await opened();
    const { db } = await getHarness();
    const here = path(ws, seatId, detail.handover.id);
    for (const actor of [dana, sam]) {
      expect((await request(`${here}/cancel`, { method: 'POST', actor })).statusCode).toBe(403);
      expect(
        (await request(`${ws}/seats/${seatId}/handovers`, { method: 'POST', actor, payload: {} }))
          .statusCode,
      ).toBe(403);
    }
    const cancelled = await request(`${here}/cancel`, { method: 'POST', actor: owner });
    expect(cancelled.statusCode).toBe(200);
    expect((cancelled.json() as Detail).handover.state).toBe('cancelled');
    expect((await runSeatHandovers(db, at(seatToday()))).opened).toBe(0);
    expect((await handoverRows(workspace.id)).map((row) => row.state)).toEqual(['cancelled']);
    expect((await trailOf(workspace.id, 'handover.')).map((e) => e.eventType)).toEqual([
      'handover.opened',
      'handover.cancelled',
    ]);
  });
});

describe('the retrospective alongside', () => {
  test('a holder starts one for a board’s milestone from the handover, or links one already started', async () => {
    const { owner, dana, eli, sam, workspace, ws, seatId } = await group();
    const { db } = await getHarness();
    const today = seatToday();
    await giveTerm(ws, owner, seatId, {
      userId: dana.id,
      startsOn: shiftDay(today, -100),
      endsOn: shiftDay(today, 4),
    });
    await giveTerm(ws, owner, seatId, { userId: eli.id, startsOn: shiftDay(today, 5) });
    await runSeatHandovers(db, at(today));
    const [row] = await handoverRows(workspace.id);
    const board = await createProject(owner, workspace.id, 'Board');
    const milestone = await request(`${ws}/projects/${board.id}/milestones`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'End of the year' },
    });
    expect(milestone.statusCode).toBe(201);
    const milestoneId = milestone.json().milestone.id as string;

    const detail = (await request(path(ws, seatId, row!.id), { actor: dana })).json() as Detail;
    expect(detail.retroChoices.start.map((choice) => choice.name)).toContain('End of the year');

    const retroAt = `${path(ws, seatId, row!.id)}/retro`;
    const refused = await request(retroAt, {
      method: 'PUT',
      actor: sam,
      payload: { subjectKind: 'milestone', subjectId: milestoneId },
    });
    expect(refused.statusCode).toBe(403);
    const started = await request(retroAt, {
      method: 'PUT',
      actor: dana,
      payload: { subjectKind: 'milestone', subjectId: milestoneId },
    });
    expect(started.statusCode).toBe(200);
    const linked = (started.json() as Detail).handover.retro;
    expect(linked).toMatchObject({ subjectName: 'End of the year' });
    // It is the board's ordinary retrospective, readable on its own.
    expect((await request(`${ws}/retros/${linked!.id}`, { actor: sam })).statusCode).toBe(200);

    // Linked again by id from the incoming holder: the same one.
    const again = await request(retroAt, {
      method: 'PUT',
      actor: eli,
      payload: { retroId: linked!.id },
    });
    expect(again.statusCode).toBe(200);
    expect((again.json() as Detail).handover.retro?.id).toBe(linked!.id);
    const bad = await request(retroAt, { method: 'PUT', actor: eli, payload: {} });
    expect(bad.statusCode).toBe(400);

    // Once the handover is closed, asking for another starts nothing.
    const spring = await request(`${ws}/projects/${board.id}/milestones`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Spring' },
    });
    const cancel = await request(`${path(ws, seatId, row!.id)}/cancel`, {
      method: 'POST',
      actor: owner,
    });
    expect(cancel.statusCode).toBe(200);
    const closed = await request(retroAt, {
      method: 'PUT',
      actor: dana,
      payload: { subjectKind: 'milestone', subjectId: spring.json().milestone.id as string },
    });
    expect(closed.statusCode).toBe(409);

    expect((await trailOf(workspace.id, 'retro.started')).length).toBe(1);
    expect((await trailOf(workspace.id, 'handover.retro_linked')).length).toBe(2);
  });
});

describe('the letter', () => {
  test('is a document of the seat, in the workspace for everyone who reads the seat', async () => {
    const { owner, dana, eli, guest, workspace, ws, seatId } = await group();
    const { db, ownerDb } = await getHarness();
    const today = seatToday();
    await giveTerm(ws, owner, seatId, {
      userId: dana.id,
      startsOn: shiftDay(today, -100),
      endsOn: shiftDay(today, 4),
    });
    await giveTerm(ws, owner, seatId, { userId: eli.id, startsOn: shiftDay(today, 5) });
    await runSeatHandovers(db, at(today));
    const [row] = await handoverRows(workspace.id);
    const written = await request(`${path(ws, seatId, row!.id)}/letter`, {
      method: 'POST',
      actor: dana,
      payload: { ...LETTER, stop: '   ' },
    });
    expect(written.statusCode).toBe(400);
    const ok = await request(`${path(ws, seatId, row!.id)}/letter`, {
      method: 'POST',
      actor: dana,
      payload: LETTER,
    });
    expect(ok.statusCode).toBe(201);
    const letterId = (ok.json() as Detail).handover.letter!.id;
    const [doc] = await ownerDb
      .select({ ownerSeatId: documents.ownerSeatId, createdBy: documents.createdBy })
      .from(documents)
      .where(eq(documents.id, letterId));
    expect(doc).toEqual({ ownerSeatId: seatId, createdBy: dana.id });
    const forGuest = (await request(path(ws, seatId, row!.id), { actor: guest })).json() as Detail;
    expect(forGuest.handover.letterWritten).toBe(true);
    const seatPage = await request(`${ws}/seats/${seatId}`, { actor: eli });
    expect(seatPage.json().owns.documents.map((d: { id: string }) => d.id)).toContain(letterId);
  });
});
