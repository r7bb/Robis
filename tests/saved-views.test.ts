import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents } from '@robis/database';
import { eq } from 'drizzle-orm';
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
 * Board filters and saved views (C1): the issue list narrows by priority and
 * label as well as status and assignee, and a filter can be kept by name,
 * shared with the workspace, every change audited.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function setUp() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const base = `/workspaces/${workspace.id}`;
  const views = `${base}/projects/${project.id}/views`;
  const file = async (title: string, priority = 'MEDIUM') =>
    (
      await request(`${base}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title, priority },
      })
    ).json().issue;
  const save = (name: string, filter: object, actor = owner) =>
    request(views, { method: 'POST', actor, payload: { name, filter } });
  return { owner, workspace, project, base, views, file, save };
}

describe('the issue list', () => {
  test('narrows by priority and by label, scoped to the workspace', async () => {
    const { owner, project, base, file } = await setUp();
    const urgent = await file('On fire', 'URGENT');
    const labelled = await file('Tagged', 'LOW');
    await file('Plain', 'LOW');
    const bug = (
      await request(`${base}/labels`, {
        method: 'POST',
        actor: owner,
        payload: { name: 'Bug', colour: 'rose' },
      })
    ).json().label;
    await request(`${base}/issues/${labelled.id}/labels`, {
      method: 'PUT',
      actor: owner,
      payload: { labelIds: [bug.id] },
    });

    const list = async (query: string) =>
      (await request(`${base}/projects/${project.id}/issues?${query}`, { actor: owner }))
        .json()
        .issues.map((i: { id: string }) => i.id);
    expect(await list('priority=URGENT')).toEqual([urgent.id]);
    expect(await list(`labelId=${bug.id}`)).toEqual([labelled.id]);
    expect(await list(`labelId=${bug.id}&priority=URGENT`)).toEqual([]);
  });

  test('narrows to the issues given to nobody, and a view can keep that', async () => {
    const { owner, project, base, file, save } = await setUp();
    const nobodys = await file('Nobody has it', 'LOW');
    const mine = await file('Mine', 'LOW');
    await request(`${base}/issues/${mine.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { assigneeId: owner.id },
    });
    const list = async (query: string) =>
      (await request(`${base}/projects/${project.id}/issues?${query}`, { actor: owner }))
        .json()
        .issues.map((i: { id: string }) => i.id);
    expect(await list('assigneeId=none')).toEqual([nobodys.id]);
    expect(await list(`assigneeId=${owner.id}`)).toEqual([mine.id]);
    expect((await save('Unassigned', { assigneeId: 'none' })).statusCode).toBe(201);
    // Not a person and not none: refused, not read as nobody.
    const bad = await request(`${base}/projects/${project.id}/issues?assigneeId=someone`, {
      actor: owner,
    });
    expect(bad.statusCode).toBe(400);
  });

  test('narrows to the issues with no label at all, and a view can keep that', async () => {
    const { owner, project, base, file, save } = await setUp();
    const bare = await file('No label yet', 'LOW');
    const tagged = await file('Tagged', 'LOW');
    const bug = (
      await request(`${base}/labels`, {
        method: 'POST',
        actor: owner,
        payload: { name: 'Bug', colour: 'rose' },
      })
    ).json().label;
    await request(`${base}/issues/${tagged.id}/labels`, {
      method: 'PUT',
      actor: owner,
      payload: { labelIds: [bug.id] },
    });
    const list = async (query: string) =>
      (await request(`${base}/projects/${project.id}/issues?${query}`, { actor: owner }))
        .json()
        .issues.map((i: { id: string }) => i.id);
    expect(await list('labelId=none')).toEqual([bare.id]);
    expect(await list('labelId=none&priority=URGENT')).toEqual([]);
    const kept = await save('Unlabelled', { labelId: 'none' });
    expect(kept.statusCode).toBe(201);
    expect(kept.json().view.filter).toEqual({ labelId: 'none' });
    // Not a label and not none: refused, not read as no label.
    const bad = await request(`${base}/projects/${project.id}/issues?labelId=something`, {
      actor: owner,
    });
    expect(bad.statusCode).toBe(400);
  });
});

