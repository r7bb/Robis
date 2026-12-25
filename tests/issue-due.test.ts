import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { users, workspaces } from '@robis/database';
import { notificationLine } from '@robis/mailer';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
import { runIssueDueScan } from '@robis/worker/issue-due';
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
 * An issue due tomorrow: from nine in the morning on its assignee's own
 * clock, the assignee hears once for that day. Done or cancelled work,
 * unassigned work, work due another day and a demo workspace's made-up
 * work tell nobody; an issue moved to a later day is told again.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Item = {
  kind: string;
  workspaceId: string | null;
  actorName: string | null;
  payload: { issueId?: string; issueKey?: string; issueTitle?: string; dueOn?: string };
};

const dueNotices = async (actor: Actor) =>
  ((await request('/notifications', { actor })).json().notifications as Item[]).filter(
    (item) => item.kind === 'issue_due',
  );

async function team() {
  const ana = await createActor('Ana');
  const bo = await createActor('Bo');
  const workspace = await createWorkspace(ana);
  await addMember(ana, workspace.id, bo, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const web = await createProject(ana, workspace.id, 'Web');
  const file = async (body: Record<string, unknown>) =>
    (
      await request(`${ws}/projects/${web.id}/issues`, {
        method: 'POST',
        actor: ana,
        payload: { title: 'Ship the banner', ...body },
      })
    ).json().issue as { id: string; key: string };
  return { ana, bo, workspace, ws, file };
}

const scan = async (now: Date) => runIssueDueScan((await getHarness()).workerDb, now);
const TEN_UTC = new Date('2026-11-24T10:00:00Z');

describe('telling an assignee their issue is due tomorrow', () => {
  test('the assignee hears once, with the issue named and linked', async () => {
    const { bo, workspace, file } = await team();
    const issue = await file({ assigneeId: bo.id, dueOn: '2026-11-25' });

    await scan(TEN_UTC);
    await scan(new Date('2026-11-24T11:00:00Z'));
    const notices = await dueNotices(bo);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({
      workspaceId: workspace.id,
      actorName: null,
      payload: { issueId: issue.id, issueKey: issue.key, issueTitle: 'Ship the banner' },
    });
    expect(
      notificationLine({ kind: 'issue_due', actor: null, link: 'x', ...notices[0]!.payload }),
    ).toBe(`${issue.key} is due tomorrow: Ship the banner`);
    expect(notificationHref(notices[0]!)).toBe(`/workspaces/${workspace.id}/issues/${issue.id}`);
    // Said as it is read: tomorrow the evening before, today on the day, past after.
    expect(notices[0]!.payload.dueOn).toBe('2026-11-25');
    expect(describeNotification(notices[0]!, '2026-11-24').actor).toBe('Due tomorrow:');
    expect(describeNotification(notices[0]!, '2026-11-25').actor).toBe('Due today:');
    expect(describeNotification(notices[0]!, '2026-11-27').actor).toBe('Was due:');
  });

  test('not before nine on the assignee’s clock: their shared time zone decides', async () => {
    const { bo, file } = await team();
    await file({ assigneeId: bo.id, dueOn: '2026-11-25' });
    const { ownerDb } = await getHarness();
    // Ten in the morning in London is two in the morning in Los Angeles.
    await ownerDb
      .update(users)
      .set({ localTimeZone: 'America/Los_Angeles' })
      .where(eq(users.id, bo.id));
    await scan(TEN_UTC);
    expect(await dueNotices(bo)).toEqual([]);
    await scan(new Date('2026-11-24T18:00:00Z'));
    expect(await dueNotices(bo)).toHaveLength(1);
  });

  test('done, cancelled, unassigned or due another day: nobody is told', async () => {
    const { ana, bo, file } = await team();
    await file({ assigneeId: bo.id, dueOn: '2026-11-25', status: 'DONE' });
    await file({ assigneeId: bo.id, dueOn: '2026-11-25', status: 'CANCELED' });
    await file({ dueOn: '2026-11-25' });
    await file({ assigneeId: bo.id, dueOn: '2026-11-27' });
    await scan(TEN_UTC);
    expect(await dueNotices(bo)).toEqual([]);
    expect(await dueNotices(ana)).toEqual([]);
  });

  test('work in a demo workspace is made up, so nobody is told it is due', async () => {
    const { bo, workspace, file } = await team();
    await file({ assigneeId: bo.id, dueOn: '2026-11-25' });
    const { ownerDb } = await getHarness();
    await ownerDb.update(workspaces).set({ demo: true }).where(eq(workspaces.id, workspace.id));
    await scan(TEN_UTC);
    expect(await dueNotices(bo)).toEqual([]);
  });

  test('moved to a later day, it is told again the day before that', async () => {
    const { ana, bo, ws, file } = await team();
    const issue = await file({ assigneeId: bo.id, dueOn: '2026-11-25' });
    await scan(TEN_UTC);
    await request(`${ws}/issues/${issue.id}`, {
      method: 'PATCH',
      actor: ana,
      payload: { dueOn: '2026-11-26' },
    });
    await scan(new Date('2026-11-25T10:00:00Z'));
    expect(await dueNotices(bo)).toHaveLength(2);
  });
});
