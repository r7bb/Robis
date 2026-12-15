import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { clockIn, draftWeeklyUpdates, isDraftingTime } from '@robis/api/update-drafts-workflow';
import {
  agentRuns,
  notifications,
  projectUpdateDrafts,
  projectUpdates,
  workflows,
  workspaceMembers,
} from '@robis/database';
import { and, eq } from 'drizzle-orm';
import {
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
 * The weekly update workflow (slice 5), an extension of the weekly status
 * drafts: on Friday afternoons on its own clock its agent drafts each
 * board's week for the person an admin named to approve that board, tells
 * them, and nothing is posted until they post it, as them, with the agent
 * named as the update's delegate.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;

/** The coming Friday at 15:30 UTC (today, if it is Friday before then): within the week's window. */
function nextFridayAfternoon(from = new Date()) {
  const days = (5 - from.getUTCDay() + 7) % 7;
  const friday = new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() + days, 15, 30),
  );
  return friday.getTime() < from.getTime() ? new Date(friday.getTime() + 7 * DAY_MS) : friday;
}

describe('its clock', () => {
  test('Friday from 15:00 on the workflow’s zone, not the server’s', () => {
    const at = (iso: string, zone: string) => isDraftingTime(clockIn(new Date(iso), zone));
    expect(at('2026-12-18T15:30:00Z', 'UTC')).toBe(true);
    expect(at('2026-12-18T14:59:00Z', 'UTC')).toBe(false);
    expect(at('2026-12-17T16:00:00Z', 'UTC')).toBe(false);
    // 15:30 in London is still Friday afternoon there; in Auckland it is Saturday.
    expect(at('2026-12-18T15:30:00Z', 'Europe/London')).toBe(true);
    expect(at('2026-12-18T15:30:00Z', 'Pacific/Auckland')).toBe(false);
    // 02:30 UTC Friday is 15:30 Friday in Auckland (summer time, UTC+13).
    expect(at('2026-12-18T02:30:00Z', 'Pacific/Auckland')).toBe(true);
    expect(clockIn(new Date('2026-12-18T02:30:00Z'), 'Pacific/Auckland').day).toBe('2026-12-18');
  });
});

async function setUp() {
  const owner = await createActor('Owner');
  const sam = await createActor('Sam');
  const mia = await createActor('Mia');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, sam, 'MEMBER');
  await addMember(owner, workspace.id, mia, 'MEMBER');
  const project = await createProject(owner, workspace.id);
  const quietBoard = await createProject(owner, workspace.id, 'Quiet');
  const ws = `/workspaces/${workspace.id}`;
  const turnOn = async (zone = 'UTC') => {
    const answer = await request(`${ws}/workflows/weekly_update`, {
      method: 'PATCH',
      actor: owner,
      payload: { enabled: true, zone },
    });
    expect(answer.statusCode).toBe(200);
    expect(answer.json().workflow.zone).toBe(zone);
    return answer.json().workflow.agent.id as string;
  };
  const approve = (projectId: string, userId: string) =>
    request(`${ws}/workflows/approvers/${projectId}`, {
      method: 'PUT',
      actor: owner,
      payload: { userId },
    });
  // Something happened this week on the main board.
  await request(`${ws}/projects/${project.id}/issues`, {
    method: 'POST',
    actor: owner,
    payload: { title: 'Ship the login page' },
  });
  return { owner, sam, mia, workspace, project, quietBoard, ws, turnOn, approve };
}

