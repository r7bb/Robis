import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, reimbursementRequests } from '@robis/database';
import { REALTIME_CHANNEL, type ServerEvent, seatToday } from '@robis/shared';
import { and, eq, like } from 'drizzle-orm';
import postgres from 'postgres';
import sharp from 'sharp';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  refusal,
  request,
  resetDatabase,
  TEST_URL,
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * Term budgets (organization mode): an owner or admin plans a term's
 * spending and income line by line; reimbursements approved and paid on a
 * spending line, and dues collected on an income line linked to a dues
 * period, are held against the plan. Every member reads the lines and the
 * totals; only the owners and admins see which requests count where, and
 * put the ones waiting for a line on one. Guests, agents, strangers and
 * other workspaces find nothing.
 */

let listener: postgres.Sql;
const heard: ServerEvent[] = [];

beforeAll(async () => {
  listener = postgres(TEST_URL, { max: 1, prepare: false, onnotice: () => {} });
  await listener.listen(REALTIME_CHANNEL, (payload) => {
    heard.push((JSON.parse(payload) as { event: ServerEvent }).event);
  });
});
beforeEach(async () => {
  await resetDatabase();
  heard.length = 0;
});
afterAll(async () => {
  await listener.end({ timeout: 5 });
  await closeHarness();
});

type Counted = {
  id: string;
  purpose: string;
  amountMinor: number;
  currency: string;
  state: string;
  spentOn: string;
};
type Line = {
  id: string;
  name: string;
  kind: 'spending' | 'income';
  plannedMinor: number;
  committedMinor: number;
  paidMinor: number;
  waitingMinor: number;
  otherCurrency: number;
  dues: {
    periodId: string;
    name: string;
    currency: string;
    paidCount: number;
    collectedMinor: number | null;
  } | null;
  requests: Counted[] | null;
};
type Budget = {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  currency: string;
  archivedAt: string | null;
  totals: {
    plannedSpendingMinor: number;
    committedMinor: number;
    paidMinor: number;
    waitingMinor: number;
    remainingMinor: number;
    plannedIncomeMinor: number;
    collectedMinor: number;
    otherCurrency: number;
  };
  lines: Line[];
  unassigned: { count: number; requests: Counted[] } | null;
};

