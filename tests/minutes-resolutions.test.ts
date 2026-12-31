import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { documentText, loadDocument, meetings, resolutions } from '@robis/database';
import { eq } from 'drizzle-orm';
import {
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';
import { answered, board, proposed, type Trust } from './resolutions-setup.ts';

/**
 * Drafted minutes note the written resolutions decided since the last
 * meeting: those of the workspace that passed, failed or lapsed after the
 * last meeting that was not called off began, and by this one's start.
 * Never a withdrawn or open one, never another workspace's, and never a
 * resolution's note or a declared interest's.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY = 24 * 3_600_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);

/** A meeting the owner organises, moved to start `days` ago. */
async function meetingAt(s: Trust, title: string, days: number) {
  const made = await request(`${s.ws}/meetings`, {
    method: 'POST',
    actor: s.owner,
    payload: { title, startsAt: new Date(Date.now() + DAY) },
  });
  expect(made.statusCode).toBe(201);
  const id = made.json().meeting.id as string;
  const { db } = await getHarness();
  await db
    .update(meetings)
    .set({ startsAt: ago(days) })
    .where(eq(meetings.id, id));
  return id;
}

/** A resolution two seats agree to, so it passes, then marked as closed `days` ago. */
async function passedAt(s: Trust, text: string, days: number, note?: string) {
  const made = await proposed(s, s.ana, { text, ...(note ? { note } : {}) });
  await answered(s, made.id, s.ana, { seatId: s.seats.president.id, answer: 'agree' });
  const done = await answered(s, made.id, s.ben, { seatId: s.seats.treasurer.id, answer: 'agree' });
  expect(done.state).toBe('passed');
  await closedAgo(made.id, days);
  return made.id;
}

async function closedAgo(id: string, days: number) {
  const { db } = await getHarness();
  await db
    .update(resolutions)
    .set({ closedAt: ago(days) })
    .where(eq(resolutions.id, id));
}

/** Draft the meeting's minutes as its chair, and read their words. */
async function drafted(s: Trust, meetingId: string) {
  const made = await request(`${s.ws}/meetings/${meetingId}/minutes`, {
    method: 'POST',
    actor: s.owner,
  });
  expect(made.statusCode).toBe(201);
  const { db } = await getHarness();
  return documentText(await loadDocument(db, made.json().minutes.document.id));
}

const HEADING = '## Written resolutions since the last meeting';

describe('written resolutions in drafted minutes', () => {
  test('list those closed since the last meeting, and none before it, withdrawn or open', async () => {
    const s = await board();
    await meetingAt(s, 'Autumn meeting', 10);
    const thisOne = await meetingAt(s, 'Winter meeting', 1 / 24);
    await passedAt(s, 'Before the autumn meeting', 12);
    await passedAt(s, 'Between the meetings', 4);
    await passedAt(s, 'After the winter meeting began', 1 / 48);
    const withdrawn = await proposed(s, s.ana, { text: 'Withdrawn one' });
    const pulled = await request(`${s.ws}/resolutions/${withdrawn.id}/withdraw`, {
      method: 'POST',
      actor: s.ana,
    });
    expect(pulled.statusCode).toBe(200);
    await closedAgo(withdrawn.id, 4);
    await proposed(s, s.ana, { text: 'Still open' });

    const text = await drafted(s, thisOne);
    expect(text).toContain(`${HEADING}\n\n### 1.\n\n> Between the meetings\n`);
    expect(text).toContain('- Passed by majority in writing on ');
    expect(text).toContain(': 2 agree (3 voting seats).');
    for (const left of [
      'Before the autumn meeting',
      'After the winter meeting began',
      'Withdrawn one',
      'Still open',
    ]) {
      expect(text).not.toContain(left);
    }
  });

  test('one past its closing time lapses as the minutes are drafted, dated at its closing time', async () => {
    const s = await board();
    const thisOne = await meetingAt(s, 'Winter meeting', 1 / 24);
    const made = await proposed(s, s.ana, { text: 'Paint the fence' });
    await answered(s, made.id, s.ana, { seatId: s.seats.president.id, answer: 'agree' });
    const closesAt = ago(2);
    const { db } = await getHarness();
    await db.update(resolutions).set({ closesAt }).where(eq(resolutions.id, made.id));

    const text = await drafted(s, thisOne);
    const [meeting] = await db
      .select({ timeZone: meetings.timeZone })
      .from(meetings)
      .where(eq(meetings.id, thisOne));
    const day = new Intl.DateTimeFormat('en-GB', {
      dateStyle: 'long',
      timeZone: meeting!.timeZone,
    }).format(closesAt);
    expect(text).toContain(
      `> Paint the fence\n\n- Lapsed on ${day} without the answers it needed: 1 agree (3 voting seats).`,
    );
    const [row] = await db
      .select({ state: resolutions.state })
      .from(resolutions)
      .where(eq(resolutions.id, made.id));
    expect(row!.state).toBe('lapsed');
  });

  test('a called-off meeting is not the last meeting', async () => {
    const s = await board();
    await meetingAt(s, 'Autumn meeting', 10);
    const calledOff = await meetingAt(s, 'Called-off meeting', 5);
    const thisOne = await meetingAt(s, 'Winter meeting', 1 / 24);
    const { db } = await getHarness();
    await db
      .update(meetings)
      .set({ canceledAt: ago(6) })
      .where(eq(meetings.id, calledOff));
    await passedAt(s, 'Before the called-off meeting', 7);

    const text = await drafted(s, thisOne);
    expect(text).toContain('> Before the called-off meeting');
  });

  test('never another workspace’s, nor a note or a declared interest’s note', async () => {
    const s = await board();
    const thisOne = await meetingAt(s, 'Winter meeting', 1 / 24);
    const made = await proposed(s, s.ana, {
      text: 'Buy the boat',
      note: 'Quote from the yard in the binder',
    });
    await answered(s, made.id, s.ana, {
      seatId: s.seats.president.id,
      declare: true,
      note: 'My cousin runs the yard',
    });
    await answered(s, made.id, s.ben, { seatId: s.seats.treasurer.id, answer: 'agree' });
    const done = await answered(s, made.id, s.cy, {
      seatId: s.seats.secretary.id,
      answer: 'agree',
    });
    expect(done.state).toBe('passed');
    await closedAgo(made.id, 3);
    const stranger = await createActor('Stranger');
    const elsewhere = await createWorkspace(stranger, 'Other Trust');
    const { db } = await getHarness();
    await db.insert(resolutions).values({
      workspaceId: elsewhere.id,
      text: 'Another workspace’s resolution',
      rule: 'majority',
      state: 'passed',
      closesAt: ago(2),
      closedAt: ago(3),
    });

    const text = await drafted(s, thisOne);
    expect(text).toContain('> Buy the boat\n\n- Passed by majority in writing on ');
    expect(text).toContain(
      ': 2 agree, 1 declared an interest and did not answer (3 voting seats).',
    );
    expect(text).not.toContain('Quote from the yard');
    expect(text).not.toContain('My cousin');
    expect(text).not.toContain('Another workspace');
  });

  test('with none since the last meeting, the part is absent', async () => {
    const s = await board();
    const thisOne = await meetingAt(s, 'Winter meeting', 1 / 24);
    const text = await drafted(s, thisOne);
    expect(text).not.toContain(HEADING);
    expect(text).toEndWith('## Decisions\n\nNo decisions were recorded.\n');
  });
});
