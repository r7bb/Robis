import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runAutoCycles } from '@robis/api/auto-cycles';
import { auditEvents, cycles, issues, projects } from '@robis/database';
import { shiftDay } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';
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
 * Automatic cycles: turned on through the board's settings, they plan the
 * current cycle and those ahead at once, recorded as Robis's own; the API's
 * job makes the rest as time goes on, makes nothing new when run again,
 * and moves an ended cycle's unfinished issues on to the next; off, nothing
 * is made; and only those who may change the board turn them on.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;
/** Today on the UTC calendar, which these boards' cycles are on. */
const today = () => new Date().toISOString().slice(0, 10);

async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const settings = (actor: Actor, body: Record<string, unknown>) =>
    request(`${ws}/projects/${project.id}`, { method: 'PATCH', actor, payload: body });
  /** An issue filed, then put in a cycle and given a status if asked. */
  const file = async (title: string, change: Record<string, unknown> = {}) => {
    const answer = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title },
    });
    expect(answer.statusCode).toBe(201);
    const issue = answer.json().issue as { id: string };
    if (Object.keys(change).length > 0) {
      const changed = await request(`${ws}/issues/${issue.id}`, {
        method: 'PATCH',
        actor: owner,
        payload: change,
      });
      expect(changed.statusCode).toBe(200);
    }
    return issue;
  };
  return { owner, workspace, project, ws, settings, file };
}

async function cyclesOn(projectId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({
      id: cycles.id,
      name: cycles.name,
      startsOn: cycles.startsOn,
      endsOn: cycles.endsOn,
      createdBy: cycles.createdBy,
      timeZone: cycles.timeZone,
    })
    .from(cycles)
    .where(eq(cycles.projectId, projectId))
    .orderBy(asc(cycles.startsOn));
}

/** When the board's automatic cycles were turned on, as stored. */
async function onSince(projectId: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select({ since: projects.cyclesAutoSince })
    .from(projects)
    .where(eq(projects.id, projectId));
  return row?.since ?? null;
}

async function cycleOf(issueId: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select({ cycleId: issues.cycleId })
    .from(issues)
    .where(eq(issues.id, issueId));
  return row?.cycleId ?? null;
}