describe('Friday afternoon', () => {
  test('drafts each board with an approver and a week, for them, once', async () => {
    const setup = await setUp();
    const agentId = await setup.turnOn();
    await setup.approve(setup.project.id, setup.mia.id);
    const { ownerDb } = await getHarness();
    const db = (await getHarness()).db;
    const friday = nextFridayAfternoon();

    expect(await draftWeeklyUpdates(db, friday)).toBe(1);
    const drafts = await ownerDb
      .select()
      .from(projectUpdateDrafts)
      .where(eq(projectUpdateDrafts.workspaceId, setup.workspace.id));
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      projectId: setup.project.id,
      agentId,
      approverId: setup.mia.id,
      preparedBy: null,
      status: 'pending',
    });
    const [told] = await ownerDb
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, setup.mia.id), eq(notifications.kind, 'update_draft')));
    expect(told).toMatchObject({ actorId: agentId, entityId: setup.project.id });

    const runs = await ownerDb.select().from(agentRuns).where(eq(agentRuns.agentId, agentId));
    expect(runs.map((run) => run.source)).toEqual(['workflow:weekly_update']);
    // Once a week: the next hour's look finds the week done.
    expect(await draftWeeklyUpdates(db, new Date(friday.getTime() + 3_600_000))).toBe(0);
  });

  test('nothing on another day, or while the workflow is paused', async () => {
    const setup = await setUp();
    await setup.turnOn();
    await setup.approve(setup.project.id, setup.mia.id);
    const { db } = await getHarness();
    const friday = nextFridayAfternoon();
    expect(await draftWeeklyUpdates(db, new Date(friday.getTime() - DAY_MS))).toBe(0);
    await request(`${setup.ws}/workflows/weekly_update`, {
      method: 'PATCH',
      actor: setup.owner,
      payload: { paused: true },
    });
    expect(await draftWeeklyUpdates(db, friday)).toBe(0);
  });

  test('only the weekly update keeps a zone, and only a real one', async () => {
    const setup = await setUp();
    const change = (key: string, zone: string) =>
      request(`${setup.ws}/workflows/${key}`, {
        method: 'PATCH',
        actor: setup.owner,
        payload: { zone },
      });
    expect((await change('triage', 'Europe/London')).statusCode).toBe(400);
    expect((await change('weekly_update', 'Mars/Olympus')).statusCode).toBe(400);
    expect((await change('weekly_update', 'Europe/London')).json().workflow.zone).toBe(
      'Europe/London',
    );
  });
});

describe('posting it', () => {
  async function drafted() {
    const setup = await setUp();
    const agentId = await setup.turnOn();
    await setup.approve(setup.project.id, setup.mia.id);
    const { db, ownerDb } = await getHarness();
    await draftWeeklyUpdates(db, nextFridayAfternoon());
    const [draft] = await ownerDb
      .select({ id: projectUpdateDrafts.id })
      .from(projectUpdateDrafts)
      .where(eq(projectUpdateDrafts.projectId, setup.project.id));
    const current = (actor: typeof setup.owner) =>
      request(`${setup.ws}/projects/${setup.project.id}/update-draft`, { actor });
    const post = (actor: typeof setup.owner) =>
      request(`${setup.ws}/update-drafts/${draft!.id}/approve`, {
        method: 'POST',
        actor,
        payload: { health: 'on_track', body: 'A good week.' },
      });
    return { ...setup, agentId, draftId: draft!.id, current, post };
  }

  test('only its approver posts it, as them, with the agent as delegate', async () => {
    const { sam, mia, agentId, current, post, ws, project } = await drafted();
    const seen = (await current(sam)).json().draft;
    expect(seen).toMatchObject({
      agentName: 'Weekly update workflow',
      approverName: 'Mia',
      canPost: false,
    });
    const refused = await post(sam);
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error).toBe('not_your_draft');

    expect((await current(mia)).json().draft.canPost).toBe(true);
    const posted = await post(mia);
    expect(posted.statusCode).toBe(201);
    expect(posted.json().update).toMatchObject({
      authorName: 'Mia',
      draftedByName: 'Weekly update workflow',
    });
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select()
      .from(projectUpdates)
      .where(eq(projectUpdates.projectId, project.id));
    expect(row).toMatchObject({ authorId: mia.id, delegateId: agentId });
    const listed = (await request(`${ws}/projects/${project.id}/updates`, { actor: sam })).json();
    expect(listed.updates[0]).toMatchObject({
      approvedByName: 'Mia',
      draftedByName: 'Weekly update workflow',
    });
  });

  test('an approver who is no longer able to leaves it to anyone who may write updates', async () => {
    const { sam, mia, workspace, current, post } = await drafted();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(workspaceMembers)
      .set({ role: 'GUEST' })
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, mia.id)),
      );
    expect((await current(sam)).json().draft.canPost).toBe(true);
    expect((await post(sam)).statusCode).toBe(201);
  });

  test('a board without an approver gets no workflow draft', async () => {
    const setup = await setUp();
    await setup.turnOn();
    const { db, ownerDb } = await getHarness();
    expect(await draftWeeklyUpdates(db, nextFridayAfternoon())).toBe(0);
    expect(
      await ownerDb
        .select()
        .from(projectUpdateDrafts)
        .where(eq(projectUpdateDrafts.workspaceId, setup.workspace.id)),
    ).toEqual([]);
    const [row] = await ownerDb
      .select({ agentId: workflows.agentId })
      .from(workflows)
      .where(eq(workflows.workspaceId, setup.workspace.id));
    expect(row?.agentId).toBeTruthy();
  });
});
