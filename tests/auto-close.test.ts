import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runAutoClose } from '@robis/api/auto-close';
import { auditEvents, issues, projects } from '@robis/database';
import { shiftDay } from '@robis/shared';
import { and, eq, inArray } from 'drizzle-orm';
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
 * Auto-close: off by default; turned on by whoever may change the board,
 * the API's job cancels issues left in To do with nothing changed or said
 * on them for the chosen days, recorded as Robis's own with the reason;
 * running it again closes nothing more; work started, planned, waiting on
 * sub-issues or in triage is left alone; a closed issue moves back like
 * any other and starts a fresh stretch; and turning it on never closes at
 * once.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);
const today = () => new Date().toISOString().slice(0, 10);

async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const settings = (actor: Actor, body: Record<string, unknown>) =>
    request(`${ws}/projects/${project.id}`, { method: 'PATCH', actor, payload: body });
  const change = async (issueId: string, body: Record<string, unknown>) => {
    const answer = await request(`${ws}/issues/${issueId}`, {
      method: 'PATCH',
      actor: owner,
      payload: body,
    });
    expect(answer.statusCode).toBe(200);
  };
  /** An issue filed, then changed as asked. */
  const file = async (title: string, extra: Record<string, unknown> = {}) => {
    const answer = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title, ...extra },
    });
    expect(answer.statusCode).toBe(201);
    return answer.json().issue as { id: string };
  };
  return { owner, workspace, project, ws, settings, change, file };
}

/**
 * As if auto-close had been on, and these issues left alone, for `days`:
 * the board's start and the issues' last change moved back that far.
 */
async function leaveAlone(projectId: string, issueIds: string[], days: number) {
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(projects)
    .set({ autoCloseSince: daysAgo(days) })
    .where(eq(projects.id, projectId));
  await ownerDb
    .update(issues)
    .set({ updatedAt: daysAgo(days) })
    .where(inArray(issues.id, issueIds));
}

async function statusOf(issueId: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select({ status: issues.status })
    .from(issues)
    .where(eq(issues.id, issueId));
  return row?.status;
}

async function sinceOf(projectId: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select({ since: projects.autoCloseSince })
    .from(projects)
    .where(eq(projects.id, projectId));
  return row?.since ?? null;
}

describe('the board’s setting', () => {
  test('off by default; turned on, listed and counted from now; off again, forgotten', async () => {
    const { owner, ws, project, settings } = await board();
    const shown = (await request(`${ws}/projects/${project.id}`, { actor: owner })).json();
    expect(shown.project.autoCloseAfterDays).toBeNull();

    const set = await settings(owner, { autoCloseAfterDays: 90 });
    expect(set.statusCode).toBe(200);
    expect(set.json().project.autoCloseAfterDays).toBe(90);
    const listed = (await request(`${ws}/projects`, { actor: owner })).json().projects as {
      id: string;
      autoCloseAfterDays: number | null;
    }[];
    expect(listed.find((p) => p.id === project.id)?.autoCloseAfterDays).toBe(90);
    const since = await sinceOf(project.id);
    expect(since).toBeInstanceOf(Date);

    // Fewer days keeps the day it was turned on.
    await settings(owner, { autoCloseAfterDays: 30 });
    expect(await sinceOf(project.id)).toEqual(since);

    const off = await settings(owner, { autoCloseAfterDays: null });
    expect(off.json().project.autoCloseAfterDays).toBeNull();
    expect(await sinceOf(project.id)).toBeNull();
  });

  test('only the offered choices are taken', async () => {
    const { owner, settings } = await board();
    expect((await settings(owner, { autoCloseAfterDays: 45 })).statusCode).toBe(400);
    expect((await settings(owner, { autoCloseAfterDays: 0 })).statusCode).toBe(400);
  });

  test('a guest cannot change it', async () => {
    const { owner, workspace, settings } = await board();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await settings(guest, { autoCloseAfterDays: 90 })).statusCode).toBe(403);
  });
});

