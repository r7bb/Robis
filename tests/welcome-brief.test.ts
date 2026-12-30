import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { seatTerms, workspaceMembers } from '@robis/database';
import { seatToday, type WelcomeBrief } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  assistCalls,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
  runAssist,
  setAssist,
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * A welcome brief (X2): built from the record for someone new to a
 * workspace or a seat, each part read through the same checks as the rest
 * of Robis. The test that matters most: nothing from a private board ever
 * reaches someone who is not on it, whether they are a member, a guest or a
 * course's observer, and the optional summary is given nothing more than
 * the brief the asker may read.
 */

beforeEach(async () => {
  await resetDatabase();
  setAssist({});
});
afterAll(closeHarness);

const DAY_MS = 86_400_000;
const daysFrom = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** Words planted only on the private board, so a leak is found by looking for them. */
const SECRETS = [
  'Quokka ledger',
  'Hush',
  'Secret plan',
  'Secret seat work',
  'Secret seat ruling',
  'Elsewhere open',
];

async function made<T>(actor: Actor, url: string, payload: object, key: string): Promise<T> {
  const response = await request(url, { method: 'POST', actor, payload });
  expect(response.statusCode).toBe(201);
  return response.json()[key] as T;
}

async function decided(actor: Actor, base: string, title: string, projectId?: string) {
  const decision = await made<{ id: string }>(
    actor,
    `${base}/decisions`,
    { title, statement: `${title}, in full`, ...(projectId ? { projectId } : {}) },
    'decision',
  );
  const done = await request(`${base}/decisions/${decision.id}/decide`, { method: 'POST', actor });
  expect(done.statusCode).toBe(200);
  return decision;
}

async function favourite(actor: Actor, base: string, documentId: string) {
  const kept = await request(`${base}/favourites/document/${documentId}`, { method: 'PUT', actor });
  expect(kept.statusCode).toBe(204);
}

async function giveTo(base: string, actor: Actor, kind: string, id: string, seatId: string) {
  const given = await request(`${base}/seat-owner`, {
    method: 'PUT',
    actor,
    payload: { kind, id, seatId },
  });
  expect(given.statusCode).toBe(200);
}

/**
 * A student group: a public board with open work, a private board (Hush)
 * holding the newest of everything, decisions with dissent, documents kept
 * as favourites, a meeting, and two seats, one given to the newcomer today
 * and owning work on both boards.
 */
