import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { issues } from '@robis/database';
import { eq } from 'drizzle-orm';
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
} from './harness.ts';

/**
 * Actions from the last meeting: the follow-ups in the notes of the
 * latest earlier meeting whose notes hold any, one of the same title
 * first, each with its issue as it stands now. An issue on a private
 * board the reader is not on is hidden; a key no issue has is missing.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Issue =
  | {
      state: 'open' | 'done' | 'canceled';
      id: string;
      key: string;
      title: string;
      assignee: { name: string } | null;
      finishedSince: boolean;
    }
  | { state: 'hidden' }
  | { state: 'missing'; key: string };

type Arising = {
  previous: { id: string; title: string; startsAt: string } | null;
  actions: { line: number; text: string; doneInNotes: boolean; issue: Issue | null }[];
  counts: { open: number; done: number };
};

const DAY_MS = 86_400_000;
// In the past, so an issue finished during the test is finished after the meeting.
const BASE = Date.now() - 30 * DAY_MS;

/** A workspace: its owner, an organiser, Ana and a guest. */
async function trust() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  const ws = `/workspaces/${workspace.id}`;
  const organiser = await createActor('Organiser');
  const ana = await createActor('Ana');
  const guest = await createActor('Guest');
  for (const member of [organiser, ana]) await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  return { workspaceId: workspace.id, ws, owner, organiser, ana, guest };
}

type Trust = Awaited<ReturnType<typeof trust>>;

async function meeting(s: Trust, title: string, day: number, notes = '') {
  const made = await request(`${s.ws}/meetings`, {
    method: 'POST',
    actor: s.organiser,
    payload: { title, startsAt: new Date(BASE + day * DAY_MS), durationMinutes: 60 },
  });
  expect(made.statusCode).toBe(201);
  const id = made.json().meeting.id as string;
  if (notes) {
    const saved = await request(`${s.ws}/meetings/${id}/notes`, {
      method: 'PUT',
      actor: s.organiser,
      payload: { notes, basedOn: null },
    });
    expect(saved.statusCode).toBe(200);
  }
  return id;
}

async function file(s: Trust, actor: Actor, projectId: string, title: string, change: object = {}) {
  const made = await request(`${s.ws}/projects/${projectId}/issues`, {
    method: 'POST',
    actor,
    payload: { title },
  });
  expect(made.statusCode).toBe(201);
  const issue = made.json().issue as { id: string; number: number };
  if (Object.keys(change).length > 0) {
    const set = await request(`${s.ws}/issues/${issue.id}`, {
      method: 'PATCH',
      actor,
      payload: change,
    });
    expect(set.statusCode).toBe(200);
  }
  return issue;
}

const arisingOf = (s: Trust, meetingId: string, actor: Actor) =>
  request(`${s.ws}/meetings/${meetingId}/actions-arising`, { actor });

async function arising(s: Trust, meetingId: string, actor: Actor): Promise<Arising> {
  const got = await arisingOf(s, meetingId, actor);
  expect(got.statusCode).toBe(200);
  return got.json() as Arising;
}