describe('the hourly job', () => {
  test('an issue left in To do is cancelled by Robis, with the reason, and only once', async () => {
    const { owner, workspace, project, ws, settings, file } = await board();
    await settings(owner, { autoCloseAfterDays: 90 });
    const old = await file('An old idea');
    await leaveAlone(project.id, [old.id], 100);

    const { db, ownerDb } = await getHarness();
    expect(await runAutoClose(db)).toBe(1);
    expect(await statusOf(old.id)).toBe('CANCELED');
    expect(await runAutoClose(db)).toBe(0);

    const trail = await ownerDb
      .select({
        actorKind: auditEvents.actorKind,
        actorId: auditEvents.actorId,
        payload: auditEvents.payload,
      })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.entityId, old.id),
          eq(auditEvents.eventType, 'issue.status_changed'),
        ),
      );
    expect(trail).toHaveLength(1);
    expect(trail[0]!.actorKind).toBe('system');
    expect(trail[0]!.actorId).toBeNull();
    expect(JSON.parse(trail[0]!.payload)).toMatchObject({
      fields: ['status'],
      from: 'TODO',
      to: 'CANCELED',
      reason: 'untouched',
      afterDays: 90,
    });

    // Its history says why, to anyone who can read it.
    const history = (await request(`${ws}/issues/${old.id}/history`, { actor: owner })).json();
    expect(history.changes[0]).toMatchObject({
      actorKind: 'system',
      eventType: 'issue.status_changed',
      reason: 'untouched',
      afterDays: 90,
    });
  });

  test('reopened like any other, it starts a fresh stretch', async () => {
    const { owner, project, settings, file, change } = await board();
    await settings(owner, { autoCloseAfterDays: 30 });
    const old = await file('An old idea');
    await leaveAlone(project.id, [old.id], 40);
    const { db } = await getHarness();
    expect(await runAutoClose(db)).toBe(1);

    await change(old.id, { status: 'TODO' });
    expect(await runAutoClose(db)).toBe(0);
    expect(await statusOf(old.id)).toBe('TODO');
  });

  test('turned on today, nothing closes yet, however old', async () => {
    const { owner, project, settings, file } = await board();
    const old = await file('An old idea');
    const { ownerDb, db } = await getHarness();
    await ownerDb
      .update(issues)
      .set({ updatedAt: daysAgo(400) })
      .where(eq(issues.id, old.id));
    await settings(owner, { autoCloseAfterDays: 30 });
    expect(await sinceOf(project.id)).toBeInstanceOf(Date);
    expect(await runAutoClose(db)).toBe(0);
    expect(await statusOf(old.id)).toBe('TODO');
  });

  test('asked to include older ones, an issue already that old closes at the next look', async () => {
    const { owner, ws, project, settings, file } = await board();
    const old = await file('An idea from last year');
    const fresh = await file('Filed today');
    const { ownerDb, db } = await getHarness();
    await ownerDb
      .update(issues)
      .set({ updatedAt: daysAgo(400) })
      .where(eq(issues.id, old.id));
    await settings(owner, { autoCloseAfterDays: 30, autoCloseOlderToo: true });
    const listed = (await request(`${ws}/projects`, { actor: owner })).json().projects as {
      id: string;
      autoCloseOlderToo: boolean;
    }[];
    expect(listed.find((p) => p.id === project.id)?.autoCloseOlderToo).toBe(true);
    expect(await runAutoClose(db)).toBe(1);
    expect(await statusOf(old.id)).toBe('CANCELED');
    expect(await statusOf(fresh.id)).toBe('TODO');

    // Asked not to any more, it counts from now again.
    await settings(owner, { autoCloseOlderToo: false });
    const after = (await request(`${ws}/projects`, { actor: owner })).json().projects as {
      id: string;
      autoCloseOlderToo: boolean;
    }[];
    expect(after.find((p) => p.id === project.id)?.autoCloseOlderToo).toBe(false);
  });

  test('off, nothing closes', async () => {
    const { project, file } = await board();
    const old = await file('An old idea');
    await leaveAlone(project.id, [old.id], 400);
    const { db } = await getHarness();
    expect(await runAutoClose(db)).toBe(0);
    expect(await statusOf(old.id)).toBe('TODO');
  });

  test('work started, planned, waiting on a sub-issue, in triage or talked about stays', async () => {
    const { owner, project, ws, settings, file, change } = await board();
    await settings(owner, { autoCloseAfterDays: 90 });

    const started = await file('Started');
    await change(started.id, { status: 'IN_PROGRESS' });

    const cycle = (
      await request(`${ws}/projects/${project.id}/cycles`, {
        method: 'POST',
        actor: owner,
        payload: { name: 'Sprint', startsOn: today(), endsOn: shiftDay(today(), 13) },
      })
    ).json().cycle as { id: string };
    const planned = await file('Planned');
    await change(planned.id, { cycleId: cycle.id });

    const parent = await file('Waits on its sub-issue');
    await file('Still open', { parentId: parent.id });

    const waiting = await file('In triage');
    const talked = await file('Talked about');
    const forgotten = await file('Forgotten');

    await leaveAlone(
      project.id,
      [started.id, planned.id, parent.id, waiting.id, talked.id, forgotten.id],
      100,
    );
    const { db, ownerDb } = await getHarness();
    await ownerDb
      .update(issues)
      .set({ triageEnteredAt: daysAgo(100) })
      .where(eq(issues.id, waiting.id));
    const said = await request(`${ws}/issues/${talked.id}/comments`, {
      method: 'POST',
      actor: owner,
      payload: { body: 'Still wanted' },
    });
    expect(said.statusCode).toBe(201);
    // The comment's own write may touch the issue: put it back to long ago.
    await ownerDb
      .update(issues)
      .set({ updatedAt: daysAgo(100) })
      .where(eq(issues.id, talked.id));

    expect(await runAutoClose(db)).toBe(1);
    expect(await statusOf(forgotten.id)).toBe('CANCELED');
    for (const kept of [started, planned, parent, waiting, talked]) {
      expect(await statusOf(kept.id)).not.toBe('CANCELED');
    }
  });

  test('an archived board is left alone', async () => {
    const { owner, project, settings, file } = await board();
    await settings(owner, { autoCloseAfterDays: 30 });
    const old = await file('An old idea');
    await settings(owner, { archived: true });
    await leaveAlone(project.id, [old.id], 40);
    const { db } = await getHarness();
    expect(await runAutoClose(db)).toBe(0);
    expect(await statusOf(old.id)).toBe('TODO');
  });
});