async function group() {
  const owner = await createActor('Owner');
  const insider = await createActor('Insider');
  const newcomer = await createActor('Newcomer');
  const guest = await createActor('Guest');
  const observer = await createActor('Observer');
  const workspace = await createWorkspace(owner, 'Student Union');
  await turnOnOrganizationMode(owner, workspace.id);
  const base = `/workspaces/${workspace.id}`;
  await addMember(owner, workspace.id, insider, 'MEMBER');
  await addMember(owner, workspace.id, newcomer, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  await addMember(owner, workspace.id, observer, 'GUEST');
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(workspaceMembers)
    .set({ observerSince: new Date() })
    .where(
      and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, observer.id)),
    );

  const board = await createProject(owner, workspace.id, 'Events');
  const issuesUrl = `${base}/projects/${board.id}/issues`;
  await made(owner, issuesUrl, { title: 'Book the hall' }, 'issue');
  await made(owner, issuesUrl, { title: 'Print posters', status: 'IN_PROGRESS' }, 'issue');
  await made(owner, issuesUrl, { title: 'Old raffle', status: 'DONE' }, 'issue');

  const hush = await made<{ id: string }>(
    owner,
    `${base}/projects`,
    { name: 'Hush', key: 'HUSH', private: true },
    'project',
  );
  const onBoard = await request(`${base}/projects/${hush.id}/people`, {
    method: 'POST',
    actor: owner,
    payload: { userId: insider.id },
  });
  expect(onBoard.statusCode).toBe(200);
  await made(owner, `${base}/projects/${hush.id}/issues`, { title: 'Quokka ledger' }, 'issue');

  const charter = await made<{ id: string }>(
    owner,
    `${base}/documents`,
    { title: 'How we work' },
    'document',
  );
  const chosen = await request(`${base}/documents/${charter.id}/charter`, {
    method: 'PUT',
    actor: owner,
  });
  expect(chosen.statusCode).toBe(200);

  const budget = await decided(owner, base, 'Budget for the spring ball', board.id);
  await decided(owner, base, 'Meet on Thursdays');
  await made(
    owner,
    `${base}/decisions`,
    { title: 'Still proposed', statement: 'Maybe' },
    'decision',
  );
  await decided(owner, base, 'Secret plan', hush.id);
  for (const [actor, kind] of [
    [insider, 'objection'],
    [owner, 'concern'],
  ] as const) {
    const dissent = await request(`${base}/decisions/${budget.id}/dissent`, {
      method: 'POST',
      actor,
      payload: { kind, body: `A ${kind} on the budget` },
    });
    expect(dissent.statusCode).toBe(201);
  }

  const handbook = await made<{ id: string }>(
    owner,
    `${base}/documents`,
    { title: 'Handbook' },
    'document',
  );
  await made(owner, `${base}/documents`, { title: 'Minutes' }, 'document');
  const hidden = await made<{ id: string }>(
    owner,
    `${base}/documents`,
    { title: 'Secret plan notes', projectId: hush.id },
    'document',
  );
  await made(owner, `${base}/documents`, { title: 'Owner’s draft', draft: true }, 'document');
  await favourite(owner, base, handbook.id);
  await favourite(insider, base, handbook.id);
  for (const actor of [owner, insider]) await favourite(actor, base, hidden.id);
  await favourite(owner, base, charter.id);

  await made(
    owner,
    `${base}/meetings`,
    { title: 'General meeting', startsAt: new Date(Date.now() + DAY_MS).toISOString() },
    'meeting',
  );

  const treasurer = await made<{ id: string; binderDocumentId: string }>(
    owner,
    `${base}/seats`,
    { name: 'Treasurer' },
    'seat',
  );
  const secretary = await made<{ id: string }>(
    owner,
    `${base}/seats`,
    { name: 'Secretary' },
    'seat',
  );
  const term = await request(`${base}/seats/${treasurer.id}/terms`, {
    method: 'POST',
    actor: owner,
    payload: { userId: newcomer.id },
  });
  expect(term.statusCode).toBe(201);
  const ownerTerm = await request(`${base}/seats/${secretary.id}/terms`, {
    method: 'POST',
    actor: owner,
    payload: { userId: owner.id },
  });
  expect(ownerTerm.statusCode).toBe(201);
  const seatWork = await made<{ id: string }>(owner, issuesUrl, { title: 'Pay the DJ' }, 'issue');
  const secretWork = await made<{ id: string }>(
    owner,
    `${base}/projects/${hush.id}/issues`,
    { title: 'Secret seat work' },
    'issue',
  );
  const secretRuling = await decided(owner, base, 'Secret seat ruling', hush.id);
  await giveTo(base, owner, 'issue', seatWork.id, treasurer.id);
  await giveTo(base, owner, 'issue', secretWork.id, treasurer.id);
  await giveTo(base, owner, 'decision', secretRuling.id, treasurer.id);

  // Another workspace's work, never shown here.
  const other = await createWorkspace(owner, 'Other');
  const otherBoard = await createProject(owner, other.id, 'Other Board');
  await made(
    owner,
    `/workspaces/${other.id}/projects/${otherBoard.id}/issues`,
    { title: 'Elsewhere open' },
    'issue',
  );

  return {
    owner,
    insider,
    newcomer,
    guest,
    observer,
    workspace,
    base,
    board,
    hush,
    charter,
    handbook,
    treasurer,
    secretary,
  };
}

async function briefOf(actor: Actor, base: string) {
  const response = await request(`${base}/welcome-brief`, { actor });
  return { status: response.statusCode, body: response.json() as WelcomeBrief };
}

function expectNoSecrets(brief: unknown) {
  const text = JSON.stringify(brief);
  for (const secret of SECRETS) expect(text).not.toContain(secret);
}

