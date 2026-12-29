import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runSeatHandovers } from '@robis/api/seat-handovers';
import {
  auditEvents,
  documents,
  handovers,
  orgDates,
  quorumRules,
  seats,
  users,
  workspaces,
} from '@robis/database';
import { seatToday, shiftDay } from '@robis/shared';
import { and, asc, eq, isNull } from 'drizzle-orm';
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
 * Organization mode (O8): an admin's switch turns on seats, handovers,
 * motions, minutes and the organization calendar together; it is never on
 * beside course mode; a template adds seats with binders, yearly dates and
 * a quorum, once, in one go, with one event in the trail. A workspace that
 * has not turned it on is as it was: none of them are there.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function group() {
  const owner = await createActor('Owner');
  const admin = await createActor('Admin');
  const member = await createActor('Member');
  const workspace = await createWorkspace(owner, 'Chess Club');
  await addMember(owner, workspace.id, admin, 'ADMIN');
  await addMember(owner, workspace.id, member, 'MEMBER');
  return { owner, admin, member, workspace, ws: `/workspaces/${workspace.id}` };
}

const setMode = (ws: string, actor: Actor, payload: Record<string, unknown>) =>
  request(`${ws}/organization`, { method: 'PUT', actor, payload });

async function eventsOf(workspaceId: string, eventType: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ payload: auditEvents.payload })
    .from(auditEvents)
    .where(and(eq(auditEvents.workspaceId, workspaceId), eq(auditEvents.eventType, eventType)))
    .orderBy(asc(auditEvents.seq));
  return rows.map((row) => ({ payload: JSON.parse(row.payload) as Record<string, unknown> }));
}

async function seatsOf(workspaceId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({
      id: seats.id,
      name: seats.name,
      voting: seats.voting,
      binderDocumentId: seats.binderDocumentId,
    })
    .from(seats)
    .where(and(eq(seats.workspaceId, workspaceId), isNull(seats.archivedAt)))
    .orderBy(asc(seats.name));
}

async function datesOf(workspaceId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({ name: orgDates.name, seatId: orgDates.seatId })
    .from(orgDates)
    .where(eq(orgDates.workspaceId, workspaceId))
    .orderBy(asc(orgDates.name));
}

