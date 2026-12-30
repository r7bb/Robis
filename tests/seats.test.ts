import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, decisions, documents, issues, users } from '@robis/database';
import { seatPath, seatToday } from '@robis/shared';
import { and, asc, eq, inArray } from 'drizzle-orm';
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
 * Seats and terms (organization mode, O1) and binders (O2): an admin adds
 * a seat and it gets its binder, owned by the seat; members, guests and
 * the observer read seats, strangers find nothing; work given to a seat is
 * shown as its holder's, and a change of holder moves it with one term
 * event and no change at all to the work or its history. One holder at a
 * time; a private board's work stays its people's on the seat's page.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;
const daysFrom = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

type Seat = {
  id: string;
  name: string;
  binderDocumentId: string | null;
  holder: { userId: string | null; name: string | null; endsOn: string } | null;
};

async function group() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Student Government');
  await turnOnOrganizationMode(owner, workspace.id);
  const dana = await createActor('Dana');
  const eli = await createActor('Eli');
  const guest = await createActor('Advisor');
  const stranger = await createActor('Stranger');
  await addMember(owner, workspace.id, dana, 'MEMBER');
  await addMember(owner, workspace.id, eli, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  return { owner, dana, eli, guest, stranger, workspace, ws };
}

async function addSeat(ws: string, actor: Actor, payload: Record<string, unknown>) {
  const made = await request(`${ws}/seats`, { method: 'POST', actor, payload });
  expect(made.statusCode).toBe(201);
  return made.json().seat as Seat;
}

async function giveTerm(
  ws: string,
  actor: Actor,
  seatId: string,
  payload: { userId: string; startsOn?: string; endsOn?: string },
) {
  return request(`${ws}/seats/${seatId}/terms`, { method: 'POST', actor, payload });
}

const giveTo = (ws: string, actor: Actor, kind: string, id: string, seatId: string | null) =>
  request(`${ws}/seat-owner`, { method: 'PUT', actor, payload: { kind, id, seatId } });

async function eventsAbout(entityIds: readonly string[]) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({
      eventType: auditEvents.eventType,
      entityType: auditEvents.entityType,
      entityId: auditEvents.entityId,
      payload: auditEvents.payload,
      personal: auditEvents.personal,
    })
    .from(auditEvents)
    .where(inArray(auditEvents.entityId, [...entityIds]))
    .orderBy(asc(auditEvents.seq));
}

describe('adding a seat', () => {
  test('an admin adds a seat and it gets its binder, made from the template and owned by the seat', async () => {
    const { owner, workspace, ws } = await group();
    const seat = await addSeat(ws, owner, {
      name: 'Treasurer',
      description: 'Keeps the money straight.',
      duties: 'Budget, reimbursements, the yearly audit.',
      voting: true,
    });
    expect(seat.name).toBe('Treasurer');
    expect(seat.holder).toBeNull();
    expect(seat.binderDocumentId).not.toBeNull();

    const binder = await request(`${ws}/documents/${seat.binderDocumentId}`, { actor: owner });
    expect(binder.statusCode).toBe(200);
    const doc = binder.json().document;
    expect(doc.title).toBe('Binder: Treasurer');
    expect(doc.draft).toBe(false);
    expect(doc.ownerSeatId).toBe(seat.id);
    expect(doc.ownerSeat).toMatchObject({ id: seat.id, name: 'Treasurer', holderId: null });
    for (const heading of [
      '## How to do the job',
      '## Contacts',
      '## Recurring dates',
      '## Where passwords are kept',
      '## What this seat owns',
    ]) {
      expect(doc.text).toContain(heading);
    }
    expect(doc.text).toContain('Passwords are NOT kept in this binder.');
    expect(doc.text).toContain(`(${seatPath(workspace.id, seat.id)})`);

    const page = await request(`${ws}/seats/${seat.id}`, { actor: owner });
    expect(page.statusCode).toBe(200);
    expect(page.json().binder).toEqual({ id: seat.binderDocumentId, title: 'Binder: Treasurer' });
    expect(page.json().owns.documents).toEqual([
      { id: seat.binderDocumentId, title: 'Binder: Treasurer' },
    ]);

    const trail = await eventsAbout([seat.id]);
    expect(trail.map((e) => e.eventType)).toEqual(['seat.created']);
  });

  test('the binder starts in the language of whoever adds the seat', async () => {
    const { owner, ws } = await group();
    const { ownerDb } = await getHarness();
    await ownerDb.update(users).set({ locale: 'es' }).where(eq(users.id, owner.id));
    const seat = await addSeat(ws, owner, { name: 'Tesorería' });
    const binder = await request(`${ws}/documents/${seat.binderDocumentId}`, { actor: owner });
    expect(binder.json().document.title).toBe('Carpeta: Tesorería');
    expect(binder.json().document.text).toContain('Las contraseñas NO se guardan en esta carpeta.');
  });

  test('two seats in use never share a name, in any case', async () => {
    const { owner, ws } = await group();
    await addSeat(ws, owner, { name: 'President' });
    const again = await request(`${ws}/seats`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'president' },
    });
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('name_taken');
  });
});

