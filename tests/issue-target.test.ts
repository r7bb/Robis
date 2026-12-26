import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { issues, workspaces } from '@robis/database';
import { notificationLine } from '@robis/mailer';
import { runIssueTargetScan } from '@robis/worker/issue-target';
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
 * Past target: once an open issue passes the time its priority allows, its
 * assignee hears once for that priority. A new priority starts afresh; no
 * target, done work, unassigned work and a demo workspace tell nobody.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Item = { kind: string; payload: { issueId?: string; issueKey?: string; issueTitle?: string } };

const NOW = new Date('2026-12-10T12:00:00Z');
/** Five hours before NOW: past a four-hour target, inside a day's. */
const FIVE_HOURS_AGO = new Date('2026-12-10T07:00:00Z');

const targetNotices = async (actor: Actor) =>
  ((await request('/notifications', { actor })).json().notifications as Item[]).filter(
    (item) => item.kind === 'issue_target',
  );

const scan = async (now = NOW) => runIssueTargetScan((await getHarness()).workerDb, now);

async function team(targets: Record<string, number> = { URGENT: 4, HIGH: 24 }) {
  const ana = await createActor('Ana');
  const bo = await createActor('Bo');
  const workspace = await createWorkspace(ana);
  await addMember(ana, workspace.id, bo, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  await request(`${ws}/resolve-targets`, { method: 'PUT', actor: ana, payload: { targets } });
  const web = await createProject(ana, workspace.id, 'Web');
  const file = async (body: Record<string, unknown>) => {
    const made = (
      await request(`${ws}/projects/${web.id}/issues`, {
        method: 'POST',
        actor: ana,
        payload: { title: 'Checkout times out', ...body },
      })
    ).json().issue as { id: string; key: string };
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(issues)
      .set({ prioritySince: FIVE_HOURS_AGO })
      .where(eq(issues.id, made.id));
    return made;
  };
  return { ana, bo, workspace, ws, file };
}

describe('past target', () => {
  test('the assignee hears once, with the key and title', async () => {
    const { bo, file } = await team();
    const late = await file({ priority: 'URGENT', assigneeId: bo.id });
    await scan();
    await scan();
    const notices = await targetNotices(bo);
    expect(notices).toHaveLength(1);
    expect(notices[0]?.payload.issueId).toBe(late.id);
    expect(notices[0]?.payload.issueTitle).toBe('Checkout times out');
    expect(
      notificationLine({ kind: 'issue_target', actor: null, link: 'x', ...notices[0]!.payload }),
    ).toContain('is past its target');
  });

  test('not before the time is up, nor for a priority with no target', async () => {
    const { bo, file } = await team();
    await file({ priority: 'HIGH', assigneeId: bo.id });
    await file({ priority: 'LOW', assigneeId: bo.id });
    await file({ priority: 'NONE', assigneeId: bo.id });
    await scan();
    expect(await targetNotices(bo)).toEqual([]);
  });

  test('done work, unassigned work and a demo workspace tell nobody', async () => {
    const { ana, bo, workspace, ws, file } = await team();
    const done = await file({ priority: 'URGENT', assigneeId: bo.id });
    await request(`${ws}/issues/${done.id}`, {
      method: 'PATCH',
      actor: ana,
      payload: { status: 'DONE' },
    });
    await file({ priority: 'URGENT' });
    await scan();
    expect(await targetNotices(bo)).toEqual([]);
    expect(await targetNotices(ana)).toEqual([]);

    await file({ priority: 'URGENT', assigneeId: bo.id });
    const { ownerDb } = await getHarness();
    await ownerDb.update(workspaces).set({ demo: true }).where(eq(workspaces.id, workspace.id));
    await scan();
    expect(await targetNotices(bo)).toEqual([]);
  });

  test('a new priority starts afresh, and is told again once it too is past', async () => {
    const { ana, bo, ws, file } = await team();
    const issue = await file({ priority: 'URGENT', assigneeId: bo.id });
    await scan();
    expect(await targetNotices(bo)).toHaveLength(1);

    await request(`${ws}/issues/${issue.id}`, {
      method: 'PATCH',
      actor: ana,
      payload: { priority: 'HIGH' },
    });
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ since: issues.prioritySince })
      .from(issues)
      .where(eq(issues.id, issue.id));
    // Just set: a day is not up yet.
    await scan(new Date(row!.since.getTime() + 60 * 60 * 1000));
    expect(await targetNotices(bo)).toHaveLength(1);
    await scan(new Date(row!.since.getTime() + 25 * 60 * 60 * 1000));
    expect(await targetNotices(bo)).toHaveLength(2);
  });
});