describe('the switch', () => {
  test('a new workspace is not an organization: no seats, dates, motions or minutes', async () => {
    const { owner, workspace, ws } = await group();
    const got = await request(ws, { actor: owner });
    expect(got.json().workspace.organizationMode).toBe(false);
    for (const path of ['seats', 'org-dates', 'minutes']) {
      expect((await request(`${ws}/${path}`, { actor: owner })).statusCode).toBe(404);
    }
    const made = await request(`${ws}/seats`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'President' },
    });
    expect(made.statusCode).toBe(404);
    expect(await seatsOf(workspace.id)).toEqual([]);
  });

  test('an admin turns it on, and seats, dates and minutes are there together', async () => {
    const { owner, admin, workspace, ws } = await group();
    const on = await setMode(ws, admin, { on: true });
    expect(on.statusCode).toBe(200);
    expect(on.json() as unknown).toEqual({ organizationMode: true, applied: null });
    expect((await request(ws, { actor: owner })).json().workspace.organizationMode).toBe(true);
    for (const path of ['seats', 'org-dates', 'minutes']) {
      expect((await request(`${ws}/${path}`, { actor: owner })).statusCode).toBe(200);
    }
    const events = await eventsOf(workspace.id, 'workspace.organization_mode');
    expect(events.map((event) => event.payload)).toEqual([
      { enabled: true, socialExtrasTurnedOff: false },
    ]);
    // On again changes nothing and says nothing.
    expect((await setMode(ws, admin, { on: true })).statusCode).toBe(200);
    expect(await eventsOf(workspace.id, 'workspace.organization_mode')).toHaveLength(1);
  });

  test('a member and an agent may not change it', async () => {
    const { owner, member, workspace, ws } = await group();
    expect((await setMode(ws, member, { on: true })).statusCode).toBe(403);
    const agent = await request(`${ws}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Helper', role: 'MEMBER' },
    });
    expect(agent.statusCode).toBe(201);
    const refused = await request(`${ws}/organization`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${agent.json().token.secret}` },
      payload: { on: true, template: 'club' },
    });
    // An agent is a member at most, and never changes it whatever its role.
    expect(refused.statusCode).toBe(403);
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ on: workspaces.organizationMode })
      .from(workspaces)
      .where(eq(workspaces.id, workspace.id));
    expect(row?.on).toBe(false);
  });

  test('a stranger finds no workspace', async () => {
    const { ws } = await group();
    const stranger = await createActor('Stranger');
    expect((await setMode(ws, stranger, { on: true })).statusCode).toBe(404);
  });

  test('it turns the Social extras pack off where nobody chose, as course mode does', async () => {
    const { owner, workspace, ws } = await group();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(workspaces)
      .set({ socialExtras: null })
      .where(eq(workspaces.id, workspace.id));
    await setMode(ws, owner, { on: true });
    const [row] = await ownerDb
      .select({ socialExtras: workspaces.socialExtras })
      .from(workspaces)
      .where(eq(workspaces.id, workspace.id));
    expect(row?.socialExtras).toBe(false);
    const [event] = await eventsOf(workspace.id, 'workspace.organization_mode');
    expect(event?.payload).toEqual({ enabled: true, socialExtrasTurnedOff: true });
  });

  test('off hides them and deletes nothing; on again brings them back as they were', async () => {
    const { owner, workspace, ws } = await group();
    await setMode(ws, owner, { on: true, template: 'club' });
    const before = await seatsOf(workspace.id);
    expect(before).toHaveLength(4);

    const off = await setMode(ws, owner, { on: false });
    expect(off.json() as unknown).toEqual({ organizationMode: false, applied: null });
    expect((await request(`${ws}/seats`, { actor: owner })).statusCode).toBe(404);
    expect((await request(`${ws}/org-dates`, { actor: owner })).statusCode).toBe(404);
    expect(await seatsOf(workspace.id)).toEqual(before);
    expect(await datesOf(workspace.id)).toHaveLength(5);

    await setMode(ws, owner, { on: true });
    const listed = await request(`${ws}/seats`, { actor: owner });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().seats).toHaveLength(4);
    const events = await eventsOf(workspace.id, 'workspace.organization_mode');
    expect(events.map((event) => (event.payload as { enabled: boolean }).enabled)).toEqual([
      true,
      false,
      true,
    ]);
  });

  test('while off, no new handover opens; on again, the next look opens it', async () => {
    const { owner, member, workspace, ws } = await group();
    await setMode(ws, owner, { on: true });
    const today = seatToday();
    const made = await request(`${ws}/seats`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Treasurer' },
    });
    const seatId = made.json().seat.id as string;
    const lastDay = shiftDay(today, 10);
    for (const term of [
      { userId: owner.id, startsOn: shiftDay(today, -300), endsOn: lastDay },
      { userId: member.id, startsOn: shiftDay(lastDay, 1) },
    ]) {
      const given = await request(`${ws}/seats/${seatId}/terms`, {
        method: 'POST',
        actor: owner,
        payload: term,
      });
      expect(given.statusCode).toBe(201);
    }
    await setMode(ws, owner, { on: false });
    const { db, ownerDb } = await getHarness();
    const now = new Date(`${today}T09:00:00Z`);
    expect((await runSeatHandovers(db, now)).opened).toBe(0);
    const none = await ownerDb
      .select({ id: handovers.id })
      .from(handovers)
      .where(eq(handovers.workspaceId, workspace.id));
    expect(none).toEqual([]);

    await setMode(ws, owner, { on: true });
    expect((await runSeatHandovers(db, now)).opened).toBe(1);
  });

  test('a template is only for turning it on', async () => {
    const { owner, workspace, ws } = await group();
    const refused = await setMode(ws, owner, { on: false, template: 'club' });
    expect(refused.statusCode).toBe(400);
    expect(await seatsOf(workspace.id)).toEqual([]);
  });
});