describe('who may do what', () => {
  test('members and guests read seats; only admins and owners manage them; strangers find nothing', async () => {
    const { owner, dana, guest, stranger, ws } = await group();
    const seat = await addSeat(ws, owner, { name: 'Secretary' });

    for (const reader of [dana, guest]) {
      const list = await request(`${ws}/seats`, { actor: reader });
      expect(list.statusCode).toBe(200);
      expect(list.json().mayManage).toBe(false);
      expect(list.json().seats.map((s: Seat) => s.name)).toEqual(['Secretary']);
      expect((await request(`${ws}/seats/${seat.id}`, { actor: reader })).statusCode).toBe(200);
    }
    expect((await request(`${ws}/seats`, { actor: owner })).json().mayManage).toBe(true);

    const refused = await request(`${ws}/seats`, {
      method: 'POST',
      actor: dana,
      payload: { name: 'Mine' },
    });
    expect(refused.statusCode).toBe(403);
    expect((await giveTerm(ws, dana, seat.id, { userId: dana.id })).statusCode).toBe(403);
    const renamed = await request(`${ws}/seats/${seat.id}`, {
      method: 'PATCH',
      actor: dana,
      payload: { name: 'Mine' },
    });
    expect(renamed.statusCode).toBe(403);

    expect((await request(`${ws}/seats`, { actor: stranger })).statusCode).toBe(404);
    expect((await request(`${ws}/seats/${seat.id}`, { actor: stranger })).statusCode).toBe(404);
    expect((await giveTerm(ws, stranger, seat.id, { userId: stranger.id })).statusCode).toBe(404);
  });

  test('another workspace’s seat is not found through your own', async () => {
    const { owner, ws } = await group();
    const other = await createActor('Elsewhere');
    const away = await createWorkspace(other, 'Away');
    await turnOnOrganizationMode(other, away.id);
    const theirs = await addSeat(`/workspaces/${away.id}`, other, { name: 'Chair' });
    expect((await request(`${ws}/seats/${theirs.id}`, { actor: owner })).statusCode).toBe(404);
    expect((await giveTerm(ws, owner, theirs.id, { userId: owner.id })).statusCode).toBe(404);
  });

  test('a seat is held by a member: not a guest, not a stranger', async () => {
    const { owner, guest, stranger, ws } = await group();
    const seat = await addSeat(ws, owner, { name: 'Secretary' });
    for (const who of [guest, stranger]) {
      const refused = await giveTerm(ws, owner, seat.id, { userId: who.id });
      expect(refused.statusCode).toBe(400);
      expect(refused.json().error).toBe('bad_holder');
    }
  });
});

