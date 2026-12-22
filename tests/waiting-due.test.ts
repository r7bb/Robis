import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { addWorkDays, workDaysBetween } from '@robis/shared';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * When an issue's due day moves later, what waits on it, however far round,
 * can be moved by the same working days: only open issues with a due day,
 * only as they were seen, so a second send moves nothing twice.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Dated = { id: string; key: string; title: string; dueOn: string };

async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string, dueOn: string | null = null) => {
    const made = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title, ...(dueOn ? { dueOn } : {}) },
    });
    return made.json().issue as { id: string };
  };
  const wait = (issueId: string, blockerId: string) =>
    request(`${ws}/issues/${issueId}/blocked-by`, {
      method: 'POST',
      actor: owner,
      payload: { blockerId },
    });
  const waiting = async (issueId: string, actor: Actor = owner) =>
    (await request(`${ws}/issues/${issueId}/waiting-due`, { actor })).json<{ issues: Dated[] }>()
      .issues;
  const shift = (issueId: string, payload: object, actor: Actor = owner) =>
    request(`${ws}/issues/${issueId}/waiting-due`, { method: 'POST', actor, payload });
  const dueOf = async (issueId: string) =>
    (await request(`${ws}/issues/${issueId}`, { actor: owner })).json().issue.dueOn as
      | string
      | null;
  return { owner, workspace, ws, file, wait, waiting, shift, dueOf };
}

describe('working days', () => {
  test('moving on skips weekends, and counting between does too', () => {
    // Friday 8 January 2027.
    expect(addWorkDays('2027-01-08', 1)).toBe('2027-01-11');
    expect(addWorkDays('2027-01-09', 1)).toBe('2027-01-11');
    expect(addWorkDays('2027-01-04', 5)).toBe('2027-01-11');
    expect(workDaysBetween('2027-01-08', '2027-01-11')).toBe(1);
    expect(workDaysBetween('2027-01-09', '2027-01-10')).toBe(0);
    expect(workDaysBetween('2027-01-11', '2027-01-04')).toBe(0);
    expect(workDaysBetween('2027-01-04', '2027-01-15')).toBe(9);
    expect(workDaysBetween('2027-01-04', '2099-01-01')).toBeGreaterThan(60);
  });

  test('days off are skipped as weekends are, both ways', () => {
    const off = new Set(['2026-12-25', '2027-01-01']);
    // Tuesday 29 December 2026, four working days on with New Year's Day off.
    expect(addWorkDays('2026-12-29', 4, off)).toBe('2027-01-05');
    expect(addWorkDays('2026-12-24', 1, off)).toBe('2026-12-28');
    expect(workDaysBetween('2026-12-29', '2027-01-05', off)).toBe(4);
    expect(workDaysBetween('2026-12-24', '2026-12-28', off)).toBe(1);
    // Without them, the same days count as working.
    expect(addWorkDays('2026-12-29', 4)).toBe('2027-01-04');
  });
});

describe('workspace days off', () => {
  test('an admin sets them, each once and in order, and everyone reads them', async () => {
    const { owner, workspace, ws } = await board();
    const member = await createActor('Member');
    await addMember(owner, workspace.id, member, 'MEMBER');

    const set = await request(`${ws}/days-off`, {
      method: 'PUT',
      actor: owner,
      payload: { days: ['2027-01-01', '2026-12-25', '2027-01-01'] },
    });
    expect(set.statusCode).toBe(200);
    expect(set.json<{ daysOff: string[] }>().daysOff).toEqual(['2026-12-25', '2027-01-01']);

    const read = await request(ws, { actor: member });
    expect(read.json().workspace.daysOff).toEqual(['2026-12-25', '2027-01-01']);

    const cleared = await request(`${ws}/days-off`, {
      method: 'PUT',
      actor: owner,
      payload: { days: [] },
    });
    expect(cleared.json<{ daysOff: string[] }>().daysOff).toEqual([]);
  });

  test('a member may not set them, an outsider finds nothing, and bad days are refused', async () => {
    const { owner, workspace, ws } = await board();
    const member = await createActor('Member');
    await addMember(owner, workspace.id, member, 'MEMBER');
    const outsider = await createActor('Outsider');
    const put = (actor: Actor, days: unknown) =>
      request(`${ws}/days-off`, { method: 'PUT', actor, payload: { days } });

    expect((await put(member, ['2026-12-25'])).statusCode).toBe(403);
    expect((await put(outsider, ['2026-12-25'])).statusCode).toBe(404);
    expect((await put(owner, ['2027-02-30'])).statusCode).toBe(400);
    expect((await put(owner, ['tomorrow'])).statusCode).toBe(400);
    const tooMany = Array.from({ length: 61 }, (_, i) =>
      new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10),
    );
    expect((await put(owner, tooMany)).statusCode).toBe(400);
  });

  test('moving what waits steps over the workspace days off', async () => {
    const { owner, ws, file, wait, shift, dueOf } = await board();
    await request(`${ws}/days-off`, {
      method: 'PUT',
      actor: owner,
      payload: { days: ['2027-01-01'] },
    });
    const api = await file('Ship the API', '2026-12-22');
    const ui = await file('Build the screens', '2026-12-29');
    await wait(ui.id, api.id);

    const moved = await shift(api.id, {
      workDays: 4,
      issues: [{ id: ui.id, dueOn: '2026-12-29' }],
    });
    expect(moved.statusCode).toBe(200);
    expect(await dueOf(ui.id)).toBe('2027-01-05');
  });
});

