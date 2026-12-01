import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { durationText, parseDuration } from '@robis/shared';
import {
  ACTOR_PASSWORD,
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
 * Time on issues: logged by whoever may edit them, a day at most an entry;
 * the total and the asker's part; removed by whoever logged it or an admin.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

describe('durations as typed', () => {
  test('hours and minutes in the ways people write them, a day at most', () => {
    expect(parseDuration('45')).toBe(45);
    expect(parseDuration('45m')).toBe(45);
    expect(parseDuration('1h')).toBe(60);
    expect(parseDuration('1.5h')).toBe(90);
    expect(parseDuration('1h 30m')).toBe(90);
    expect(parseDuration('2 hours 15 mins')).toBe(135);
    expect(parseDuration('24h')).toBe(1440);
    expect(parseDuration('1h30m')).toBe(90);
    expect(parseDuration('1,5h')).toBe(90);
    expect(parseDuration('.5h')).toBe(30);
    for (const nonsense of [
      '',
      'soon',
      '25h',
      '0',
      '1h 2h 3h',
      '-5m',
      '30 30',
      '1h 1h',
      `1${' '.repeat(40)}h`,
    ]) {
      expect(parseDuration(nonsense)).toBeNull();
    }
  });

  test('shown short', () => {
    expect(durationText(45)).toBe('45m');
    expect(durationText(120)).toBe('2h');
    expect(durationText(135)).toBe('2h 15m');
  });
});

async function setUp() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const project = await createProject(owner, workspace.id, 'Web');
  const ws = `/workspaces/${workspace.id}`;
  const issue = (
    await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Fix login' },
    })
  ).json().issue as { id: string };
  const log = (actor: Actor, body: Record<string, unknown>, issueId = issue.id) =>
    request(`${ws}/issues/${issueId}/time`, { method: 'POST', actor, payload: body });
  const read = (actor: Actor) => request(`${ws}/issues/${issue.id}/time`, { actor });
  return { owner, member, guest, workspace, ws, issue, log, read };
}

describe('time on an issue', () => {
  test('logged, listed newest day first, with the total and your part', async () => {
    const { owner, member, log, read } = await setUp();
    expect(
      (await log(owner, { minutes: 90, spentOn: '2026-11-30', note: 'Repro' })).statusCode,
    ).toBe(201);
    const after = await log(member, { minutes: 30, spentOn: '2026-12-01' });
    expect(after.json()).toMatchObject({ totalMinutes: 120, mineMinutes: 30 });

    const seen = (await read(owner)).json() as {
      entries: { userName: string; minutes: number; spentOn: string; note: string | null }[];
      totalMinutes: number;
      mineMinutes: number;
    };
    expect(seen.totalMinutes).toBe(120);
    expect(seen.mineMinutes).toBe(90);
    expect(seen.entries.map((e) => [e.userName, e.minutes, e.spentOn, e.note])).toEqual([
      ['Member', 30, '2026-12-01', null],
      ['Owner', 90, '2026-11-30', 'Repro'],
    ]);
  });

  test('a guest reads but logs none; more than a day, or a long note, is refused', async () => {
    const { owner, guest, log, read } = await setUp();
    expect((await log(guest, { minutes: 15, spentOn: '2026-12-01' })).statusCode).toBe(403);
    expect((await read(guest)).statusCode).toBe(200);
    expect((await log(owner, { minutes: 1441, spentOn: '2026-12-01' })).statusCode).toBe(400);
    expect((await log(owner, { minutes: 0, spentOn: '2026-12-01' })).statusCode).toBe(400);
    expect(
      (await log(owner, { minutes: 10, spentOn: '2026-12-01', note: 'x'.repeat(201) })).statusCode,
    ).toBe(400);
    const ahead = await log(owner, { minutes: 10, spentOn: '2999-01-01' });
    expect(ahead.statusCode).toBe(400);
    expect(ahead.json().error).toBe('future_day');
  });

  test('another workspace’s issue is not found', async () => {
    const { owner, ws } = await setUp();
    const other = await createActor('Other');
    const theirs = await createWorkspace(other);
    const theirProject = await createProject(other, theirs.id, 'Theirs');
    const theirIssue = (
      await request(`/workspaces/${theirs.id}/projects/${theirProject.id}/issues`, {
        method: 'POST',
        actor: other,
        payload: { title: 'Theirs' },
      })
    ).json().issue as { id: string };
    const crossed = await request(`${ws}/issues/${theirIssue.id}/time`, {
      method: 'POST',
      actor: owner,
      payload: { minutes: 15, spentOn: '2026-12-01' },
    });
    expect(crossed.statusCode).toBe(404);
  });

  test('removed by whoever logged it or an admin, not another member', async () => {
    const { owner, member, ws, log, read } = await setUp();
    await log(owner, { minutes: 20, spentOn: '2026-12-01' });
    const [entry] = (await read(owner)).json().entries as { id: string }[];
    const byMember = await request(`${ws}/time/${entry!.id}`, { method: 'DELETE', actor: member });
    expect(byMember.statusCode).toBe(403);
    const byOwner = await request(`${ws}/time/${entry!.id}`, { method: 'DELETE', actor: owner });
    expect(byOwner.statusCode).toBe(204);
    expect((await read(owner)).json()).toMatchObject({ totalMinutes: 0, entries: [] });

    await log(member, { minutes: 10, spentOn: '2026-12-01' });
    const [own] = (await read(member)).json().entries as { id: string }[];
    expect(
      (await request(`${ws}/time/${own!.id}`, { method: 'DELETE', actor: member })).statusCode,
    ).toBe(204);
  });

  test('a deleted account’s time stays as the record, its notes gone', async () => {
    const { owner, member, log, read } = await setUp();
    await log(member, { minutes: 45, spentOn: '2026-12-01', note: 'Pairing with Sam' });
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: member,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    const seen = (await read(owner)).json();
    expect(seen.totalMinutes).toBe(45);
    expect(seen.entries[0]).toMatchObject({ userName: 'Deleted user', note: null });
  });
});