describe('automatic cycles', () => {
  test('turned on, the current cycle and those ahead are planned at once, as Robis’s own', async () => {
    const { owner, workspace, project, ws, settings } = await board();
    const set = await settings(owner, {
      cycleWeeks: 2,
      cycleStartsOn: today(),
      cyclesAhead: 2,
      cycleTimeZone: 'UTC',
    });
    expect(set.statusCode).toBe(200);
    expect(set.json().project).toMatchObject({
      cycleWeeks: 2,
      cycleCooldownDays: 0,
      cycleStartsOn: today(),
      cyclesAhead: 2,
      cycleAutoRollover: true,
      cycleTimeZone: 'UTC',
    });

    const made = await cyclesOn(project.id);
    expect(made.map(({ name, startsOn, endsOn }) => ({ name, startsOn, endsOn }))).toEqual([
      { name: 'Cycle 1', startsOn: today(), endsOn: shiftDay(today(), 13) },
      { name: 'Cycle 2', startsOn: shiftDay(today(), 14), endsOn: shiftDay(today(), 27) },
      { name: 'Cycle 3', startsOn: shiftDay(today(), 28), endsOn: shiftDay(today(), 41) },
    ]);
    expect(made.every((cycle) => cycle.createdBy === null && cycle.timeZone === 'UTC')).toBe(true);

    // The board's list shows the settings, and its cycles list them.
    const listed = (await request(`${ws}/projects`, { actor: owner })).json().projects as {
      id: string;
      cycleWeeks: number | null;
    }[];
    expect(listed.find((p) => p.id === project.id)?.cycleWeeks).toBe(2);
    const shown = (await request(`${ws}/projects/${project.id}/cycles`, { actor: owner })).json();
    expect(shown.cycles).toHaveLength(3);

    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({
        type: auditEvents.eventType,
        actorKind: auditEvents.actorKind,
        actorId: auditEvents.actorId,
        payload: auditEvents.payload,
      })
      .from(auditEvents)
      .where(and(eq(auditEvents.workspaceId, workspace.id), eq(auditEvents.entityId, project.id)));
    const created = trail.filter((row) => row.type === 'cycle.created');
    expect(created).toHaveLength(3);
    for (const row of created) {
      expect(row.actorKind).toBe('system');
      expect(row.actorId).toBeNull();
      expect(JSON.parse(row.payload).automatic).toBe(true);
    }
    const updated = trail.find((row) => row.type === 'project.updated');
    expect(updated?.actorId).toBe(owner.id);
    const recorded = JSON.parse(updated!.payload);
    expect(recorded.cyclesMade).toBe(3);
    expect([...recorded.fields].sort()).toEqual([
      'cycleStartsOn',
      'cycleTimeZone',
      'cycleWeeks',
      'cyclesAhead',
    ]);
  });

  test('with no first day given, they start on the first day no cycle covers', async () => {
    const { owner, project, ws, settings } = await board();
    const byHand = await request(`${ws}/projects/${project.id}/cycles`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Sprint', startsOn: today(), endsOn: shiftDay(today(), 4) },
    });
    expect(byHand.statusCode).toBe(201);
    const set = await settings(owner, { cycleWeeks: 1, cyclesAhead: 1, cycleTimeZone: 'UTC' });
    expect(set.json().project.cycleStartsOn).toBe(shiftDay(today(), 5));
    const all = await cyclesOn(project.id);
    // The Sprint is today's cycle, so one more is planned ahead of it.
    expect(all.map((cycle) => cycle.name)).toEqual(['Sprint', 'Cycle 2']);
    expect(all[1]!.startsOn).toBe(shiftDay(today(), 5));
  });

  test('the job run twice makes nothing new', async () => {
    const { owner, project, settings } = await board();
    await settings(owner, { cycleWeeks: 2, cycleStartsOn: today(), cycleTimeZone: 'UTC' });
    const { db } = await getHarness();
    expect(await runAutoCycles(db)).toBe(0);
    expect(await runAutoCycles(db)).toBe(0);
    expect(await cyclesOn(project.id)).toHaveLength(3);

    // A fortnight on, the first has ended: one more is made, and only once.
    const later = new Date(Date.now() + 14 * DAY_MS);
    expect(await runAutoCycles(db, later)).toBe(1);
    expect(await runAutoCycles(db, later)).toBe(0);
    const all = await cyclesOn(project.id);
    expect(all).toHaveLength(4);
    expect(all[3]).toMatchObject({ name: 'Cycle 4', startsOn: shiftDay(today(), 42) });
  });

  /** A hand-planned Sprint from `from` to `to` days from today, with one open issue in it. */
  async function sprintWithOpenIssue(
    ws: string,
    owner: Actor,
    projectId: string,
    file: (title: string, change?: Record<string, unknown>) => Promise<{ id: string }>,
    from: number,
    to: number,
  ) {
    const sprint = (
      await request(`${ws}/projects/${projectId}/cycles`, {
        method: 'POST',
        actor: owner,
        payload: {
          name: 'Sprint',
          startsOn: shiftDay(today(), from),
          endsOn: shiftDay(today(), to),
        },
      })
    ).json().cycle as { id: string };
    const open = await file('Still open', { cycleId: sprint.id });
    return { sprint, open };
  }

  test('an ended cycle’s open issues move on to the next; finished ones stay', async () => {
    const { owner, workspace, project, ws, settings, file } = await board();
    // The Sprint ends today, after automatic cycles are turned on.
    const { sprint, open } = await sprintWithOpenIssue(ws, owner, project.id, file, -6, 0);
    const done = await file('Finished', { cycleId: sprint.id, status: 'DONE' });

    await settings(owner, {
      cycleWeeks: 1,
      cycleStartsOn: shiftDay(today(), 1),
      cycleTimeZone: 'UTC',
    });
    const all = await cyclesOn(project.id);
    // The Sprint is today's cycle: two are planned ahead of it.
    expect(all.map((cycle) => cycle.name)).toEqual(['Sprint', 'Cycle 2', 'Cycle 3']);
    const next = all[1]!;
    expect(next.startsOn).toBe(shiftDay(today(), 1));

    const { db, ownerDb } = await getHarness();
    // Not yet over: nothing moves.
    expect(await runAutoCycles(db)).toBe(0);
    expect(await cycleOf(open.id)).toBe(sprint.id);

    const tomorrow = new Date(Date.now() + DAY_MS);
    expect(await runAutoCycles(db, tomorrow)).toBe(1);
    expect(await cycleOf(open.id)).toBe(next.id);
    expect(await cycleOf(done.id)).toBe(sprint.id);
    // Again: nothing left to move, nothing made.
    expect(await runAutoCycles(db, tomorrow)).toBe(0);
    expect(await cycleOf(open.id)).toBe(next.id);

    // Put in the Sprint by its owner, then moved on by Robis.
    const edits = await ownerDb
      .select({
        actorKind: auditEvents.actorKind,
        actorId: auditEvents.actorId,
        payload: auditEvents.payload,
      })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.entityId, open.id),
          eq(auditEvents.eventType, 'issue.updated'),
        ),
      )
      .orderBy(asc(auditEvents.seq));
    const last = edits.at(-1)!;
    expect({ actorKind: last.actorKind, actorId: last.actorId }).toEqual({
      actorKind: 'system',
      actorId: null,
    });
    expect(JSON.parse(last.payload).fields).toEqual(['cycleId']);
  });

  test('a cycle that ended before automatic cycles were turned on keeps its issues', async () => {
    const { owner, project, ws, settings, file } = await board();
    const { sprint, open } = await sprintWithOpenIssue(ws, owner, project.id, file, -7, -1);
    await settings(owner, { cycleWeeks: 1, cycleStartsOn: today(), cycleTimeZone: 'UTC' });
    expect(await cyclesOn(project.id)).toHaveLength(4);

    const { db } = await getHarness();
    expect(await runAutoCycles(db)).toBe(0);
    expect(await runAutoCycles(db, new Date(Date.now() + DAY_MS))).toBe(0);
    expect(await cycleOf(open.id)).toBe(sprint.id);
  });

  test('with moving work on turned off, an ended cycle keeps its open issues', async () => {
    const { owner, project, ws, settings, file } = await board();
    const { sprint, open } = await sprintWithOpenIssue(ws, owner, project.id, file, -6, 0);
    await settings(owner, {
      cycleWeeks: 1,
      cycleStartsOn: shiftDay(today(), 1),
      cycleAutoRollover: false,
      cycleTimeZone: 'UTC',
    });
    expect(await cyclesOn(project.id)).toHaveLength(3);
    const { db } = await getHarness();
    // Tomorrow one more is planned ahead, but the Sprint's open issue stays.
    await runAutoCycles(db, new Date(Date.now() + DAY_MS));
    expect(await cycleOf(open.id)).toBe(sprint.id);
    expect(await cyclesOn(project.id)).toHaveLength(4);
  });

  test('off, nothing is made; turned off, what was made stays and no more come', async () => {
    const { owner, project, settings } = await board();
    const { db } = await getHarness();
    expect(await runAutoCycles(db)).toBe(0);
    expect(await cyclesOn(project.id)).toHaveLength(0);

    // Settings changed while off make nothing either.
    expect((await settings(owner, { cyclesAhead: 4 })).statusCode).toBe(200);
    expect(await cyclesOn(project.id)).toHaveLength(0);

    await settings(owner, { cycleWeeks: 1, cycleStartsOn: today(), cycleTimeZone: 'UTC' });
    expect(await cyclesOn(project.id)).toHaveLength(5);
    expect(await onSince(project.id)).toBeInstanceOf(Date);
    const off = await settings(owner, { cycleWeeks: null });
    expect(off.json().project.cycleWeeks).toBeNull();
    // Off forgets when they were on, so turning them on again starts afresh.
    expect(await onSince(project.id)).toBeNull();
    expect(await runAutoCycles(db, new Date(Date.now() + 21 * DAY_MS))).toBe(0);
    expect(await cyclesOn(project.id)).toHaveLength(5);
  });

  test('settings out of range are refused', async () => {
    const { owner, settings } = await board();
    expect((await settings(owner, { cycleWeeks: 9 })).statusCode).toBe(400);
    expect((await settings(owner, { cyclesAhead: 0 })).statusCode).toBe(400);
    expect((await settings(owner, { cycleCooldownDays: 15 })).statusCode).toBe(400);
    expect((await settings(owner, { cycleTimeZone: 'Nowhere/Here' })).statusCode).toBe(400);
  });

  test('a guest may not turn them on', async () => {
    const { owner, workspace, project, settings } = await board();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    const tried = await settings(guest, { cycleWeeks: 2, cycleStartsOn: today() });
    expect(tried.statusCode).toBe(403);
    expect(await cyclesOn(project.id)).toHaveLength(0);
  });
});