describe('moving what waits', () => {
  test('lists open dated issues waiting however far round, and moves them as seen', async () => {
    const { file, wait, waiting, shift, dueOf } = await board();
    const api = await file('Ship the API', '2027-01-08');
    const ui = await file('Build the screens', '2027-01-12');
    const connect = await file('Connect them', '2027-01-14');
    const undated = await file('Write the help page');
    const docs = await file('Update the docs', '2027-01-13');
    await wait(ui.id, api.id);
    await wait(connect.id, ui.id);
    await wait(undated.id, api.id);
    await wait(docs.id, api.id);

    const seen = await waiting(api.id);
    expect(seen.map((i) => i.title)).toEqual([
      'Build the screens',
      'Update the docs',
      'Connect them',
    ]);

    const moved = await shift(api.id, {
      workDays: 2,
      issues: [
        { id: ui.id, dueOn: '2027-01-12' },
        { id: connect.id, dueOn: '2027-01-14' },
      ],
    });
    expect(moved.statusCode).toBe(200);
    expect(moved.json<{ moved: Dated[] }>().moved.map((i) => i.dueOn)).toEqual([
      '2027-01-14',
      '2027-01-18',
    ]);
    expect(await dueOf(ui.id)).toBe('2027-01-14');
    expect(await dueOf(connect.id)).toBe('2027-01-18');

    // Sent again with the days it was seen with: nothing moves twice.
    const again = await shift(api.id, {
      workDays: 2,
      issues: [
        { id: ui.id, dueOn: '2027-01-12' },
        { id: ui.id, dueOn: '2027-01-12' },
      ],
    });
    expect(again.json<{ moved: Dated[] }>().moved).toEqual([]);
    expect(await dueOf(ui.id)).toBe('2027-01-14');
  });

  test('finished work, and work that does not wait on it, is not moved', async () => {
    const { owner, ws, file, wait, waiting, shift, dueOf } = await board();
    const api = await file('Ship the API', '2027-01-08');
    const ui = await file('Build the screens', '2027-01-12');
    const stranger = await file('Unrelated', '2027-01-12');
    await wait(ui.id, api.id);
    await request(`${ws}/issues/${ui.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'DONE' },
    });
    expect(await waiting(api.id)).toEqual([]);
    const moved = await shift(api.id, {
      workDays: 1,
      issues: [
        { id: ui.id, dueOn: '2027-01-12' },
        { id: stranger.id, dueOn: '2027-01-12' },
      ],
    });
    expect(moved.json<{ moved: Dated[] }>().moved).toEqual([]);
    expect(await dueOf(ui.id)).toBe('2027-01-12');
    expect(await dueOf(stranger.id)).toBe('2027-01-12');
  });

  test('a guest may look but not move, an outsider finds nothing, and bad moves are refused', async () => {
    const { owner, workspace, ws, file, wait, waiting, shift } = await board();
    const api = await file('Ship the API', '2027-01-08');
    const ui = await file('Build the screens', '2027-01-12');
    await wait(ui.id, api.id);

    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await waiting(api.id, guest)).map((i) => i.id)).toEqual([ui.id]);
    const asked = { workDays: 1, issues: [{ id: ui.id, dueOn: '2027-01-12' }] };
    expect((await shift(api.id, asked, guest)).statusCode).toBe(403);

    const other = await board();
    expect((await shift(api.id, asked, other.owner)).statusCode).toBe(404);
    const theirs = await other.file('Theirs', '2027-01-08');
    expect(
      (await request(`${ws}/issues/${theirs.id}/waiting-due`, { actor: owner })).statusCode,
    ).toBe(404);

    for (const bad of [
      { workDays: 0, issues: asked.issues },
      { workDays: 61, issues: asked.issues },
      { workDays: 1.5, issues: asked.issues },
      { workDays: 1, issues: [] },
      { workDays: 1, issues: [{ id: ui.id, dueOn: 'soon' }] },
    ]) {
      expect((await shift(api.id, bad)).statusCode).toBe(400);
    }
  });
});