describe('what a newcomer reads', () => {
  test('decisions in force with their dissent, open work by board, meetings, documents and seats', async () => {
    const { newcomer, base, board, charter, handbook } = await group();
    const { status, body } = await briefOf(newcomer, base);
    expect(status).toBe(200);
    expect(body.charter).toEqual({ documentId: charter.id, title: 'How we work' });
    // In force only: the proposed one is not, and the newest is first.
    expect(body.decisions.map((d) => [d.title, d.dissent])).toEqual([
      ['Meet on Thursdays', 0],
      ['Budget for the spring ball', 2],
    ]);
    expect(body.boards).toEqual([
      expect.objectContaining({ id: board.id, name: 'Events', open: 3, inProgress: 1 }),
    ]);
    expect(body.meetings.map((m) => m.title)).toEqual(['General meeting']);
    // The most kept first; the charter and the newcomer's binder are named elsewhere.
    expect(body.documents[0]).toEqual({ id: handbook.id, title: 'Handbook', favourites: 2 });
    expect(body.documents.map((d) => d.id)).not.toContain(charter.id);
    expect(body.documents.map((d) => d.title)).not.toContain('Binder: Treasurer');
    expect(body.documents.map((d) => d.title)).not.toContain('Owner’s draft');
    // In the order they were added, as the Seats page lists them.
    expect(body.seats.map((s) => [s.name, s.holderName])).toEqual([
      ['Treasurer', 'Newcomer'],
      ['Secretary', 'Owner'],
    ]);
  });

  test('a new seat holder reads their seat’s binder and the work it owns that they may read', async () => {
    const { newcomer, base, treasurer } = await group();
    const { body } = await briefOf(newcomer, base);
    expect(body.mySeats).toHaveLength(1);
    const [seat] = body.mySeats;
    expect(seat).toMatchObject({
      id: treasurer.id,
      name: 'Treasurer',
      state: 'current',
      isNew: true,
      binder: { id: treasurer.binderDocumentId, title: 'Binder: Treasurer' },
    });
    expect(seat?.owns.issues.map((i) => i.title)).toEqual(['Pay the DJ']);
    expect(seat?.owns.decisions).toEqual([]);
    // The binder is named as the binder, not again as owned work.
    expect(seat?.owns.documents).toEqual([]);
  });

  test('a term started long ago is no longer new; one still to come is, and says so', async () => {
    const { newcomer, base, treasurer } = await group();
    const { ownerDb } = await getHarness();
    const today = seatToday();
    await ownerDb
      .update(seatTerms)
      .set({ startsOn: daysFrom(today, -40) })
      .where(eq(seatTerms.seatId, treasurer.id));
    expect((await briefOf(newcomer, base)).body.mySeats[0]?.isNew).toBe(false);
    await ownerDb
      .update(seatTerms)
      .set({ startsOn: daysFrom(today, 3) })
      .where(eq(seatTerms.seatId, treasurer.id));
    const ahead = (await briefOf(newcomer, base)).body.mySeats[0];
    expect(ahead).toMatchObject({ state: 'upcoming', isNew: true });
  });
});

describe('only what the reader may read', () => {
  test('a member off the private board sees nothing of it, and nothing of another workspace', async () => {
    const { newcomer, base } = await group();
    expectNoSecrets((await briefOf(newcomer, base)).body);
  });

  test('a guest reads as guests read the workspace: the public work, nothing private, no seat', async () => {
    const { guest, base, board } = await group();
    const { status, body } = await briefOf(guest, base);
    expect(status).toBe(200);
    expect(body.boards.map((b) => b.id)).toEqual([board.id]);
    expect(body.decisions.map((d) => d.title)).toContain('Budget for the spring ball');
    expect(body.mySeats).toEqual([]);
    expectNoSecrets(body);
  });

  test('a course’s observer reads no more than a guest', async () => {
    const { guest, observer, base } = await group();
    const watched = await briefOf(observer, base);
    expect(watched.status).toBe(200);
    expectNoSecrets(watched.body);
    const asGuest = await briefOf(guest, base);
    expect(watched.body.decisions).toEqual(asGuest.body.decisions);
    expect(watched.body.boards).toEqual(asGuest.body.boards);
    expect(watched.body.documents).toEqual(asGuest.body.documents);
  });

  test('someone on the private board reads it there', async () => {
    const { insider, base, hush } = await group();
    const { body } = await briefOf(insider, base);
    expect(body.decisions.map((d) => d.title)).toContain('Secret plan');
    expect(body.boards.map((b) => b.id)).toContain(hush.id);
    expect(body.documents[0]?.title).toBe('Secret plan notes');
  });

  test('a guest added to the private board reads it, as on the board itself', async () => {
    const { owner, guest, base, hush } = await group();
    const added = await request(`${base}/projects/${hush.id}/people`, {
      method: 'POST',
      actor: owner,
      payload: { userId: guest.id },
    });
    expect(added.statusCode).toBe(200);
    const { body } = await briefOf(guest, base);
    expect(body.boards.map((b) => b.id)).toContain(hush.id);
    expect(body.decisions.map((d) => d.title)).toContain('Secret plan');
  });

  test('a seat holder added to the private board then reads the seat’s work there', async () => {
    const { owner, newcomer, base, hush } = await group();
    await request(`${base}/projects/${hush.id}/people`, {
      method: 'POST',
      actor: owner,
      payload: { userId: newcomer.id },
    });
    const [seat] = (await briefOf(newcomer, base)).body.mySeats;
    expect(seat?.owns.issues.map((i) => i.title).sort()).toEqual([
      'Pay the DJ',
      'Secret seat work',
    ]);
    expect(seat?.owns.decisions.map((d) => d.title)).toEqual(['Secret seat ruling']);
  });

  test('someone outside the workspace finds nothing', async () => {
    const { base } = await group();
    const stranger = await createActor('Stranger');
    expect((await briefOf(stranger, base)).status).toBe(404);
  });
});