describe('changing the holder', () => {
  test('moves what the seat owns to the new holder without touching the work or its history', async () => {
    const { owner, dana, eli, ws } = await group();
    const { ownerDb } = await getHarness();
    const today = seatToday();
    const board = await createProject(owner, ws.split('/')[2]!, 'Budget');
    const seat = await addSeat(ws, owner, { name: 'Treasurer' });

    const filed = await request(`${ws}/projects/${board.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'File the reimbursements' },
    });
    const issueId = filed.json().issue.id as string;
    const proposed = await request(`${ws}/decisions`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Use one bank account', statement: 'All money goes through one account.' },
    });
    expect(proposed.statusCode).toBe(201);
    const decisionId = proposed.json().decision.id as string;
    const started = await request(`${ws}/documents`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Budget 2027' },
    });
    const documentId = started.json().document.id as string;

    for (const [kind, id] of [
      ['issue', issueId],
      ['decision', decisionId],
      ['document', documentId],
    ] as const) {
      const given = await giveTo(ws, owner, kind, id, seat.id);
      expect(given.statusCode).toBe(200);
      expect(given.json().ownerSeat).toMatchObject({ id: seat.id, holderId: null });
    }

    // Dana has held it for a month.
    const danaTerm = await giveTerm(ws, owner, seat.id, {
      userId: dana.id,
      startsOn: daysFrom(today, -30),
    });
    expect(danaTerm.statusCode).toBe(201);
    expect(danaTerm.json().term).toMatchObject({ userId: dana.id, state: 'current' });

    const ownerNames = async () => {
      const [issue, decision, document] = await Promise.all([
        request(`${ws}/issues/${issueId}`, { actor: dana }),
        request(`${ws}/decisions/${decisionId}`, { actor: dana }),
        request(`${ws}/documents/${documentId}`, { actor: dana }),
      ]);
      return [
        issue.json().issue.ownerSeat,
        decision.json().decision.ownerSeat,
        document.json().document.ownerSeat,
      ].map((owned) => `${owned.name} (${owned.holderName})`);
    };
    expect(await ownerNames()).toEqual(Array(3).fill('Treasurer (Dana)'));

    const rows = () =>
      Promise.all([
        ownerDb.select().from(issues).where(eq(issues.id, issueId)),
        ownerDb.select().from(decisions).where(eq(decisions.id, decisionId)),
        ownerDb
          .select({
            id: documents.id,
            title: documents.title,
            ownerSeatId: documents.ownerSeatId,
            updatedAt: documents.updatedAt,
          })
          .from(documents)
          .where(eq(documents.id, documentId)),
      ]);
    const before = await rows();
    const itemEventsBefore = await eventsAbout([issueId, decisionId, documentId]);
    const seatEventsBefore = (await eventsAbout([seat.id])).length;

    // Eli takes the seat from today.
    const eliTerm = await giveTerm(ws, owner, seat.id, { userId: eli.id });
    expect(eliTerm.statusCode).toBe(201);
    expect(eliTerm.json().seat.holder).toMatchObject({ userId: eli.id, name: 'Eli' });

    expect(await ownerNames()).toEqual(Array(3).fill('Treasurer (Eli)'));
    // Not one field of the work changed, and nothing was written about it.
    expect(await rows()).toEqual(before);
    expect(await eventsAbout([issueId, decisionId, documentId])).toEqual(itemEventsBefore);
    // The change of holder is the term's own record: Dana's ends, Eli's starts.
    const seatEvents = (await eventsAbout([seat.id])).slice(seatEventsBefore);
    expect(seatEvents.map((e) => e.eventType)).toEqual(['seat.term_ended', 'seat.term_started']);
    expect(JSON.parse(String(seatEvents[1]?.payload))).toMatchObject({
      name: 'Treasurer',
      startsOn: today,
    });
    // Who held it is kept beside the event, so erasing them erases it there.
    expect(String(seatEvents[1]?.payload)).not.toContain(eli.username);
    expect(seatEvents[1]?.personal).toContain(eli.username);

    const page = await request(`${ws}/seats/${seat.id}`, { actor: dana });
    expect(
      page.json().terms.map((t: { name: string; state: string }) => [t.name, t.state]),
    ).toEqual([
      ['Eli', 'current'],
      ['Dana', 'past'],
    ]);
    expect(page.json().terms[1].endsOn).toBe(daysFrom(today, -1));
    expect(page.json().owns.issues).toHaveLength(1);
    expect(page.json().owns.decisions).toHaveLength(1);
    expect(page.json().owns.documents.map((d: { id: string }) => d.id)).toContain(documentId);
  });

  test('one holder at a time: a term that would overlap another is refused', async () => {
    const { owner, dana, eli, ws } = await group();
    const today = seatToday();
    const seat = await addSeat(ws, owner, { name: 'President' });
    const first = await giveTerm(ws, owner, seat.id, { userId: dana.id, startsOn: today });
    expect(first.statusCode).toBe(201);
    // Starting the same day is not a change of holder: it is refused, not swallowed.
    const sameDay = await giveTerm(ws, owner, seat.id, { userId: eli.id, startsOn: today });
    expect(sameDay.statusCode).toBe(409);
    expect(sameDay.json().error).toBe('overlap');

    const later = await giveTerm(ws, owner, seat.id, {
      userId: eli.id,
      startsOn: daysFrom(today, 400),
      endsOn: daysFrom(today, 500),
    });
    expect(later.statusCode).toBe(201);
    // From ten days on, Dana's term would give way, but this one runs into Eli's.
    const between = await giveTerm(ws, owner, seat.id, {
      userId: owner.id,
      startsOn: daysFrom(today, 10),
      endsOn: daysFrom(today, 450),
    });
    expect(between.statusCode).toBe(409);
    // Refused whole: Dana's term was not shortened either.
    const page = await request(`${ws}/seats/${seat.id}`, { actor: owner });
    expect(page.json().seat.holder).toMatchObject({
      userId: dana.id,
      endsOn: first.json().term.endsOn,
    });
  });

  test('a term runs its seat’s usual length unless told, and ends early only within its days', async () => {
    const { owner, dana, ws } = await group();
    const seat = await addSeat(ws, owner, { name: 'Senator', termMonths: 6 });
    const given = await giveTerm(ws, owner, seat.id, { userId: dana.id, startsOn: '2027-01-15' });
    expect(given.json().term).toMatchObject({ startsOn: '2027-01-15', endsOn: '2027-07-14' });
    const termId = given.json().term.id as string;

    const end = (endsOn: string) =>
      request(`${ws}/seats/${seat.id}/terms/${termId}/end`, {
        method: 'POST',
        actor: owner,
        payload: { endsOn },
      });
    expect((await end('2027-01-14')).json().error).toBe('before_start');
    expect((await end('2027-08-01')).json().error).toBe('after_end');
    const ended = await end('2027-03-31');
    expect(ended.statusCode).toBe(200);
    expect(ended.json().term.endsOn).toBe('2027-03-31');
  });

  test('a term told to end before a start left to today is refused, not a server error', async () => {
    const { owner, dana, ws } = await group();
    const seat = await addSeat(ws, owner, { name: 'Secretary' });
    const given = await giveTerm(ws, owner, seat.id, {
      userId: dana.id,
      endsOn: daysFrom(seatToday(), -1),
    });
    expect(given.statusCode).toBe(400);
    expect(given.json().error).toBe('before_start');
    const page = await request(`${ws}/seats/${seat.id}`, { actor: owner });
    expect(page.json().terms).toEqual([]);
  });

  test('a holder who leaves, or is made a guest, is a former holder and the seat is vacant', async () => {
    const { owner, dana, eli, workspace, ws } = await group();
    const today = seatToday();
    const board = await createProject(owner, workspace.id, 'Budget');
    const treasurer = await addSeat(ws, owner, { name: 'Treasurer' });
    const secretary = await addSeat(ws, owner, { name: 'Secretary' });
    await giveTerm(ws, owner, treasurer.id, { userId: dana.id, startsOn: today });
    await giveTerm(ws, owner, secretary.id, { userId: eli.id, startsOn: today });
    const filed = await request(`${ws}/projects/${board.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Close the books' },
    });
    const issueId = filed.json().issue.id as string;
    expect((await giveTo(ws, owner, 'issue', issueId, treasurer.id)).statusCode).toBe(200);

    const removed = await request(`${ws}/members/${dana.id}`, { method: 'DELETE', actor: owner });
    expect(removed.statusCode).toBe(204);
    const demoted = await request(`${ws}/members/${eli.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { role: 'GUEST' },
    });
    expect(demoted.statusCode).toBe(200);

    const list = await request(`${ws}/seats`, { actor: owner });
    const holders = Object.fromEntries(
      (list.json().seats as Seat[]).map((seat) => [seat.name, seat.holder]),
    );
    expect(holders).toEqual({ Secretary: null, Treasurer: null });
    const page = await request(`${ws}/seats/${treasurer.id}`, { actor: owner });
    expect(page.json().seat.holder).toBeNull();
    expect(
      page.json().terms.map((t: { userId: string; state: string }) => [t.userId, t.state]),
    ).toEqual([[dana.id, 'past']]);
    const issue = await request(`${ws}/issues/${issueId}`, { actor: owner });
    expect(issue.json().issue.ownerSeat).toMatchObject({ name: 'Treasurer', holderId: null });
    // Nobody holds either now: the Secretary can go to someone else from
    // tomorrow, Eli's term giving way, and the Treasurer can be archived.
    const next = await giveTerm(ws, owner, secretary.id, {
      userId: owner.id,
      startsOn: daysFrom(today, 1),
    });
    expect(next.statusCode).toBe(201);
    const archived = await request(`${ws}/seats/${treasurer.id}/archive`, {
      method: 'POST',
      actor: owner,
    });
    expect(archived.statusCode).toBe(200);
  });
});

describe('archiving', () => {
  test('a held seat is not archived; an archived one takes no holder and no new work', async () => {
    const { owner, dana, ws } = await group();
    const today = seatToday();
    const held = await addSeat(ws, owner, { name: 'Chair' });
    await giveTerm(ws, owner, held.id, { userId: dana.id, startsOn: today });
    const refused = await request(`${ws}/seats/${held.id}/archive`, {
      method: 'POST',
      actor: owner,
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('held');

    const empty = await addSeat(ws, owner, { name: 'Historian' });
    const archived = await request(`${ws}/seats/${empty.id}/archive`, {
      method: 'POST',
      actor: owner,
    });
    expect(archived.statusCode).toBe(200);
    expect(archived.json().seat.archivedAt).not.toBeNull();
    expect((await giveTerm(ws, owner, empty.id, { userId: dana.id })).statusCode).toBe(409);
    const started = await request(`${ws}/documents`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Old notes' },
    });
    const given = await giveTo(ws, owner, 'document', started.json().document.id, empty.id);
    expect(given.statusCode).toBe(409);
    // Its name is free again for a seat in use.
    await addSeat(ws, owner, { name: 'Historian' });
  });
});

describe('the order of seats', () => {
  const names = async (ws: string, actor: Actor) =>
    ((await request(`${ws}/seats`, { actor })).json().seats as Seat[]).map((seat) => seat.name);
  const move = (ws: string, actor: Actor, seatId: string, direction: string) =>
    request(`${ws}/seats/${seatId}/move`, { method: 'POST', actor, payload: { direction } });

  test('a new seat goes last; an admin moves one up or down, with one event each', async () => {
    const { owner, ws } = await group();
    await addSeat(ws, owner, { name: 'Treasurer' });
    const president = await addSeat(ws, owner, { name: 'President' });
    await addSeat(ws, owner, { name: 'Archivist' });
    expect(await names(ws, owner)).toEqual(['Treasurer', 'President', 'Archivist']);

    const up = await move(ws, owner, president.id, 'up');
    expect(up.statusCode).toBe(200);
    expect((up.json().seats as Seat[]).map((seat) => seat.name)).toEqual([
      'President',
      'Treasurer',
      'Archivist',
    ]);
    const down = await move(ws, owner, president.id, 'down');
    expect(down.statusCode).toBe(200);
    expect(await names(ws, owner)).toEqual(['Treasurer', 'President', 'Archivist']);

    const events = (await eventsAbout([president.id])).filter((e) => e.eventType === 'seat.moved');
    expect(events.map((e) => JSON.parse(String(e.payload)) as unknown)).toEqual([
      { name: 'President', direction: 'up' },
      { name: 'President', direction: 'down' },
    ]);
  });

  test('a seat at an end goes no further, and the list is left as it was', async () => {
    const { owner, ws } = await group();
    const first = await addSeat(ws, owner, { name: 'President' });
    const last = await addSeat(ws, owner, { name: 'Secretary' });
    const top = await move(ws, owner, first.id, 'up');
    expect(top.statusCode).toBe(409);
    expect(top.json().error).toBe('at_end');
    const bottom = await move(ws, owner, last.id, 'down');
    expect(bottom.statusCode).toBe(409);
    expect(await names(ws, owner)).toEqual(['President', 'Secretary']);
    expect(
      await eventsAbout([first.id, last.id]).then((all) => all.map((e) => e.eventType)),
    ).not.toContain('seat.moved');
  });

  test('archived seats are passed over, and an archived one is not moved', async () => {
    const { owner, ws } = await group();
    await addSeat(ws, owner, { name: 'President' });
    const historian = await addSeat(ws, owner, { name: 'Historian' });
    const treasurer = await addSeat(ws, owner, { name: 'Treasurer' });
    await request(`${ws}/seats/${historian.id}/archive`, { method: 'POST', actor: owner });

    const up = await move(ws, owner, treasurer.id, 'up');
    expect(up.statusCode).toBe(200);
    expect(await names(ws, owner)).toEqual(['Treasurer', 'President', 'Historian']);
    const archived = await move(ws, owner, historian.id, 'up');
    expect(archived.statusCode).toBe(409);
    expect(archived.json().error).toBe('archived');
    // A seat added after a move still goes last.
    await addSeat(ws, owner, { name: 'Events lead' });
    expect((await names(ws, owner)).slice(0, 3)).toEqual(['Treasurer', 'President', 'Events lead']);
  });

  test('only admins and owners move seats; a stranger and another workspace find nothing', async () => {
    const { owner, dana, guest, stranger, ws } = await group();
    await addSeat(ws, owner, { name: 'President' });
    const second = await addSeat(ws, owner, { name: 'Secretary' });
    expect((await move(ws, dana, second.id, 'up')).statusCode).toBe(403);
    expect((await move(ws, guest, second.id, 'up')).statusCode).toBe(403);
    expect((await move(ws, stranger, second.id, 'up')).statusCode).toBe(404);
    expect((await move(ws, owner, second.id, 'sideways')).statusCode).toBe(400);

    const other = await createWorkspace(owner, 'Another group');
    await turnOnOrganizationMode(owner, other.id);
    const elsewhere = `/workspaces/${other.id}`;
    await addSeat(elsewhere, owner, { name: 'Chair' });
    expect((await move(elsewhere, owner, second.id, 'up')).statusCode).toBe(404);
    expect(await names(ws, owner)).toEqual(['President', 'Secretary']);
  });
});

describe('giving work to a seat', () => {
  test('whoever may change the item may; a guest may not, and a decision is its keeper’s', async () => {
    const { owner, dana, guest, stranger, workspace, ws } = await group();
    const board = await createProject(owner, workspace.id, 'Events');
    const seat = await addSeat(ws, owner, { name: 'Events lead' });
    const filed = await request(`${ws}/projects/${board.id}/issues`, {
      method: 'POST',
      actor: dana,
      payload: { title: 'Book the hall' },
    });
    const issueId = filed.json().issue.id as string;

    expect((await giveTo(ws, guest, 'issue', issueId, seat.id)).statusCode).toBe(403);
    expect((await giveTo(ws, stranger, 'issue', issueId, seat.id)).statusCode).toBe(404);
    expect((await giveTo(ws, dana, 'issue', issueId, seat.id)).statusCode).toBe(200);
    const issue = await request(`${ws}/issues/${issueId}`, { actor: dana });
    expect(issue.json().issue.ownerSeatId).toBe(seat.id);
    expect((await giveTo(ws, dana, 'issue', issueId, null)).json().ownerSeat).toBeNull();

    const proposed = await request(`${ws}/decisions`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Hold it in May', statement: 'The fair is in May.', ownerId: owner.id },
    });
    const decisionId = proposed.json().decision.id as string;
    expect((await giveTo(ws, dana, 'decision', decisionId, seat.id)).statusCode).toBe(403);
    expect((await giveTo(ws, owner, 'decision', decisionId, seat.id)).statusCode).toBe(200);

    const trail = await eventsAbout([issueId, decisionId]);
    expect(trail.filter((e) => e.eventType === 'seat.owner_set').map((e) => e.entityType)).toEqual([
      'issue',
      'issue',
      'decision',
    ]);
  });

  test('an agent may edit an issue but never gives work to a seat', async () => {
    const { owner, workspace, ws } = await group();
    const board = await createProject(owner, workspace.id, 'Events');
    const seat = await addSeat(ws, owner, { name: 'Events lead' });
    const agent = await request(`/workspaces/${workspace.id}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Note taker', role: 'MEMBER' },
    });
    expect(agent.statusCode).toBe(201);
    const headers = { authorization: `Bearer ${agent.json().token.secret}` };
    const filed = await request(`${ws}/projects/${board.id}/issues`, {
      method: 'POST',
      headers,
      payload: { title: 'Book the hall' },
    });
    expect(filed.statusCode).toBe(201);
    const issueId = filed.json().issue.id as string;

    const refused = await request(`${ws}/seat-owner`, {
      method: 'PUT',
      headers,
      payload: { kind: 'issue', id: issueId, seatId: seat.id },
    });
    expect(refused.statusCode).toBe(403);
    const issue = await request(`${ws}/issues/${issueId}`, { actor: owner });
    expect(issue.json().issue.ownerSeatId).toBeNull();
    expect((await eventsAbout([issueId])).map((e) => e.eventType)).not.toContain('seat.owner_set');
  });

  test('a private board’s work stays its people’s on the seat’s page', async () => {
    const { owner, dana, ws } = await group();
    const seat = await addSeat(ws, owner, { name: 'Treasurer' });
    const made = await request(`${ws}/projects`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Payroll', private: true },
    });
    expect(made.statusCode).toBe(201);
    const filed = await request(`${ws}/projects/${made.json().project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Salaries for March' },
    });
    const issueId = filed.json().issue.id as string;
    expect((await giveTo(ws, owner, 'issue', issueId, seat.id)).statusCode).toBe(200);
    // Dana is not on the board: the issue is not hers to give, nor to see listed.
    expect((await giveTo(ws, dana, 'issue', issueId, null)).statusCode).toBe(404);

    const ownersPage = await request(`${ws}/seats/${seat.id}`, { actor: owner });
    expect(ownersPage.json().owns.issues.map((i: { id: string }) => i.id)).toEqual([issueId]);
    const danasPage = await request(`${ws}/seats/${seat.id}`, { actor: dana });
    expect(danasPage.json().owns.issues).toEqual([]);
    expect(JSON.stringify(danasPage.json())).not.toContain('Salaries for March');
  });

  test('an issue waiting in triage is accepted before a seat takes it', async () => {
    const { owner, ws, workspace } = await group();
    const { ownerDb } = await getHarness();
    const board = await createProject(owner, workspace.id, 'Requests');
    const seat = await addSeat(ws, owner, { name: 'Outreach' });
    const filed = await request(`${ws}/projects/${board.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'A request' },
    });
    const issueId = filed.json().issue.id as string;
    await ownerDb
      .update(issues)
      .set({ triageEnteredAt: new Date() })
      .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspace.id)));
    const refused = await giveTo(ws, owner, 'issue', issueId, seat.id);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('in_triage');
  });
});