describe('saved views', () => {
  test('keep a filter by name, listed by name for everyone in the workspace', async () => {
    const { owner, workspace, views, save } = await setUp();
    const made = await save('Urgent work', { priority: 'URGENT', status: 'IN_PROGRESS' });
    expect(made.statusCode).toBe(201);
    expect(made.json().view.filter).toEqual({ priority: 'URGENT', status: 'IN_PROGRESS' });
    await save('All low', { priority: 'LOW' });

    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    const listed = (await request(views, { actor: guest })).json().views;
    expect(listed.map((v: { name: string }) => v.name)).toEqual(['All low', 'Urgent work']);
  });

  test('names are unique in a project, whatever their case, and so are filters', async () => {
    const { save } = await setUp();
    await save('Mine', { priority: 'HIGH' });
    const again = await save('MINE', { priority: 'LOW' });
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('view_exists');
    const twin = await save('Same issues', { priority: 'HIGH' });
    expect(twin.statusCode).toBe(409);
    expect(twin.json().message).toContain('Mine');
  });

  test('keep every kind of filter, not only status, priority, person and label', async () => {
    const { save } = await setUp();
    const stuck = await save('Stalled', { stuck: 'yes' });
    expect(stuck.statusCode).toBe(201);
    expect(stuck.json().view.filter).toEqual({ stuck: 'yes' });
    const late = await save('Late and waiting', { due: 'overdue', blocked: 'yes' });
    expect(late.statusCode).toBe(201);
    expect(late.json().view.filter).toEqual({ due: 'overdue', blocked: 'yes' });
    // Different filters are different views, whichever fields they use.
    expect((await save('No cycle', { cycleId: 'none' })).statusCode).toBe(201);
    expect((await save('Over estimate', { estimate: 'over' })).statusCode).toBe(201);
    const twin = await save('Stalled again', { stuck: 'yes' });
    expect(twin.statusCode).toBe(409);
    expect(twin.json().message).toContain('Stalled');
  });

  test('keep the layout too, with only what its view uses, and tell views apart by it', async () => {
    const { save, views, owner } = await setUp();
    const table = await save('Done by person', { status: 'DONE' });
    expect(table.statusCode).toBe(201);
    expect(table.json().view.layout).toEqual({});

    const grouped = await request(views, {
      method: 'POST',
      actor: owner,
      payload: {
        name: 'Done, as a table',
        filter: { status: 'DONE' },
        // The timeline's rows mean nothing on a table, and by hand is the default: both dropped.
        layout: {
          view: 'table',
          grouped: 'assignee',
          by: 'due',
          dir: 'asc',
          group: 'status',
          sort: 'manual',
        },
      },
    });
    expect(grouped.statusCode).toBe(201);
    expect(grouped.json().view.layout).toEqual({
      view: 'table',
      by: 'due',
      dir: 'asc',
      grouped: 'assignee',
    });

    // No filter, but a layout: a view of its own.
    const timeline = await request(views, {
      method: 'POST',
      actor: owner,
      payload: {
        name: 'Timeline by status',
        filter: {},
        layout: { view: 'timeline', group: 'status' },
      },
    });
    expect(timeline.statusCode).toBe(201);

    const twin = await request(views, {
      method: 'POST',
      actor: owner,
      payload: {
        name: 'Same again',
        filter: { status: 'DONE' },
        layout: { view: 'table', grouped: 'assignee', by: 'due', dir: 'asc' },
      },
    });
    expect(twin.statusCode).toBe(409);
    expect(twin.json().message).toContain('Done, as a table');

    const listed = (await request(views, { actor: owner })).json().views;
    expect(listed.find((v: { name: string }) => v.name === 'Timeline by status').layout).toEqual({
      view: 'timeline',
      group: 'status',
    });
    const bad = await request(views, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Odd', filter: {}, layout: { view: 'calendar' } },
    });
    expect(bad.statusCode).toBe(400);
  });

  test('an empty filter is the board itself, and is not saved', async () => {
    const { save } = await setUp();
    expect((await save('Everything', {})).statusCode).toBe(400);
  });

  test('refuse a filter naming another workspace’s label or person', async () => {
    const { save } = await setUp();
    const stranger = await createActor('Stranger');
    const elsewhere = await createWorkspace(stranger);
    const theirs = (
      await request(`/workspaces/${elsewhere.id}/labels`, {
        method: 'POST',
        actor: stranger,
        payload: { name: 'Theirs', colour: 'sky' },
      })
    ).json().label;
    expect((await save('Probe', { labelId: theirs.id })).json().error).toBe('bad_filter');
    expect((await save('Probe', { assigneeId: stranger.id })).json().error).toBe('bad_filter');
    // A cycle or release must be this board's, so ids from elsewhere are refused too.
    const strangerProject = await createProject(stranger, elsewhere.id);
    const cycle = (
      await request(`/workspaces/${elsewhere.id}/projects/${strangerProject.id}/cycles`, {
        method: 'POST',
        actor: stranger,
        payload: { name: 'Theirs', startsOn: '2026-12-01', endsOn: '2026-12-14' },
      })
    ).json().cycle;
    expect(cycle?.id).toBeDefined();
    expect((await save('Probe', { cycleId: cycle.id })).json().error).toBe('bad_filter');
    const release = (
      await request(`/workspaces/${elsewhere.id}/releases`, {
        method: 'POST',
        actor: stranger,
        payload: { name: 'Theirs' },
      })
    ).json().release;
    expect(release?.id).toBeDefined();
    expect((await save('Probe', { releaseId: release.id })).json().error).toBe('bad_filter');
    expect((await save('Bad', { priority: 'SOMEDAY' })).statusCode).toBe(400);
  });

  test('are renamed, audited, a name in use refused, and another workspace sees a 404', async () => {
    const { owner, workspace, base, save } = await setUp();
    const view = (await save('Urgnet work', { priority: 'URGENT' })).json().view;
    await save('Low', { priority: 'LOW' });
    const rename = (name: string, actor = owner, at = base) =>
      request(`${at}/views/${view.id}`, { method: 'PATCH', actor, payload: { name } });

    const done = await rename('  Urgent work ');
    expect(done.statusCode).toBe(200);
    expect(done.json().view).toMatchObject({ name: 'Urgent work', filter: { priority: 'URGENT' } });
    expect((await rename('Urgent work')).statusCode).toBe(200);
    const taken = await rename('LOW');
    expect(taken.statusCode).toBe(409);
    expect(taken.json().error).toBe('view_exists');
    expect((await rename('   ')).statusCode).toBe(400);

    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await rename('Mine now', guest)).statusCode).toBe(403);
    const stranger = await createActor('Stranger');
    const elsewhere = await createWorkspace(stranger);
    expect((await rename('Probe', stranger, `/workspaces/${elsewhere.id}`)).statusCode).toBe(404);

    const { ownerDb } = await getHarness();
    const audits = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.eventType, 'saved_view.renamed'));
    expect(audits).toHaveLength(1);
    expect(JSON.parse(audits[0]?.payload ?? '{}')).toMatchObject({
      from: 'Urgnet work',
      to: 'Urgent work',
    });
  });

  test('a guest may read them but not make or delete one', async () => {
    const { owner, workspace, base, save } = await setUp();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await save('Nope', { status: 'DONE' }, guest)).statusCode).toBe(403);
    const view = (await save('Kept', { status: 'DONE' })).json().view;
    const del = await request(`${base}/views/${view.id}`, { method: 'DELETE', actor: guest });
    expect(del.statusCode).toBe(403);
  });

  test('are deleted once, audited both ways, and another workspace sees a 404', async () => {
    const { owner, workspace, base, views, save } = await setUp();
    const view = (await save('Short lived', { status: 'TODO' })).json().view;

    const stranger = await createActor('Stranger');
    const elsewhere = await createWorkspace(stranger);
    const probe = await request(`/workspaces/${elsewhere.id}/views/${view.id}`, {
      method: 'DELETE',
      actor: stranger,
    });
    expect(probe.statusCode).toBe(404);

    const del = await request(`${base}/views/${view.id}`, { method: 'DELETE', actor: owner });
    expect(del.statusCode).toBe(204);
    const twice = await request(`${base}/views/${view.id}`, { method: 'DELETE', actor: owner });
    expect(twice.statusCode).toBe(404);
    expect((await request(views, { actor: owner })).json().views).toEqual([]);

    const { ownerDb } = await getHarness();
    const events = await ownerDb
      .select({ type: auditEvents.eventType })
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, workspace.id));
    const types = events.map((e) => e.type);
    expect(types).toContain('saved_view.created');
    expect(types).toContain('saved_view.deleted');
  });
});