describe('the optional summary', () => {
  test('is not there until assistance is on, and then is given only the asker’s own brief', async () => {
    const { owner, newcomer, base } = await group();
    const off = await request(`${base}/assist/brief`, { method: 'POST', actor: newcomer });
    expect(off.statusCode).toBe(404);
    expect(assistCalls).toHaveLength(0);

    const on = await request(`${base}/assist`, {
      method: 'PUT',
      actor: owner,
      payload: { enabled: true },
    });
    expect(on.statusCode).toBe(200);
    const brief = (await briefOf(newcomer, base)).body;
    const first = brief.decisions[0]!;
    setAssist({ summarise: [{ text: 'They meet on Thursdays.', sources: [first.id] }] });
    const asked = await request(`${base}/assist/brief`, { method: 'POST', actor: newcomer });
    expect(asked.statusCode).toBe(201);
    await runAssist();
    const { request: ask } = asked.json<{ request: { id: string } }>();
    const answer = await request(`${base}/assist/requests/${ask.id}`, { actor: newcomer });
    expect(answer.json<unknown>()).toEqual({
      status: 'done',
      result: {
        kind: 'summary',
        points: [{ text: 'They meet on Thursdays.', sources: [first.id] }],
      },
    });

    const given = assistCalls[0]?.input as { snippets: { id: string; text: string }[] };
    expectNoSecrets(given);
    // Every line is one of the brief's own items.
    const items = new Set([
      ...brief.decisions.map((d) => d.id),
      ...brief.boards.map((b) => b.id),
      ...brief.meetings.map((m) => m.id),
      ...brief.documents.map((d) => d.id),
      ...brief.seats.map((s) => s.id),
      ...brief.mySeats.flatMap((s) => [
        s.id,
        ...(s.binder ? [s.binder.id] : []),
        ...s.owns.issues.map((i) => i.id),
        ...s.owns.decisions.map((d) => d.id),
      ]),
      ...(brief.charter ? [brief.charter.documentId] : []),
    ]);
    expect(given.snippets.length).toBeGreaterThan(0);
    for (const snippet of given.snippets) expect(items.has(snippet.id)).toBe(true);
  });

  test('is never given the asker’s dues', async () => {
    const { owner, newcomer, base } = await group();
    await request(`${base}/assist`, { method: 'PUT', actor: owner, payload: { enabled: true } });
    await duesPeriod(owner, base, 'Spring term');
    expect((await briefOf(newcomer, base)).body.dues.periods).toHaveLength(1);
    setAssist({ summarise: [] });
    const asked = await request(`${base}/assist/brief`, { method: 'POST', actor: newcomer });
    expect(asked.statusCode).toBe(201);
    await runAssist();
    expect(JSON.stringify(assistCalls[0]?.input)).not.toContain('Spring term');
  });
});

async function duesPeriod(owner: Actor, base: string, name: string) {
  return made<{ id: string }>(
    owner,
    `${base}/dues`,
    { name, amountMinor: 1500, currency: 'GBP', dueOn: null },
    'period',
  );
}

describe('dues in the brief', () => {
  test('a member reads each period in use with their own mark and who to ask; none archived', async () => {
    const { owner, insider, newcomer, base } = await group();
    const spring = await duesPeriod(owner, base, 'Spring term');
    const old = await duesPeriod(owner, base, 'Last year');
    const archived = await request(`${base}/dues/${old.id}/archive`, {
      method: 'POST',
      actor: owner,
    });
    expect(archived.statusCode).toBe(200);
    const marked = await request(`${base}/dues/${spring.id}/marks/${newcomer.id}`, {
      method: 'PUT',
      actor: owner,
      payload: { status: 'paid' },
    });
    expect(marked.statusCode).toBe(200);

    const mine = (await briefOf(newcomer, base)).body.dues;
    expect(mine.payingSeat).toBe('Treasurer');
    expect(mine.periods).toEqual([
      expect.objectContaining({
        id: spring.id,
        name: 'Spring term',
        amountMinor: 1500,
        currency: 'GBP',
        dueOn: null,
        mine: expect.objectContaining({ status: 'paid' }),
      }),
    ]);
    // Their own mark only: never a note, never anyone else’s, never the counts.
    const theirs = (await briefOf(insider, base)).body.dues;
    expect(theirs.periods.map((p) => [p.name, p.mine])).toEqual([['Spring term', null]]);
    expect(JSON.stringify(theirs)).not.toMatch(/paid|counts|note/);
  });

  test('a guest and a course’s observer read no dues', async () => {
    const { owner, guest, observer, base } = await group();
    await duesPeriod(owner, base, 'Spring term');
    expect((await briefOf(guest, base)).body.dues).toEqual({ payingSeat: null, periods: [] });
    expect((await briefOf(observer, base)).body.dues).toEqual({ payingSeat: null, periods: [] });
  });
});

