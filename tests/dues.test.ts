import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, duesMarks, duesPeriods } from '@robis/database';
import { DUES_PERIODS_MAX, seatToday } from '@robis/shared';
import { and, eq, like } from 'drizzle-orm';
import {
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
 * The dues record (organization mode): periods, and for each member a mark
 * of paid or waived, or none yet. The owners and admins and whoever holds
 * the paying seat today keep it; every other member reads only their own
 * line; guests, agents, strangers and other workspaces find nothing. The
 * roster is the workspace's people today: joiners appear unmarked, leavers
 * drop off and their marks are deleted. No money moves through Robis.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Line = {
  member: { id: string; name: string; username: string };
  mark: {
    status: string;
    note: string | null;
    markedBy: { id: string | null; name: string | null } | null;
  } | null;
};
type Period = {
  id: string;
  name: string;
  archivedAt: string | null;
  mine: { status: string; note: string | null } | null;
  counts: { paid: number; waived: number; unmarked: number } | null;
};

const TODAY = seatToday();
const LONG_AGO = '2026-01-01';
const LATER = '2099-12-31';
const PERIOD = { name: 'Dues 2026 to 2027', amountMinor: 1500, currency: 'GBP', dueOn: null };

async function giveTerm(ws: string, owner: Actor, seatId: string, userId: string, from: string) {
  const given = await request(`${ws}/seats/${seatId}/terms`, {
    method: 'POST',
    actor: owner,
    payload: { userId, startsOn: from, endsOn: LATER },
  });
  expect(given.statusCode).toBe(201);
}

/** A chess club: an owner, an admin, Dana as Treasurer, two members, a guest and a stranger. */
async function club() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Chess Club');
  await turnOnOrganizationMode(owner, workspace.id);
  const people: Actor[] = [];
  // One at a time: sign-ups at once would meet the sign-up rate limit.
  for (const name of ['Ada', 'Dana', 'Eli', 'Sam', 'Gus', 'Stranger']) {
    people.push(await createActor(name));
  }
  const [ada, dana, eli, sam, guest, stranger] = people;
  await addMember(owner, workspace.id, ada!, 'ADMIN');
  for (const member of [dana!, eli!, sam!]) await addMember(owner, workspace.id, member, 'MEMBER');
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
    ada: ada!,
    dana: dana!,
    eli: eli!,
    sam: sam!,
    guest: guest!,
    stranger: stranger!,
    workspace,
    ws,
    treasurer,
    president,
  };
}

async function newPeriod(ws: string, actor: Actor, payload: Record<string, unknown> = PERIOD) {
  const made = await request(`${ws}/dues`, { method: 'POST', actor, payload });
  expect(made.statusCode).toBe(201);
  return made.json().period as Period;
}

const mark = (ws: string, actor: Actor, periodId: string, memberId: string, payload: unknown) =>
  request(`${ws}/dues/${periodId}/marks/${memberId}`, { method: 'PUT', actor, payload });

const unmark = (ws: string, actor: Actor, periodId: string, memberId: string) =>
  request(`${ws}/dues/${periodId}/marks/${memberId}`, { method: 'DELETE', actor });

async function roster(ws: string, actor: Actor, periodId: string) {
  const read = await request(`${ws}/dues/${periodId}`, { actor });
  expect(read.statusCode).toBe(200);
  return read.json() as { period: Period; roster: Line[] };
}

async function list(ws: string, actor: Actor) {
  const read = await request(`${ws}/dues`, { actor });
  expect(read.statusCode).toBe(200);
  return read.json() as {
    periods: Period[];
    mayKeep: boolean;
    payingSeat: { name: string } | null;
  };
}

async function duesEvents(periodId: string) {
  const { db } = await getHarness();
  return db
    .select({
      eventType: auditEvents.eventType,
      payload: auditEvents.payload,
      subject: auditEvents.personalSubjectId,
    })
    .from(auditEvents)
    .where(and(eq(auditEvents.entityId, periodId), like(auditEvents.eventType, 'dues.%')))
    .orderBy(auditEvents.seq);
}

async function agentOf(ws: string, owner: Actor) {
  const made = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Bookkeeper', role: 'MEMBER' },
  });
  expect(made.statusCode).toBe(201);
  return {
    id: made.json().agent.id as string,
    headers: { authorization: `Bearer ${made.json().token.secret}` },
  };
}