describe('beside course mode', () => {
  test('a course team cannot also be an organization', async () => {
    const { owner, workspace, ws } = await group();
    expect(
      (await request(`${ws}/course`, { method: 'PUT', actor: owner, payload: { on: true } }))
        .statusCode,
    ).toBe(200);
    const refused = await setMode(ws, owner, { on: true, template: 'club' });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('course_on');
    expect(await seatsOf(workspace.id)).toEqual([]);
    expect(await eventsOf(workspace.id, 'workspace.organization_mode')).toEqual([]);
  });

  test('an organization cannot also be a course team', async () => {
    const { owner, workspace, ws } = await group();
    await setMode(ws, owner, { on: true });
    const refused = await request(`${ws}/course`, {
      method: 'PUT',
      actor: owner,
      payload: { on: true },
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('organization_on');
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ course: workspaces.courseMode })
      .from(workspaces)
      .where(eq(workspaces.id, workspace.id));
    expect(row?.course).toBe(false);
  });
});

describe('templates', () => {
  test('a club gets its four seats, each with its binder, and its year of dates', async () => {
    const { owner, workspace, ws } = await group();
    const on = await setMode(ws, owner, { on: true, template: 'club' });
    expect(on.statusCode).toBe(200);
    expect(on.json() as unknown).toEqual({
      organizationMode: true,
      applied: { template: 'club', seatsAdded: 4, datesAdded: 5, quorumSet: false },
    });

    const made = await seatsOf(workspace.id);
    expect(made.map((seat) => seat.name).sort()).toEqual([
      'Events lead',
      'President',
      'Secretary',
      'Treasurer',
    ]);
    expect(made.every((seat) => seat.voting)).toBe(true);
    const { ownerDb } = await getHarness();
    for (const seat of made) {
      expect(seat.binderDocumentId).not.toBeNull();
      const [binder] = await ownerDb
        .select({ ownerSeatId: documents.ownerSeatId, workspaceId: documents.workspaceId })
        .from(documents)
        .where(eq(documents.id, seat.binderDocumentId!));
      expect(binder).toEqual({ ownerSeatId: seat.id, workspaceId: workspace.id });
    }

    const seatName = new Map(made.map((seat) => [seat.id, seat.name]));
    const dates = await datesOf(workspace.id);
    expect(
      dates
        .map((date) => [date.name, date.seatId ? seatName.get(date.seatId) : null])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    ).toEqual([
      ['Budget request deadline', 'Treasurer'],
      ['Elections', null],
      ['Involvement fair', 'Events lead'],
      ['Register the organization again', 'President'],
      ['Training for new officers', 'President'],
    ]);
    const [quorum] = await ownerDb
      .select()
      .from(quorumRules)
      .where(eq(quorumRules.workspaceId, workspace.id));
    expect(quorum).toBeUndefined();

    const events = await eventsOf(workspace.id, 'workspace.organization_template');
    expect(events.map((event) => event.payload)).toEqual([
      { template: 'club', seatsAdded: 4, datesAdded: 5, quorumSet: false },
    ]);
    expect(await eventsOf(workspace.id, 'seat.created')).toHaveLength(4);
    expect(await eventsOf(workspace.id, 'org_date.created')).toHaveLength(5);
  });

  test('applied again it adds only what is missing, matched by name', async () => {
    const { owner, workspace, ws } = await group();
    await setMode(ws, owner, { on: true, template: 'club' });
    const again = await setMode(ws, owner, { on: true, template: 'club' });
    expect(again.json().applied as unknown).toEqual({
      template: 'club',
      seatsAdded: 0,
      datesAdded: 0,
      quorumSet: false,
    });
    expect(await seatsOf(workspace.id)).toHaveLength(4);
    expect(await datesOf(workspace.id)).toHaveLength(5);
    expect(await eventsOf(workspace.id, 'workspace.organization_template')).toHaveLength(1);

    // A seat renamed in another case, and one archived, are matched the same way.
    const listed = (await request(`${ws}/seats`, { actor: owner })).json().seats as {
      id: string;
      name: string;
    }[];
    const president = listed.find((seat) => seat.name === 'President')!;
    await request(`${ws}/seats/${president.id}/archive`, { method: 'POST', actor: owner });
    const third = await setMode(ws, owner, { on: true, template: 'club' });
    expect(third.json().applied.seatsAdded).toBe(1);
    expect((await seatsOf(workspace.id)).map((seat) => seat.name)).toContain('President');
  });

  test('a student government gets its senators as voting seats and its quorum', async () => {
    const { owner, workspace, ws } = await group();
    const on = await setMode(ws, owner, { on: true, template: 'student_government' });
    expect(on.json().applied as unknown).toEqual({
      template: 'student_government',
      seatsAdded: 7,
      datesAdded: 5,
      quorumSet: true,
    });
    const made = await seatsOf(workspace.id);
    expect(
      made
        .filter((seat) => seat.voting)
        .map((seat) => seat.name)
        .sort(),
    ).toEqual(['Senator 1', 'Senator 2', 'Senator 3']);
    const { ownerDb } = await getHarness();
    const [quorum] = await ownerDb
      .select({ kind: quorumRules.kind, value: quorumRules.value })
      .from(quorumRules)
      .where(eq(quorumRules.workspaceId, workspace.id));
    expect(quorum).toEqual({ kind: 'majority', value: null });
    expect(await eventsOf(workspace.id, 'workspace.quorum_rule_set')).toHaveLength(1);
  });

  test('the Seats list keeps the template’s order, President first, and a seat added later comes last', async () => {
    const { owner, ws } = await group();
    await setMode(ws, owner, { on: true, template: 'student_government' });
    const added = await request(`${ws}/seats`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Archivist' },
    });
    expect(added.statusCode).toBe(201);

    const listed = (await request(`${ws}/seats`, { actor: owner })).json().seats as {
      name: string;
    }[];
    expect(listed.map((seat) => seat.name)).toEqual([
      'President',
      'Vice president',
      'Treasurer',
      'Secretary',
      'Senator 1',
      'Senator 2',
      'Senator 3',
      'Archivist',
    ]);
  });

  test('a quorum an admin already chose is kept', async () => {
    const { owner, workspace, ws } = await group();
    await setMode(ws, owner, { on: true });
    const { ownerDb } = await getHarness();
    await ownerDb
      .insert(quorumRules)
      .values({ workspaceId: workspace.id, kind: 'count', value: 3, updatedBy: owner.id });
    const on = await setMode(ws, owner, { on: true, template: 'student_government' });
    expect(on.json().applied.quorumSet).toBe(false);
    const [quorum] = await ownerDb
      .select({ kind: quorumRules.kind, value: quorumRules.value })
      .from(quorumRules)
      .where(eq(quorumRules.workspaceId, workspace.id));
    expect(quorum).toEqual({ kind: 'count', value: 3 });
  });

  test('the seats are named in the language of whoever applies it', async () => {
    const { owner, workspace, ws } = await group();
    const { ownerDb } = await getHarness();
    await ownerDb.update(users).set({ locale: 'es' }).where(eq(users.id, owner.id));
    await setMode(ws, owner, { on: true, template: 'club' });
    expect((await seatsOf(workspace.id)).map((seat) => seat.name).sort()).toEqual([
      'Presidencia',
      'Responsable de eventos',
      'Secretaría',
      'Tesorería',
    ]);
  });

  test('a template keeps to its own workspace', async () => {
    const { owner, workspace, ws } = await group();
    const other = await createWorkspace(owner, 'Debate Society');
    await setMode(ws, owner, { on: true, template: 'club' });
    expect(await seatsOf(other.id)).toEqual([]);
    expect(await datesOf(other.id)).toEqual([]);
    expect((await seatsOf(workspace.id)).length).toBe(4);
  });
});