describe('the attendance expectation in the brief', () => {
  test('a member reads the club’s expectation; none set reads as none', async () => {
    const { owner, newcomer, base } = await group();
    expect((await briefOf(newcomer, base)).body.attendanceExpectation).toBeNull();
    const set = await request(`${base}/attendance-expectation`, {
      method: 'PUT',
      actor: owner,
      payload: { expectation: 60 },
    });
    expect(set.statusCode).toBe(200);
    expect((await briefOf(newcomer, base)).body.attendanceExpectation).toBe(60);
  });

  test('a guest and a course’s observer are not told it', async () => {
    const { owner, guest, observer, base } = await group();
    await request(`${base}/attendance-expectation`, {
      method: 'PUT',
      actor: owner,
      payload: { expectation: 60 },
    });
    expect((await briefOf(guest, base)).body.attendanceExpectation).toBeNull();
    expect((await briefOf(observer, base)).body.attendanceExpectation).toBeNull();
  });
});

describe('the service hours goal in the brief', () => {
  test('a member reads the club’s goal; none set reads as none', async () => {
    const { owner, newcomer, base } = await group();
    expect((await briefOf(newcomer, base)).body.serviceHoursGoal).toBeNull();
    const set = await request(`${base}/service-hours-goal`, {
      method: 'PUT',
      actor: owner,
      payload: { hours: 20 },
    });
    expect(set.statusCode).toBe(200);
    expect((await briefOf(newcomer, base)).body.serviceHoursGoal).toBe(20);
  });

  test('a guest and a course’s observer are not told it', async () => {
    const { owner, guest, observer, base } = await group();
    await request(`${base}/service-hours-goal`, {
      method: 'PUT',
      actor: owner,
      payload: { hours: 20 },
    });
    expect((await briefOf(guest, base)).body.serviceHoursGoal).toBeNull();
    expect((await briefOf(observer, base)).body.serviceHoursGoal).toBeNull();
  });
});

describe('this term’s budget in the brief', () => {
  test('a member reads the budgets in use today with their totals, never an archived or later one', async () => {
    const { owner, newcomer, base } = await group();
    expect((await briefOf(newcomer, base)).body.budgets).toEqual([]);
    const today = seatToday();
    const make = (name: string, startsOn: string, endsOn: string) =>
      request(`${base}/budgets`, {
        method: 'POST',
        actor: owner,
        payload: {
          name,
          startsOn,
          endsOn,
          lines: [
            { name: 'Snacks', kind: 'spending', plannedMinor: 10_000 },
            { name: 'Bake sale', kind: 'income', plannedMinor: 20_000 },
          ],
        },
      });
    const now = await make('This term', daysFrom(today, -10), daysFrom(today, 60));
    expect(now.statusCode).toBe(201);
    expect((await make('Next term', daysFrom(today, 61), daysFrom(today, 150))).statusCode).toBe(
      201,
    );
    const shelved = (await make('Shelved', daysFrom(today, -5), daysFrom(today, 5))).json()
      .budget as { id: string };
    await request(`${base}/budgets/${shelved.id}/archive`, { method: 'POST', actor: owner });

    expect((await briefOf(newcomer, base)).body.budgets).toEqual([
      {
        id: now.json().budget.id,
        name: 'This term',
        startsOn: daysFrom(today, -10),
        endsOn: daysFrom(today, 60),
        currency: expect.any(String),
        plannedSpendingMinor: 10_000,
        remainingMinor: 10_000,
        plannedIncomeMinor: 20_000,
        collectedMinor: 0,
      },
    ]);
  });

  test('a guest and a course’s observer are not told it', async () => {
    const { owner, guest, observer, base } = await group();
    const today = seatToday();
    await request(`${base}/budgets`, {
      method: 'POST',
      actor: owner,
      payload: {
        name: 'This term',
        startsOn: daysFrom(today, -10),
        endsOn: daysFrom(today, 60),
        lines: [{ name: 'Snacks', kind: 'spending', plannedMinor: 10_000 }],
      },
    });
    expect((await briefOf(guest, base)).body.budgets).toEqual([]);
    expect((await briefOf(observer, base)).body.budgets).toEqual([]);
  });
});