describe('who keeps the record', () => {
  test('an owner, an admin and the Treasurer keep it; a member reads only their own line', async () => {
    const { ws, owner, ada, dana, sam } = await club();
    const first = await newPeriod(ws, owner);
    await newPeriod(ws, ada, { ...PERIOD, name: 'Spring top up' });
    await newPeriod(ws, dana, { ...PERIOD, name: 'Tournament fee', dueOn: '2027-03-01' });
    expect(
      (await request(`${ws}/dues`, { method: 'POST', actor: sam, payload: PERIOD })).statusCode,
    ).toBe(403);
    expect((await request(`${ws}/dues/${first.id}`, { actor: sam })).statusCode).toBe(403);
    expect((await mark(ws, sam, first.id, sam.id, { status: 'paid' })).statusCode).toBe(403);
    expect((await unmark(ws, sam, first.id, sam.id)).statusCode).toBe(403);
    expect(
      (await request(`${ws}/dues/${first.id}/archive`, { method: 'POST', actor: sam })).statusCode,
    ).toBe(403);

    expect((await mark(ws, dana, first.id, sam.id, { status: 'paid' })).statusCode).toBe(200);
    const seen = await list(ws, sam);
    expect(seen.mayKeep).toBe(false);
    expect(seen.payingSeat).toEqual({ name: 'Treasurer' });
    expect(seen.periods.map((period) => period.name)).toEqual([
      'Tournament fee',
      'Spring top up',
      'Dues 2026 to 2027',
    ]);
    expect(seen.periods.every((period) => period.counts === null)).toBe(true);
    expect(seen.periods[2]!.mine).toMatchObject({ status: 'paid', note: null });
    expect(seen.periods[0]!.mine).toBeNull();
    const kept = await list(ws, dana);
    expect(kept.mayKeep).toBe(true);
    expect(kept.periods[2]!.counts).toEqual({ paid: 1, waived: 0, unmarked: 4 });
  });

  test('the paying seat’s holder keeps it only while they hold it', async () => {
    const { ws, owner, dana, sam, treasurer } = await club();
    const period = await newPeriod(ws, owner);
    expect((await mark(ws, dana, period.id, sam.id, { status: 'paid' })).statusCode).toBe(200);
    // Sam takes the seat from today: Dana's term ended yesterday.
    await giveTerm(ws, owner, treasurer, sam.id, TODAY);
    expect((await list(ws, dana)).mayKeep).toBe(false);
    expect((await mark(ws, dana, period.id, sam.id, { status: 'waived' })).statusCode).toBe(403);
    expect((await request(`${ws}/dues/${period.id}`, { actor: dana })).statusCode).toBe(403);
    expect((await list(ws, sam)).mayKeep).toBe(true);
    expect((await mark(ws, sam, period.id, dana.id, { status: 'paid' })).statusCode).toBe(200);
  });

  test('a different paying seat brings its own holder in, and the Treasurer’s out', async () => {
    const { ws, owner, dana, eli, sam, president } = await club();
    const period = await newPeriod(ws, owner);
    const set = await request(`${ws}/reimbursement-settings`, {
      method: 'PUT',
      actor: owner,
      payload: { seatIds: [president], currency: 'GBP' },
    });
    expect(set.statusCode).toBe(200);
    expect((await list(ws, eli)).payingSeat).toEqual({ name: 'President' });
    expect((await mark(ws, eli, period.id, sam.id, { status: 'paid' })).statusCode).toBe(200);
    expect((await mark(ws, dana, period.id, sam.id, { status: 'paid' })).statusCode).toBe(403);
  });

  test('a guest and an agent are refused, a stranger finds nothing', async () => {
    const { ws, owner, guest, stranger, sam } = await club();
    const period = await newPeriod(ws, owner);
    expect((await request(`${ws}/dues`, { actor: guest })).statusCode).toBe(403);
    expect((await request(`${ws}/dues/${period.id}`, { actor: guest })).statusCode).toBe(403);
    expect((await mark(ws, guest, period.id, sam.id, { status: 'paid' })).statusCode).toBe(403);
    const agent = await agentOf(ws, owner);
    expect((await request(`${ws}/dues`, { headers: agent.headers })).statusCode).toBe(403);
    expect(
      (
        await request(`${ws}/dues/${period.id}/marks/${sam.id}`, {
          method: 'PUT',
          headers: agent.headers,
          payload: { status: 'paid' },
        })
      ).statusCode,
    ).toBe(403);
    expect((await request(`${ws}/dues`, { actor: stranger })).statusCode).toBe(404);
    expect((await request(`${ws}/dues/${period.id}`, { actor: stranger })).statusCode).toBe(404);
  });

  test('another workspace’s period is never found, nor marked', async () => {
    const { ws, owner, sam } = await club();
    const period = await newPeriod(ws, owner);
    const other = await createWorkspace(owner, 'Drama Society');
    await turnOnOrganizationMode(owner, other.id);
    const away = `/workspaces/${other.id}`;
    expect((await request(`${away}/dues/${period.id}`, { actor: owner })).statusCode).toBe(404);
    expect((await mark(away, owner, period.id, owner.id, { status: 'paid' })).statusCode).toBe(404);
    expect((await mark(away, owner, period.id, sam.id, { status: 'paid' })).statusCode).toBe(404);
    expect((await list(away, owner)).periods).toEqual([]);
    expect((await request(`${ws}/dues/not-an-id`, { actor: owner })).statusCode).toBe(404);
  });

  test('organization mode off answers 404, and nothing is lost', async () => {
    const { ws, owner, sam } = await club();
    const period = await newPeriod(ws, owner);
    expect((await mark(ws, owner, period.id, sam.id, { status: 'paid' })).statusCode).toBe(200);
    await request(`${ws}/organization`, { method: 'PUT', actor: owner, payload: { on: false } });
    expect((await request(`${ws}/dues`, { actor: sam })).statusCode).toBe(404);
    expect((await request(`${ws}/dues/${period.id}`, { actor: owner })).statusCode).toBe(404);
    expect((await mark(ws, owner, period.id, sam.id, { status: 'waived' })).statusCode).toBe(404);
    await request(`${ws}/organization`, { method: 'PUT', actor: owner, payload: { on: true } });
    expect((await list(ws, sam)).periods[0]!.mine).toMatchObject({ status: 'paid' });
  });
});