const DAY_MS = 86_400_000;
const TODAY = seatToday();
const dayFromToday = (days: number) =>
  new Date(Date.parse(`${TODAY}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

const BUDGET = {
  name: 'Spring 2027',
  startsOn: dayFromToday(-60),
  endsOn: dayFromToday(120),
  lines: [
    { name: 'Room hire', kind: 'spending', plannedMinor: 50_000 },
    { name: 'Snacks', kind: 'spending', plannedMinor: 10_000 },
    { name: 'Membership dues', kind: 'income', plannedMinor: 80_000 },
  ],
};

/** A club: an owner, an admin, the Treasurer's holder, two members, a guest and a stranger. */
async function club() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Chess Club');
  await turnOnOrganizationMode(owner, workspace.id);
  const people: Actor[] = [];
  // One at a time: sign-ups at once would meet the account sign-up rate limit.
  for (const name of ['Ada', 'Dana', 'Sam', 'Mia', 'Gus', 'Stranger']) {
    people.push(await createActor(name));
  }
  const [ada, dana, sam, mia, guest, stranger] = people;
  await addMember(owner, workspace.id, ada!, 'ADMIN');
  for (const member of [dana!, sam!, mia!]) await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest!, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  const seat = await request(`${ws}/seats`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Treasurer' },
  });
  expect(seat.statusCode).toBe(201);
  const term = await request(`${ws}/seats/${seat.json().seat.id}/terms`, {
    method: 'POST',
    actor: owner,
    payload: { userId: dana!.id, startsOn: '2026-01-01', endsOn: '2099-12-31' },
  });
  expect(term.statusCode).toBe(201);
  return {
    owner,
    ada: ada!,
    dana: dana!,
    sam: sam!,
    mia: mia!,
    guest: guest!,
    stranger: stranger!,
    workspace,
    ws,
  };
}

const make = (ws: string, actor: Actor, payload: unknown = BUDGET) =>
  request(`${ws}/budgets`, { method: 'POST', actor, payload });

async function made(ws: string, actor: Actor, payload: unknown = BUDGET) {
  const response = await make(ws, actor, payload);
  expect(response.statusCode).toBe(201);
  return response.json().budget as Budget;
}

async function budgetOf(ws: string, actor: Actor, budgetId: string) {
  const read = await request(`${ws}/budgets/${budgetId}`, { actor });
  expect(read.statusCode).toBe(200);
  return read.json() as { budget: Budget; mayKeep: boolean };
}

const edit = (ws: string, actor: Actor, budget: Budget, payload: unknown) =>
  request(`${ws}/budgets/${budget.id}`, { method: 'PUT', actor, payload });

/** The budget as an edit sends it back: every line kept by its id. */
const asEdit = (budget: Budget) => ({
  name: budget.name,
  startsOn: budget.startsOn,
  endsOn: budget.endsOn,
  lines: budget.lines.map(({ id, name, kind, plannedMinor, dues }) => ({
    id,
    name,
    kind,
    plannedMinor,
    duesPeriodId: dues?.periodId ?? null,
  })),
});

const act = (ws: string, actor: Actor, budget: Budget, what: 'archive' | 'unarchive') =>
  request(`${ws}/budgets/${budget.id}/${what}`, { method: 'POST', actor });

const putOnLine = (ws: string, actor: Actor, requestId: string, budgetLineId: string | null) =>
  request(`${ws}/reimbursements/${requestId}/budget-line`, {
    method: 'PUT',
    actor,
    payload: { budgetLineId },
  });

type State = 'draft' | 'submitted' | 'sent_back' | 'approved' | 'paid' | 'withdrawn';

/**
 * A request in a state, written straight to the table: what a budget
 * counts is the state, the amount, the currency and the line, however the
 * request came to them.
 */
async function filedAs(
  workspaceId: string,
  requesterId: string,
  state: State,
  amountMinor: number,
  extra: { currency?: 'EUR' | 'GBP'; spentOn?: string; budgetLineId?: string | null } = {},
) {
  const { db } = await getHarness();
  const decided = state === 'approved' || state === 'paid';
  const spentOn = extra.spentOn ?? dayFromToday(-10);
  const [row] = await db
    .insert(reimbursementRequests)
    .values({
      workspaceId,
      requesterId,
      purpose: `Bought while ${state}`,
      amountMinor,
      currency: extra.currency ?? 'EUR',
      spentOn,
      state,
      round: state === 'draft' ? 0 : 1,
      step: state === 'submitted' ? 0 : null,
      approvedAt: decided ? new Date() : null,
      paidOn: state === 'paid' ? spentOn : null,
      budgetLineId: extra.budgetLineId ?? null,
    })
    .returning();
  return row!;
}

async function receiptImage() {
  return sharp({ create: { width: 60, height: 40, channels: 3, background: '#f5f5f4' } })
    .png()
    .toBuffer();
}

/** A request filed through the API with one receipt and submitted: with the Treasurer. */
async function submitted(ws: string, actor: Actor, budgetLineId?: string) {
  const draft = await request(`${ws}/reimbursements`, {
    method: 'POST',
    actor,
    payload: {
      purpose: 'Chess clocks',
      amountMinor: 4_500,
      currency: 'EUR',
      spentOn: TODAY,
      ...(budgetLineId ? { budgetLineId } : {}),
    },
  });
  expect(draft.statusCode).toBe(201);
  const id = draft.json().request.id as string;
  const { app } = await getHarness();
  const receipt = await app.inject({
    method: 'POST',
    url: `${ws}/reimbursements/${id}/receipts`,
    headers: { cookie: actor.cookie, 'content-type': 'image/png' },
    payload: await receiptImage(),
  });
  expect(receipt.statusCode).toBe(201);
  const sent = await request(`${ws}/reimbursements/${id}/submit`, { method: 'POST', actor });
  expect(sent.statusCode).toBe(200);
  return id;
}

async function agentOf(ws: string, owner: Actor) {
  const response = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Budget bot', role: 'MEMBER' },
  });
  expect(response.statusCode).toBe(201);
  return { authorization: `Bearer ${response.json().token.secret}` };
}

async function budgetEvents(workspaceId: string, count: number) {
  const deadline = Date.now() + 2000;
  const mine = () =>
    heard.filter((event) => event.type === 'budgets.changed' && event.workspaceId === workspaceId);
  while (mine().length < count && Date.now() < deadline) await Bun.sleep(10);
  return mine();
}

describe('making budgets', () => {
  test('an admin makes a budget with its lines in order, in the workspace’s currency, which every member reads', async () => {
    const { ws, ada, sam } = await club();
    const budget = await made(ws, ada, { ...BUDGET, name: '  Spring 2027 ' });
    expect(budget).toMatchObject({
      name: 'Spring 2027',
      startsOn: BUDGET.startsOn,
      endsOn: BUDGET.endsOn,
      currency: 'EUR',
      archivedAt: null,
    });
    expect(budget.lines.map((line) => [line.name, line.kind, line.plannedMinor])).toEqual([
      ['Room hire', 'spending', 50_000],
      ['Snacks', 'spending', 10_000],
      ['Membership dues', 'income', 80_000],
    ]);
    expect(budget.totals).toEqual({
      plannedSpendingMinor: 60_000,
      committedMinor: 0,
      paidMinor: 0,
      waitingMinor: 0,
      remainingMinor: 60_000,
      plannedIncomeMinor: 80_000,
      collectedMinor: 0,
      otherCurrency: 0,
    });
    const list = await request(`${ws}/budgets`, { actor: sam });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject({ mayKeep: false, currency: 'EUR' });
    expect(list.json().budgets.map((one: Budget) => one.id)).toEqual([budget.id]);
    const read = await budgetOf(ws, sam, budget.id);
    expect(read.mayKeep).toBe(false);
    expect(read.budget.lines.map((line) => line.requests)).toEqual([null, null, null]);
    expect(read.budget.unassigned).toBeNull();
    expect((await make(ws, sam)).statusCode).toBe(403);
    // The picker offers the spending lines of the budgets in use.
    const lines = await request(`${ws}/budget-lines`, { actor: sam });
    expect(lines.json().budgets[0].lines.map((line: { name: string }) => line.name)).toEqual([
      'Room hire',
      'Snacks',
    ]);
  });

  test('a blank name, dates out of order or past a year, no lines or too many, bad amounts and dues on spending are refused', async () => {
    const { ws, owner } = await club();
    const line = BUDGET.lines[0]!;
    const bad = [
      { ...BUDGET, name: '   ' },
      { ...BUDGET, name: 'x'.repeat(81) },
      { ...BUDGET, endsOn: dayFromToday(-61) },
      { ...BUDGET, startsOn: '2027-01-01', endsOn: '2028-01-01' },
      { ...BUDGET, startsOn: 'soon' },
      { ...BUDGET, lines: [] },
      { ...BUDGET, lines: Array.from({ length: 41 }, () => line) },
      { ...BUDGET, lines: [{ ...line, name: ' ' }] },
      { ...BUDGET, lines: [{ ...line, name: 'x'.repeat(81) }] },
      { ...BUDGET, lines: [{ ...line, plannedMinor: -1 }] },
      { ...BUDGET, lines: [{ ...line, plannedMinor: 12.5 }] },
      { ...BUDGET, lines: [{ ...line, plannedMinor: 100_000_001 }] },
      { ...BUDGET, lines: [{ ...line, kind: 'gift' }] },
      { ...BUDGET, lines: [{ ...line, duesPeriodId: crypto.randomUUID() }] },
      { ...BUDGET, lines: [{ ...line, kind: 'income', duesPeriodId: crypto.randomUUID() }] },
    ];
    for (const [index, payload] of bad.entries()) {
      expect({ index, status: (await make(ws, owner, payload)).statusCode }).toEqual({
        index,
        status: 400,
      });
    }
    expect((await request(`${ws}/budgets`, { actor: owner })).json().budgets).toEqual([]);
    // A whole school year fits, as do one day and a line planning nothing.
    const fits = { startsOn: '2026-09-01', endsOn: '2027-08-31' };
    expect((await make(ws, owner, { ...BUDGET, ...fits })).statusCode).toBe(201);
    const oneDay = { startsOn: TODAY, endsOn: TODAY, lines: [{ ...line, plannedMinor: 0 }] };
    expect((await make(ws, owner, { ...BUDGET, ...oneDay })).statusCode).toBe(201);
    expect((await make(ws, owner, { ...BUDGET, lines: Array(40).fill(line) })).statusCode).toBe(
      201,
    );
  });

  test('at most 20 budgets are in use; archiving one makes room, and bringing it back counts again', async () => {
    const { ws, owner } = await club();
    const first = await made(ws, owner);
    for (let n = 1; n < 20; n++) await made(ws, owner, { ...BUDGET, name: `Term ${n}` });
    const over = await make(ws, owner);
    expect(over.statusCode).toBe(409);
    expect(over.json().error).toBe('too_many');
    expect((await act(ws, owner, first, 'archive')).statusCode).toBe(200);
    await made(ws, owner, { ...BUDGET, name: 'One more' });
    const back = await act(ws, owner, first, 'unarchive');
    expect(back.statusCode).toBe(409);
    expect(back.json().error).toBe('too_many');
    // Archived last, in use first.
    const list = (await request(`${ws}/budgets`, { actor: owner })).json().budgets as Budget[];
    expect(list).toHaveLength(21);
    expect(list.at(-1)!.id).toBe(first.id);
  });

  test('an owner changes a budget and its lines; a dropped line’s requests count against no line', async () => {
    const { ws, owner, workspace, sam } = await club();
    const budget = await made(ws, owner);
    const [room, snacks] = budget.lines;
    const onSnacks = await filedAs(workspace.id, sam.id, 'approved', 1_000, {
      budgetLineId: snacks!.id,
    });
    const changed = await edit(ws, owner, budget, {
      ...asEdit(budget),
      name: 'Spring term',
      lines: [
        { ...asEdit(budget).lines[2]! },
        { ...asEdit(budget).lines[0]!, name: 'Hall hire', plannedMinor: 55_000 },
        { name: 'Prizes', kind: 'spending', plannedMinor: 7_500 },
      ],
    });
    expect(changed.statusCode).toBe(200);
    const after = changed.json().budget as Budget;
    expect(after.name).toBe('Spring term');
    expect(after.lines.map((line) => [line.name, line.plannedMinor])).toEqual([
      ['Membership dues', 80_000],
      ['Hall hire', 55_000],
      ['Prizes', 7_500],
    ]);
    expect(after.lines[1]!.id).toBe(room!.id);
    const { db } = await getHarness();
    const [row] = await db
      .select({ lineId: reimbursementRequests.budgetLineId })
      .from(reimbursementRequests)
      .where(eq(reimbursementRequests.id, onSnacks.id));
    expect(row!.lineId).toBeNull();

    const strange = { ...asEdit(after), lines: [{ ...asEdit(after).lines[0]!, id: snacks!.id }] };
    expect((await edit(ws, owner, after, strange)).statusCode).toBe(404);
    const twice = { ...asEdit(after), lines: [asEdit(after).lines[0]!, asEdit(after).lines[0]!] };
    expect((await edit(ws, owner, after, twice)).statusCode).toBe(400);
    // A spending line requests count against stays spending.
    await filedAs(workspace.id, sam.id, 'paid', 500, { budgetLineId: room!.id });
    const toIncome = asEdit(after);
    const income = { ...toIncome.lines[1]!, kind: 'income' };
    const turned = await edit(ws, owner, after, { ...toIncome, lines: [income] });
    expect(turned.statusCode).toBe(409);
    expect(turned.json().error).toBe('line_in_use');

    expect((await act(ws, owner, after, 'archive')).statusCode).toBe(200);
    const archived = await edit(ws, owner, after, asEdit(after));
    expect(archived.statusCode).toBe(409);
    expect(archived.json().error).toBe('archived');
    expect((await edit(ws, sam, after, asEdit(after))).statusCode).toBe(403);
  });

  test('a budget no request counts against is deleted; one with requests is kept, to archive', async () => {
    const { ws, owner, workspace, sam } = await club();
    const empty = await made(ws, owner);
    expect(
      (await request(`${ws}/budgets/${empty.id}`, { method: 'DELETE', actor: sam })).statusCode,
    ).toBe(403);
    const gone = await request(`${ws}/budgets/${empty.id}`, { method: 'DELETE', actor: owner });
    expect(gone.statusCode).toBe(204);
    expect((await request(`${ws}/budgets/${empty.id}`, { actor: owner })).statusCode).toBe(404);

    const used = await made(ws, owner);
    // Even a draft on a line keeps the budget.
    await filedAs(workspace.id, sam.id, 'draft', 300, { budgetLineId: used.lines[1]!.id });
    const kept = await request(`${ws}/budgets/${used.id}`, { method: 'DELETE', actor: owner });
    expect(kept.statusCode).toBe(409);
    expect(kept.json().error).toBe('in_use');
  });
});

describe('who may', () => {
  test('a guest and an agent are refused, a stranger and another workspace find nothing', async () => {
    const { ws, owner, guest, stranger, sam } = await club();
    const budget = await made(ws, owner);
    expect((await request(`${ws}/budgets`, { actor: guest })).statusCode).toBe(403);
    expect((await request(`${ws}/budgets/${budget.id}`, { actor: guest })).statusCode).toBe(403);
    const agent = await agentOf(ws, owner);
    expect((await request(`${ws}/budgets`, { headers: agent })).statusCode).toBe(403);
    const byAgent = await request(`${ws}/budgets`, {
      method: 'POST',
      headers: agent,
      payload: BUDGET,
    });
    expect(byAgent.statusCode).toBe(403);
    expect((await request(`${ws}/budgets`, { actor: stranger })).statusCode).toBe(404);
    expect((await request(`${ws}/budgets/${budget.id}`, { actor: stranger })).statusCode).toBe(404);

    const other = await createWorkspace(owner, 'Debate Club');
    await turnOnOrganizationMode(owner, other.id);
    await addMember(owner, other.id, sam, 'MEMBER');
    const away = `/workspaces/${other.id}`;
    expect((await request(`${away}/budgets/${budget.id}`, { actor: owner })).statusCode).toBe(404);
    expect((await edit(away, owner, budget, asEdit(budget))).statusCode).toBe(404);
    expect((await act(away, owner, budget, 'archive')).statusCode).toBe(404);
    expect(
      (await request(`${away}/budgets/${budget.id}`, { method: 'DELETE', actor: owner }))
        .statusCode,
    ).toBe(404);
    expect((await request(`${away}/budgets`, { actor: owner })).json().budgets).toEqual([]);
    expect((await request(`${ws}/budgets/not-an-id`, { actor: owner })).statusCode).toBe(404);
  });

  test('organization mode off answers 404, and nothing is lost', async () => {
    const { ws, owner, sam } = await club();
    const budget = await made(ws, owner);
    await request(`${ws}/organization`, { method: 'PUT', actor: owner, payload: { on: false } });
    expect((await request(`${ws}/budgets`, { actor: sam })).statusCode).toBe(404);
    expect((await request(`${ws}/budget-lines`, { actor: sam })).statusCode).toBe(404);
    expect((await make(ws, owner)).statusCode).toBe(404);
    await request(`${ws}/organization`, { method: 'PUT', actor: owner, payload: { on: true } });
    expect((await budgetOf(ws, sam, budget.id)).budget.name).toBe('Spring 2027');
  });

  test('every change is in the trail with the name and days only, never in the activity feed, and tells open pages', async () => {
    const { ws, owner, sam, workspace } = await club();
    const budget = await made(ws, owner);
    await edit(ws, owner, budget, { ...asEdit(budget), name: 'Spring term' });
    await act(ws, owner, budget, 'archive');
    await act(ws, owner, budget, 'unarchive');
    await request(`${ws}/budgets/${budget.id}`, { method: 'DELETE', actor: owner });
    const { db } = await getHarness();
    const trail = await db
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.workspaceId, workspace.id), like(auditEvents.eventType, 'budget.%')),
      )
      .orderBy(auditEvents.seq);
    expect(trail.map((event) => event.eventType)).toEqual([
      'budget.created',
      'budget.updated',
      'budget.archived',
      'budget.unarchived',
      'budget.deleted',
    ]);
    expect(JSON.parse(String(trail[1]!.payload))).toEqual({
      name: 'Spring term',
      startsOn: BUDGET.startsOn,
      endsOn: BUDGET.endsOn,
    });
    const feed = await request(`${ws}/activity`, { actor: sam });
    expect(feed.statusCode).toBe(200);
    const types = (feed.json().events as { eventType: string }[]).map((event) => event.eventType);
    expect(types.filter((type) => type.startsWith('budget.'))).toEqual([]);
    const events = await budgetEvents(workspace.id, 5);
    expect(events).toHaveLength(5);
    expect(events[0]).toEqual({
      type: 'budgets.changed',
      workspaceId: workspace.id,
      actorId: null,
    });
  });
});

describe('what counts', () => {
  test('approved is committed, paid is paid, submitted waits; drafts, sent back, withdrawn and other currencies do not count', async () => {
    const { ws, owner, sam, mia, workspace } = await club();
    const budget = await made(ws, owner);
    const room = budget.lines[0]!.id;
    const snacks = budget.lines[1]!.id;
    for (const [state, amount, line] of [
      ['approved', 20_000, room],
      ['approved', 5_000, room],
      ['paid', 30_000, room],
      ['submitted', 4_000, room],
      ['draft', 900, room],
      ['sent_back', 800, room],
      ['withdrawn', 700, room],
      ['paid', 11_000, snacks],
    ] as const) {
      await filedAs(workspace.id, sam.id, state, amount, { budgetLineId: line });
    }
    await filedAs(workspace.id, mia.id, 'approved', 6_000, { currency: 'GBP', budgetLineId: room });

    const { budget: read } = await budgetOf(ws, owner, budget.id);
    expect(read.lines[0]).toMatchObject({
      committedMinor: 25_000,
      paidMinor: 30_000,
      waitingMinor: 4_000,
      otherCurrency: 1,
    });
    expect(read.lines[1]).toMatchObject({ committedMinor: 0, paidMinor: 11_000, waitingMinor: 0 });
    expect(read.totals).toEqual({
      plannedSpendingMinor: 60_000,
      committedMinor: 25_000,
      paidMinor: 41_000,
      waitingMinor: 4_000,
      // Over by 6,000.
      remainingMinor: -6_000,
      plannedIncomeMinor: 80_000,
      collectedMinor: 0,
      otherCurrency: 1,
    });
    // A keeper sees which requests count on each line, the other currency included.
    expect(read.lines[0]!.requests!.map((one) => one.amountMinor).sort((a, b) => a - b)).toEqual([
      4_000, 5_000, 6_000, 20_000, 30_000,
    ]);
    expect(Object.keys(read.lines[0]!.requests![0]!).sort()).toEqual([
      'amountMinor',
      'currency',
      'id',
      'purpose',
      'spentOn',
      'state',
    ]);
    // A member sees the same totals and never who filed what.
    const { budget: seen } = await budgetOf(ws, mia, budget.id);
    expect(seen.totals).toEqual(read.totals);
    expect(seen.lines.map((line) => line.requests)).toEqual([null, null, null]);
    expect(seen.unassigned).toBeNull();
    const listed = (await request(`${ws}/budgets`, { actor: mia })).json().budgets as Budget[];
    expect(listed[0]!.totals).toEqual(read.totals);
    expect(JSON.stringify(seen)).not.toContain('Bought while');
  });

  test('an income line linked to a dues period counts its paid marks times the amount, in the same currency only', async () => {
    const { ws, owner, sam, mia, dana, workspace } = await club();
    const period = async (name: string, currency: string) => {
      const made = await request(`${ws}/dues`, {
        method: 'POST',
        actor: owner,
        payload: { name, amountMinor: 2_500, currency, dueOn: null },
      });
      expect(made.statusCode).toBe(201);
      return made.json().period.id as string;
    };
    const euros = await period('Dues 2027', 'EUR');
    const pounds = await period('Visiting dues', 'GBP');
    const mark = (periodId: string, memberId: string, status: 'paid' | 'waived') =>
      request(`${ws}/dues/${periodId}/marks/${memberId}`, {
        method: 'PUT',
        actor: owner,
        payload: { status },
      });
    expect((await mark(euros, sam.id, 'paid')).statusCode).toBe(200);
    expect((await mark(euros, mia.id, 'paid')).statusCode).toBe(200);
    expect((await mark(euros, dana.id, 'waived')).statusCode).toBe(200);
    expect((await mark(pounds, sam.id, 'paid')).statusCode).toBe(200);

    const budget = await made(ws, owner, {
      ...BUDGET,
      lines: [
        { name: 'Dues', kind: 'income', plannedMinor: 10_000, duesPeriodId: euros },
        { name: 'Visitors', kind: 'income', plannedMinor: 2_000, duesPeriodId: pounds },
        { name: 'Bake sale', kind: 'income', plannedMinor: 3_000 },
      ],
    });
    expect(budget.lines.map((line) => line.dues)).toEqual([
      { periodId: euros, name: 'Dues 2027', currency: 'EUR', paidCount: 2, collectedMinor: 5_000 },
      {
        periodId: pounds,
        name: 'Visiting dues',
        currency: 'GBP',
        paidCount: 1,
        collectedMinor: null,
      },
      null,
    ]);
    expect(budget.totals).toMatchObject({ plannedIncomeMinor: 15_000, collectedMinor: 5_000 });
    // A mark made later counts at once, and tells open budget pages.
    heard.length = 0;
    expect((await mark(euros, dana.id, 'paid')).statusCode).toBe(200);
    expect((await budgetOf(ws, sam, budget.id)).budget.totals.collectedMinor).toBe(7_500);
    expect(await budgetEvents(workspace.id, 1)).toHaveLength(1);

    // Another workspace's dues period is refused.
    const other = await createWorkspace(owner, 'Debate Club');
    await turnOnOrganizationMode(owner, other.id);
    const away = await request(`/workspaces/${other.id}/dues`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Their dues', amountMinor: 1_000, currency: 'EUR', dueOn: null },
    });
    const theirs = away.json().period.id as string;
    const refused = await make(ws, owner, {
      ...BUDGET,
      lines: [{ name: 'Dues', kind: 'income', plannedMinor: 1, duesPeriodId: theirs }],
    });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('dues_period_unknown');
  });
});

describe('lines that name what they collect', () => {
  test('one dues period is linked to one line only, and a kept line is named by its id', async () => {
    const { ws, owner } = await club();
    const made = await request(`${ws}/dues`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Dues 2027', amountMinor: 2_500, currency: 'EUR', dueOn: null },
    });
    const periodId = made.json().period.id as string;
    const twice = await make(ws, owner, {
      ...BUDGET,
      lines: [
        { name: 'Dues', kind: 'income', plannedMinor: 1, duesPeriodId: periodId },
        { name: 'Dues again', kind: 'income', plannedMinor: 1, duesPeriodId: periodId },
      ],
    });
    expect(twice.statusCode).toBe(400);
    expect(twice.json().error).toBe('dues_period_twice');

    const notAnId = await make(ws, owner, {
      ...BUDGET,
      lines: [{ id: 'line-1', name: 'Room hire', kind: 'spending', plannedMinor: 1 }],
    });
    expect(notAnId.statusCode).toBe(400);
  });
});

describe('putting requests on lines', () => {
  test('a keeper sees approved and paid requests within the budget’s days on no line, and puts each on one', async () => {
    const { ws, owner, ada, sam, workspace } = await club();
    const budget = await made(ws, owner);
    const room = budget.lines[0]!;
    const approved = await filedAs(workspace.id, sam.id, 'approved', 2_000);
    const paid = await filedAs(workspace.id, sam.id, 'paid', 3_000, { spentOn: dayFromToday(-50) });
    await filedAs(workspace.id, sam.id, 'submitted', 400);
    await filedAs(workspace.id, sam.id, 'paid', 500, { spentOn: dayFromToday(-90) });
    await filedAs(workspace.id, sam.id, 'paid', 600, { budgetLineId: room.id });

    const before = (await budgetOf(ws, ada, budget.id)).budget;
    expect(before.unassigned!.count).toBe(2);
    expect(before.unassigned!.requests.map((one) => one.id)).toEqual([approved.id, paid.id]);

    const put = await putOnLine(ws, ada, approved.id, room.id);
    expect(put.statusCode).toBe(200);
    expect(put.json().request.budgetLine).toEqual({
      id: room.id,
      name: 'Room hire',
      budgetId: budget.id,
      budgetName: 'Spring 2027',
      archived: false,
    });
    const after = (await budgetOf(ws, ada, budget.id)).budget;
    expect(after.unassigned!.requests.map((one) => one.id)).toEqual([paid.id]);
    expect(after.lines[0]!.committedMinor).toBe(2_000);
    expect(after.lines[0]!.paidMinor).toBe(600);
    // Taken off again, it waits for a line once more.
    expect((await putOnLine(ws, ada, approved.id, null)).statusCode).toBe(200);
    expect((await budgetOf(ws, ada, budget.id)).budget.unassigned!.count).toBe(2);

    const { db } = await getHarness();
    const trail = await db
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'reimbursement.budget_line_set'),
        ),
      )
      .orderBy(auditEvents.seq);
    expect(trail.map((event) => JSON.parse(String(event.payload)))).toEqual([
      expect.objectContaining({ line: 'Room hire', budget: 'Spring 2027' }),
      expect.objectContaining({ line: null, budget: null }),
    ]);
  });

  test('a line must be a spending line of a budget in use here; a requester picks one while it is theirs to change, an approving seat any time', async () => {
    const { ws, owner, sam, mia, dana } = await club();
    const budget = await made(ws, owner);
    const [room, snacks, dues] = budget.lines;

    // The requester picks a line as they file it.
    const id = await submitted(ws, sam, room!.id);
    const read = await request(`${ws}/reimbursements/${id}`, { actor: sam });
    expect(read.json().request.budgetLine.name).toBe('Room hire');
    expect(read.json().request.may.setBudgetLine).toBe(false);
    // Once submitted, not the requester, nor a member outside its chain.
    expect((await putOnLine(ws, sam, id, snacks!.id)).statusCode).toBe(403);
    expect((await putOnLine(ws, mia, id, snacks!.id)).statusCode).toBe(404);
    // The Treasurer it waits on may.
    const byTreasurer = await putOnLine(ws, dana, id, snacks!.id);
    expect(byTreasurer.statusCode).toBe(200);
    expect(byTreasurer.json().request.may.setBudgetLine).toBe(true);

    // An income line, an archived budget's line, another workspace's line and nonsense are refused.
    expect((await putOnLine(ws, owner, id, dues!.id)).statusCode).toBe(400);
    const old = await made(ws, owner, { ...BUDGET, name: 'Autumn 2026' });
    await act(ws, owner, old, 'archive');
    expect((await putOnLine(ws, owner, id, old.lines[0]!.id)).statusCode).toBe(400);
    const other = await createWorkspace(owner, 'Debate Club');
    await turnOnOrganizationMode(owner, other.id);
    const theirs = await made(`/workspaces/${other.id}`, owner);
    const across = await putOnLine(ws, owner, id, theirs.lines[0]!.id);
    expect(across.statusCode).toBe(400);
    expect(across.json().error).toBe('line_unknown');
    expect((await putOnLine(ws, owner, id, 'not-a-line')).statusCode).toBe(400);
    const draft = await request(`${ws}/reimbursements`, {
      method: 'POST',
      actor: mia,
      payload: {
        purpose: 'Stamps',
        amountMinor: 300,
        currency: 'EUR',
        spentOn: TODAY,
        budgetLineId: theirs.lines[0]!.id,
      },
    });
    expect(draft.statusCode).toBe(400);
    // The database refuses it too, whatever the code above it does.
    const { db } = await getHarness();
    const crossing = db
      .update(reimbursementRequests)
      .set({ budgetLineId: theirs.lines[0]!.id })
      .where(eq(reimbursementRequests.id, id));
    expect(await refusal(Promise.resolve(crossing))).toContain(
      'reimbursement_requests_budget_line_id_ws_fk',
    );

    // A line put on a draft can be changed by its requester until it is submitted.
    const own = await request(`${ws}/reimbursements`, {
      method: 'POST',
      actor: mia,
      payload: { purpose: 'Stamps', amountMinor: 300, currency: 'EUR', spentOn: TODAY },
    });
    const ownId = own.json().request.id as string;
    expect(own.json().request.may.setBudgetLine).toBe(true);
    const changed = await request(`${ws}/reimbursements/${ownId}`, {
      method: 'PATCH',
      actor: mia,
      payload: { budgetLineId: snacks!.id },
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().request.budgetLine.name).toBe('Snacks');
    expect((await putOnLine(ws, mia, ownId, null)).statusCode).toBe(200);
  });
});