describe('actions from the last meeting', () => {
  test('come from the latest earlier meeting of the same title with follow-ups', async () => {
    const s = await trust();
    await meeting(s, 'Board', -21, '- [ ] Old action');
    const last = await meeting(s, 'board', -14, '- [ ] Book the hall\nTODO: Write to the bank');
    // Later, but of another title; and one of the same title with no follow-ups.
    await meeting(s, 'Fundraising', -3, '- [ ] Raffle prizes');
    await meeting(s, 'Board', -7, 'Nothing agreed.');
    await meeting(s, 'Board', 7, '- [ ] Not yet');
    const now = await meeting(s, 'Board', 0);

    const got = await arising(s, now, s.ana);
    expect(got.previous).toEqual({
      id: last,
      title: 'board',
      startsAt: new Date(BASE - 14 * DAY_MS).toISOString(),
    });
    expect(got.actions).toEqual([
      { line: 0, text: 'Book the hall', doneInNotes: false, issue: null },
      { line: 1, text: 'Write to the bank', doneInNotes: false, issue: null },
    ]);
    expect(got.counts).toEqual({ open: 2, done: 0 });
  });

  test('else from the latest earlier meeting of any title; none gives no previous meeting', async () => {
    const s = await trust();
    const now = await meeting(s, 'Board', 0);
    await meeting(s, 'Board', -7, 'Apologies from Ana.');
    expect(await arising(s, now, s.ana)).toEqual({
      previous: null,
      actions: [],
      counts: { open: 0, done: 0 },
    });

    const committee = await meeting(s, 'Committee', -3, '* [x] Send the minutes');
    const got = await arising(s, now, s.guest);
    expect(got.previous?.id).toBe(committee);
    expect(got.actions).toEqual([
      { line: 0, text: 'Send the minutes', doneInNotes: true, issue: null },
    ]);
    expect(got.counts).toEqual({ open: 0, done: 1 });
  });

  test('each issue reads open, done or canceled, with its assignee and whether it was done since', async () => {
    const s = await trust();
    const project = await createProject(s.organiser, s.workspaceId, 'Operations');
    const open = await file(s, s.organiser, project.id, 'Book the hall', {
      assigneeId: s.ana.id,
    });
    const done = await file(s, s.organiser, project.id, 'Send the budget', { status: 'DONE' });
    const doneBefore = await file(s, s.organiser, project.id, 'Order chairs', { status: 'DONE' });
    const dropped = await file(s, s.organiser, project.id, 'Hire a band', {
      status: 'CANCELED',
    });
    // Finished before the meeting before ended, so not since.
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(issues)
      .set({ completedAt: new Date(BASE - 7 * DAY_MS - DAY_MS) })
      .where(eq(issues.id, doneBefore.id));
    const key = (issue: { number: number }) => `${project.key.toUpperCase()}-${issue.number}`;
    await meeting(
      s,
      'Board',
      -7,
      [
        `- [x] Book the hall (${key(open)})`,
        `- [x] Send the budget (${key(done)})`,
        `- [x] Order chairs (${key(doneBefore)})`,
        `- [x] Hire a band (${key(dropped)})`,
        '- [ ] Thank the volunteers',
      ].join('\n'),
    );
    const now = await meeting(s, 'Board', 0);

    const got = await arising(s, now, s.ana);
    expect(got.actions.map((action) => action.issue)).toEqual([
      {
        state: 'open',
        id: open.id,
        key: key(open),
        title: 'Book the hall',
        assignee: { name: 'Ana' },
        finishedSince: false,
      },
      {
        state: 'done',
        id: done.id,
        key: key(done),
        title: 'Send the budget',
        assignee: null,
        finishedSince: true,
      },
      {
        state: 'done',
        id: doneBefore.id,
        key: key(doneBefore),
        title: 'Order chairs',
        assignee: null,
        finishedSince: false,
      },
      {
        state: 'canceled',
        id: dropped.id,
        key: key(dropped),
        title: 'Hire a band',
        assignee: null,
        finishedSince: false,
      },
      null,
    ]);
    expect(got.actions.map((action) => action.doneInNotes)).toEqual([
      true,
      true,
      true,
      true,
      false,
    ]);
    // Open: the open issue and the unticked line; done: the two done issues.
    expect(got.counts).toEqual({ open: 2, done: 2 });
  });

  test('an issue on a private board the reader is not on is hidden, with no key or title', async () => {
    const s = await trust();
    const made = await request(`${s.ws}/projects`, {
      method: 'POST',
      actor: s.organiser,
      payload: { name: 'Staffing', private: true },
    });
    expect(made.statusCode).toBe(201);
    const board = made.json().project as { id: string; key: string };
    const secret = await file(s, s.organiser, board.id, 'Reorganise the payroll');
    const key = `${board.key.toUpperCase()}-${secret.number}`;
    await meeting(s, 'Board', -7, `- [x] Reorganise the payroll (${key})`);
    const now = await meeting(s, 'Board', 0);

    const seen = await arising(s, now, s.organiser);
    expect(seen.actions[0]?.issue).toMatchObject({ state: 'open', key });
    expect(seen.counts).toEqual({ open: 1, done: 0 });

    for (const outsider of [s.ana, s.guest, s.owner]) {
      const got = await arisingOf(s, now, outsider);
      expect(got.statusCode).toBe(200);
      const answer = got.json() as Arising;
      expect(answer.actions[0]?.issue).toEqual({ state: 'hidden' });
      expect(answer.counts).toEqual({ open: 0, done: 0 });
      expect(JSON.stringify(answer.actions[0]?.issue)).not.toContain(key);
    }
  });

  test('a key no issue has any more reads as missing', async () => {
    const s = await trust();
    const project = await createProject(s.organiser, s.workspaceId, 'Operations');
    const gone = await file(s, s.organiser, project.id, 'Paint the fence');
    const key = `${project.key.toUpperCase()}-${gone.number}`;
    const deleted = await request(`${s.ws}/issues/${gone.id}`, {
      method: 'DELETE',
      actor: s.organiser,
    });
    expect(deleted.statusCode).toBeLessThan(300);
    await meeting(s, 'Board', -7, `- [x] Paint the fence (${key})\n- [x] Fix the gate (ZZZ-9)`);
    const now = await meeting(s, 'Board', 0);

    const got = await arising(s, now, s.ana);
    expect(got.actions.map((action) => action.issue)).toEqual([
      { state: 'missing', key },
      { state: 'missing', key: 'ZZZ-9' },
    ]);
    expect(got.counts).toEqual({ open: 0, done: 0 });
  });

  test('a stranger, or a meeting of another workspace, finds nothing', async () => {
    const s = await trust();
    await meeting(s, 'Board', -7, '- [ ] Book the hall');
    const now = await meeting(s, 'Board', 0);
    const stranger = await createActor('Stranger');
    expect((await arisingOf(s, now, stranger)).statusCode).toBe(404);

    const elsewhere = await createWorkspace(s.owner, 'Elsewhere');
    const wrong = `/workspaces/${elsewhere.id}/meetings/${now}/actions-arising`;
    expect((await request(wrong, { actor: s.owner })).statusCode).toBe(404);
    expect((await arisingOf(s, 'nope', s.ana)).statusCode).toBe(404);
  });
});