describe('marks', () => {
  test('mark paid, change to waived, undo: one audit event each, the member only in its personal fields', async () => {
    const { ws, owner, dana, sam } = await club();
    const period = await newPeriod(ws, owner);
    const paid = await mark(ws, dana, period.id, sam.id, {
      status: 'paid',
      note: '  cash at the stall ',
    });
    expect(paid.statusCode).toBe(200);
    expect(paid.json().line).toMatchObject({
      member: { id: sam.id, name: 'Sam' },
      mark: { status: 'paid', note: 'cash at the stall', markedBy: { id: dana.id, name: 'Dana' } },
    });
    // The same mark again changes nothing and records nothing.
    expect(
      (await mark(ws, dana, period.id, sam.id, { status: 'paid', note: 'cash at the stall' }))
        .statusCode,
    ).toBe(200);
    const waived = await mark(ws, owner, period.id, sam.id, { status: 'waived' });
    expect(waived.json().line.mark).toMatchObject({
      status: 'waived',
      note: null,
      markedBy: { id: owner.id },
    });
    expect((await list(ws, sam)).periods[0]!.mine).toMatchObject({ status: 'waived' });
    expect((await unmark(ws, dana, period.id, sam.id)).statusCode).toBe(204);
    // Undoing no mark records nothing.
    expect((await unmark(ws, dana, period.id, sam.id)).statusCode).toBe(204);
    expect((await list(ws, sam)).periods[0]!.mine).toBeNull();

    const events = await duesEvents(period.id);
    expect(events.map((event) => event.eventType)).toEqual([
      'dues.period_created',
      'dues.marked',
      'dues.marked',
      'dues.unmarked',
    ]);
    const [, first, second, third] = events.map((event) => JSON.parse(event.payload));
    expect(first).toEqual({ name: 'Dues 2026 to 2027', status: 'paid' });
    expect(second).toEqual({ name: 'Dues 2026 to 2027', status: 'waived', from: 'paid' });
    expect(third).toEqual({ name: 'Dues 2026 to 2027', from: 'waived' });
    expect(events.slice(1).every((event) => event.subject === sam.id)).toBe(true);
    expect(events.map((event) => event.payload).join()).not.toContain(sam.id);
    expect(events.map((event) => event.payload).join()).not.toContain('cash');
  });

  test('the roster is members and up, people only; joiners appear unmarked, someone removed drops off with their marks', async () => {
    const { ws, workspace, owner, ada, guest, sam } = await club();
    const agent = await agentOf(ws, owner);
    const period = await newPeriod(ws, owner);
    const names = async () => (await roster(ws, owner, period.id)).roster.map((l) => l.member.name);
    expect(await names()).toEqual(['Ada', 'Dana', 'Eli', 'Owner', 'Sam']);
    expect((await mark(ws, owner, period.id, guest.id, { status: 'paid' })).statusCode).toBe(404);
    expect((await mark(ws, owner, period.id, agent.id, { status: 'paid' })).statusCode).toBe(404);

    expect((await mark(ws, ada, period.id, sam.id, { status: 'paid' })).statusCode).toBe(200);
    const removed = await request(`${ws}/members/${sam.id}`, { method: 'DELETE', actor: owner });
    expect(removed.statusCode).toBe(204);
    expect(await names()).toEqual(['Ada', 'Dana', 'Eli', 'Owner']);
    expect((await roster(ws, owner, period.id)).period.counts).toEqual({
      paid: 0,
      waived: 0,
      unmarked: 4,
    });
    expect((await mark(ws, owner, period.id, sam.id, { status: 'waived' })).statusCode).toBe(404);
    const { db } = await getHarness();
    // Nobody keeps whether a former member paid.
    const kept = await db
      .select({ status: duesMarks.status })
      .from(duesMarks)
      .where(and(eq(duesMarks.workspaceId, workspace.id), eq(duesMarks.memberId, sam.id)));
    expect(kept).toEqual([]);

    const zoe = await createActor('Zoe');
    await addMember(owner, workspace.id, zoe, 'MEMBER');
    const lines = (await roster(ws, owner, period.id)).roster;
    expect(lines.find((line) => line.member.id === zoe.id)).toMatchObject({ mark: null });
  });

  test('someone who leaves takes their marks with them, here only', async () => {
    const { ws, owner, eli } = await club();
    const period = await newPeriod(ws, owner);
    expect(
      (await mark(ws, owner, period.id, eli.id, { status: 'paid', note: 'cash' })).statusCode,
    ).toBe(200);
    const other = await createWorkspace(owner, 'Debate Club');
    await turnOnOrganizationMode(owner, other.id);
    await addMember(owner, other.id, eli, 'MEMBER');
    const elsewhere = `/workspaces/${other.id}`;
    const otherPeriod = await newPeriod(elsewhere, owner);
    expect(
      (await mark(elsewhere, owner, otherPeriod.id, eli.id, { status: 'waived' })).statusCode,
    ).toBe(200);

    const left = await request(`${ws}/members/me`, { method: 'DELETE', actor: eli });
    expect(left.statusCode).toBe(204);
    const { db } = await getHarness();
    const marks = await db
      .select({ workspaceId: duesMarks.workspaceId })
      .from(duesMarks)
      .where(eq(duesMarks.memberId, eli.id));
    expect(marks).toEqual([{ workspaceId: other.id }]);
  });

  test('a mark on someone made a guest since can still be taken away', async () => {
    const { ws, owner, sam } = await club();
    const period = await newPeriod(ws, owner);
    expect(
      (await mark(ws, owner, period.id, sam.id, { status: 'paid', note: 'late' })).statusCode,
    ).toBe(200);
    const demoted = await request(`${ws}/members/${sam.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { role: 'GUEST' },
    });
    expect(demoted.statusCode).toBe(200);
    expect((await mark(ws, owner, period.id, sam.id, { status: 'waived' })).statusCode).toBe(404);
    expect((await unmark(ws, owner, period.id, sam.id)).statusCode).toBe(204);
    const { db } = await getHarness();
    expect(await db.select().from(duesMarks).where(eq(duesMarks.memberId, sam.id))).toEqual([]);
  });

  test('an archived period is read only, and keeps its marks', async () => {
    const { ws, owner, sam } = await club();
    const period = await newPeriod(ws, owner);
    expect((await mark(ws, owner, period.id, sam.id, { status: 'paid' })).statusCode).toBe(200);
    const archived = await request(`${ws}/dues/${period.id}/archive`, {
      method: 'POST',
      actor: owner,
    });
    expect(archived.statusCode).toBe(200);
    expect(archived.json().period.archivedAt).not.toBeNull();
    expect((await mark(ws, owner, period.id, sam.id, { status: 'waived' })).statusCode).toBe(409);
    expect((await unmark(ws, owner, period.id, sam.id)).statusCode).toBe(409);
    const edited = await request(`${ws}/dues/${period.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { name: 'Renamed' },
    });
    expect(edited.statusCode).toBe(409);
    expect(
      (await request(`${ws}/dues/${period.id}/archive`, { method: 'POST', actor: owner }))
        .statusCode,
    ).toBe(200);
    const read = await roster(ws, owner, period.id);
    expect(read.roster.find((line) => line.member.id === sam.id)?.mark?.status).toBe('paid');
    expect((await duesEvents(period.id)).map((event) => event.eventType)).toEqual([
      'dues.period_created',
      'dues.marked',
      'dues.period_archived',
    ]);
  });

  test('a period changes its name, amount and due day while in use, recorded once', async () => {
    const { ws, owner } = await club();
    const period = await newPeriod(ws, owner);
    const edited = await request(`${ws}/dues/${period.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { name: 'Autumn dues', amountMinor: 2000, dueOn: '2026-10-31' },
    });
    expect(edited.statusCode).toBe(200);
    expect(edited.json().period).toMatchObject({
      name: 'Autumn dues',
      amountMinor: 2000,
      dueOn: '2026-10-31',
    });
    const [, updated] = await duesEvents(period.id);
    expect(JSON.parse(updated!.payload)).toEqual({
      name: 'Autumn dues',
      from: 'Dues 2026 to 2027',
      fields: ['amountMinor', 'dueOn', 'name'],
    });
  });

  test('a period and a mark are checked: a name, an amount above nothing, a known currency, a short note', async () => {
    const { ws, owner, sam } = await club();
    const refused = async (payload: Record<string, unknown>) =>
      (await request(`${ws}/dues`, { method: 'POST', actor: owner, payload })).statusCode;
    expect(await refused({ ...PERIOD, name: '   ' })).toBe(400);
    expect(await refused({ ...PERIOD, amountMinor: 0 })).toBe(400);
    expect(await refused({ ...PERIOD, currency: 'BTC' })).toBe(400);
    expect(await refused({ ...PERIOD, name: 'x'.repeat(81) })).toBe(400);
    const period = await newPeriod(ws, owner);
    expect((await mark(ws, owner, period.id, sam.id, { status: 'owed' })).statusCode).toBe(400);
    expect(
      (await mark(ws, owner, period.id, sam.id, { status: 'paid', note: 'x'.repeat(201) }))
        .statusCode,
    ).toBe(400);
  });

  test(`at most ${DUES_PERIODS_MAX} periods in use; archiving one makes room`, async () => {
    const { ws, owner, workspace } = await club();
    const { ownerDb } = await getHarness();
    const made = await ownerDb
      .insert(duesPeriods)
      .values(
        Array.from({ length: DUES_PERIODS_MAX }, (_, n) => ({
          workspaceId: workspace.id,
          name: `Period ${n + 1}`,
          amountMinor: 1000,
          currency: 'EUR' as const,
        })),
      )
      .returning({ id: duesPeriods.id });
    const full = await request(`${ws}/dues`, { method: 'POST', actor: owner, payload: PERIOD });
    expect(full.statusCode).toBe(409);
    expect(full.json().error).toBe('too_many');
    await request(`${ws}/dues/${made[0]!.id}/archive`, { method: 'POST', actor: owner });
    await newPeriod(ws, owner);
  });

  test('the activity feed never carries a dues event', async () => {
    const { ws, owner, sam } = await club();
    const period = await newPeriod(ws, owner);
    await mark(ws, owner, period.id, sam.id, { status: 'paid' });
    const feed = await request(`${ws}/activity`, { actor: sam });
    expect(feed.statusCode).toBe(200);
    const types = (feed.json().events as { eventType: string }[]).map((event) => event.eventType);
    expect(types.filter((type) => type.startsWith('dues.'))).toEqual([]);
  });
});
