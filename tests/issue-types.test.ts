import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents } from '@robis/database';
import { ISSUE_TYPES_MAX } from '@robis/shared';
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
 * Issue types: none until someone opens them, then Task, Bug and Feature;
 * made, renamed, ordered and archived by whoever may set boards' rules and
 * read by anyone in the workspace. An issue takes one or none, a board may
 * use only some, an archived one stays on its issues but cannot be picked,
 * a board's field may apply to only some, and a type's starting template
 * fills a new issue of that type.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Type = {
  id: string;
  name: string;
  icon: string;
  colour: string;
  description: string | null;
  position: number;
  archived: boolean;
  templateId: string | null;
  issues: number;
};
type Issue = {
  id: string;
  title: string;
  status: string;
  priority: string;
  description: string | null;
  typeId: string | null;
  labelIds: string[];
};

async function setUp() {
  // Each set-up its own person: several may share one test.
  const owner = await createActor();
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const file = (payload: object, projectId = project.id, actor: Actor = owner) =>
    request(`${ws}/projects/${projectId}/issues`, { method: 'POST', actor, payload });
  const filed = async (payload: object, projectId = project.id) => {
    const answer = await file(payload, projectId);
    expect(answer.statusCode).toBe(201);
    return answer.json<{ issue: Issue }>().issue;
  };
  const patch = (issueId: string, payload: object, actor: Actor = owner) =>
    request(`${ws}/issues/${issueId}`, { method: 'PATCH', actor, payload });
  const start = async (actor: Actor = owner, locale?: 'en' | 'es') => {
    const answer = await request(`${ws}/issue-types/start`, {
      method: 'POST',
      actor,
      payload: locale ? { locale } : {},
    });
    expect(answer.statusCode).toBe(200);
    return answer.json<{ types: Type[] }>().types;
  };
  const listed = async (actor: Actor = owner) =>
    (await request(`${ws}/issue-types`, { actor })).json<{ types: Type[] }>().types;
  const make = (payload: object, actor: Actor = owner) =>
    request(`${ws}/issue-types`, { method: 'POST', actor, payload });
  const change = (typeId: string, payload: object, actor: Actor = owner) =>
    request(`${ws}/issue-types/${typeId}`, { method: 'PATCH', actor, payload });
  const forBoard = (typeIds: string[], projectId = project.id) =>
    request(`${ws}/projects/${projectId}/issue-types`, {
      method: 'PUT',
      actor: owner,
      payload: { typeIds },
    });
  const titles = async (query: string) =>
    (await request(`${ws}/projects/${project.id}/issues?${query}`, { actor: owner }))
      .json<{
        issues: Issue[];
      }>()
      .issues.map((issue) => issue.title)
      .sort();
  return {
    owner,
    workspace,
    project,
    ws,
    file,
    filed,
    patch,
    start,
    listed,
    make,
    change,
    forBoard,
    titles,
  };
}

async function trailOf(workspaceId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ type: auditEvents.eventType, payload: auditEvents.payload })
    .from(auditEvents)
    .where(eq(auditEvents.workspaceId, workspaceId));
  return rows.map((row) => ({ type: row.type, payload: JSON.parse(row.payload) }));
}

const errorOf = (answer: { json: <T>() => T }) => answer.json<{ error: string }>().error;
const byName = (types: Type[], name: string) => types.find((type) => type.name === name)!;

describe('the workspace’s types', () => {
  test('none until opened, then the starting three once, and never forced on issues', async () => {
    const { owner, workspace, ws, filed, start, listed } = await setUp();
    const before = await filed({ title: 'Filed before types' });
    expect(await listed()).toEqual([]);

    const types = await start();
    expect(types.map((t) => [t.name, t.icon, t.position])).toEqual([
      ['Task', 'check', 0],
      ['Bug', 'bug', 1],
      ['Feature', 'sparkle', 2],
    ]);
    // Asked again, nothing changes.
    expect((await start()).map((t) => t.id)).toEqual(types.map((t) => t.id));
    expect(types.every((t) => t.issues === 0)).toBe(true);

    const still = (await request(`${ws}/issues/${before.id}`, { actor: owner })).json<{
      issue: Issue;
    }>().issue;
    expect(still.typeId).toBeNull();

    const started = (await trailOf(workspace.id)).filter((e) => e.type === 'issue_type.started');
    expect(started).toHaveLength(1);
  });

  test('started in Spanish when asked', async () => {
    const { start } = await setUp();
    expect((await start(undefined, 'es')).map((t) => t.name)).toEqual([
      'Tarea',
      'Error',
      'Función',
    ]);
  });

  test('made, renamed, ordered and archived, each recorded', async () => {
    const { workspace, ws, owner, start, listed, make, change } = await setUp();
    await start();
    const made = await make({ name: '  Spike ', icon: 'flask', colour: 'amber' });
    expect(made.statusCode).toBe(201);
    const spike = made.json<{ type: Type }>().type;
    expect(spike).toMatchObject({ name: 'Spike', icon: 'flask', colour: 'amber', position: 3 });

    // A name is the workspace’s once, whatever its case.
    const again = await make({ name: 'BUG', icon: 'bug', colour: 'rose' });
    expect(again.statusCode).toBe(409);
    expect(errorOf(again)).toBe('type_exists');
    expect((await make({ name: 'x', icon: 'dragon', colour: 'sky' })).statusCode).toBe(400);

    const renamed = await change(spike.id, { name: 'Research', description: 'Look first' });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json<{ type: Type }>().type).toMatchObject({
      name: 'Research',
      description: 'Look first',
    });
    expect(errorOf(await change(spike.id, { name: 'task' }))).toBe('type_exists');

    const types = await listed();
    const reversed = [...types].reverse().map((t) => t.id);
    const ordered = await request(`${ws}/issue-types/order`, {
      method: 'PUT',
      actor: owner,
      payload: { typeIds: reversed },
    });
    expect(ordered.statusCode).toBe(200);
    expect(ordered.json<{ types: Type[] }>().types.map((t) => t.id)).toEqual(reversed);
    // A list missing one is refused, not half applied.
    const stale = await request(`${ws}/issue-types/order`, {
      method: 'PUT',
      actor: owner,
      payload: { typeIds: reversed.slice(1) },
    });
    expect(stale.statusCode).toBe(409);
    expect(errorOf(stale)).toBe('stale_order');

    expect((await change(spike.id, { archived: true })).json<{ type: Type }>().type.archived).toBe(
      true,
    );
    expect((await change(spike.id, { archived: false })).json<{ type: Type }>().type.archived).toBe(
      false,
    );

    const trail = (await trailOf(workspace.id)).map((e) => e.type);
    for (const type of [
      'issue_type.started',
      'issue_type.created',
      'issue_type.updated',
      'issue_type.reordered',
      'issue_type.archived',
      'issue_type.restored',
    ]) {
      expect(trail).toContain(type);
    }
    const rename = (await trailOf(workspace.id)).find(
      (e) => e.type === 'issue_type.updated' && e.payload.from,
    );
    expect(rename?.payload).toMatchObject({ name: 'Research', from: 'Spike' });
  });

  test('the first one made brings the starting three with it', async () => {
    const { make, listed } = await setUp();
    expect((await make({ name: 'Chore', icon: 'wrench', colour: 'slate' })).statusCode).toBe(201);
    expect((await listed()).map((t) => t.name)).toEqual(['Task', 'Bug', 'Feature', 'Chore']);
  });

  test('at most so many in use; archiving one makes room', async () => {
    const { start, make, change } = await setUp();
    await start();
    for (let i = 3; i < ISSUE_TYPES_MAX; i++) {
      expect((await make({ name: `Kind ${i}`, icon: 'book', colour: 'sky' })).statusCode).toBe(201);
    }
    const over = await make({ name: 'One more', icon: 'book', colour: 'sky' });
    expect(over.statusCode).toBe(409);
    expect(errorOf(over)).toBe('too_many_types');

    const types = await start();
    const last = types.at(-1)!;
    await change(last.id, { archived: true });
    expect((await make({ name: 'One more', icon: 'book', colour: 'sky' })).statusCode).toBe(201);
    // Put back while full, it is refused.
    const back = await change(last.id, { archived: false });
    expect(back.statusCode).toBe(409);
    expect(errorOf(back)).toBe('too_many_types');
  });

  test('anyone in the workspace reads them; a guest may not change them', async () => {
    const { owner, workspace, start, listed, make, change } = await setUp();
    const types = await start();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await listed(guest)).map((t) => t.name)).toEqual(['Task', 'Bug', 'Feature']);
    expect((await make({ name: 'Mine', icon: 'book', colour: 'sky' }, guest)).statusCode).toBe(403);
    expect((await change(types[0]!.id, { name: 'Mine' }, guest)).statusCode).toBe(403);
  });

  test('another workspace’s types are out of reach', async () => {
    const { start, file, filed, patch, change } = await setUp();
    const types = await start();
    const other = await setUp();
    const theirs = await other.start();
    const bug = byName(theirs, 'Bug');

    // Their type on our issue, or our change to their type, is refused.
    const refused = await file({ title: 'Theirs', typeId: bug.id });
    expect(refused.statusCode).toBe(400);
    expect(errorOf(refused)).toBe('bad_type');
    const issue = await filed({ title: 'Ours', typeId: byName(types, 'Bug').id });
    expect(errorOf(await patch(issue.id, { typeId: bug.id }))).toBe('bad_type');
    expect((await change(bug.id, { name: 'Taken' })).statusCode).toBe(404);
    expect((await other.listed()).find((t) => t.id === bug.id)?.name).toBe('Bug');
  });
});

describe('an issue’s type', () => {
  test('set on filing and changed later, in the history and the filter', async () => {
    const { ws, owner, start, filed, patch, titles, listed } = await setUp();
    const types = await start();
    const bug = byName(types, 'Bug');
    const task = byName(types, 'Task');

    const crash = await filed({ title: 'Crash', typeId: bug.id });
    expect(crash.typeId).toBe(bug.id);
    const chore = await filed({ title: 'Chore' });
    expect(chore.typeId).toBeNull();
    await filed({ title: 'Tidy', typeId: task.id });

    expect(await titles(`type=${bug.id}`)).toEqual(['Crash']);
    expect(await titles('type=none')).toEqual(['Chore']);
    expect(byName(await listed(), 'Bug').issues).toBe(1);

    const changed = await patch(crash.id, { typeId: task.id });
    expect(changed.statusCode).toBe(200);
    await patch(crash.id, { typeId: null });
    const history = (await request(`${ws}/issues/${crash.id}/history`, { actor: owner })).json<{
      changes: { eventType: string; type: string | null; fromType: string | null }[];
    }>().changes;
    const typed = history.filter((c) => c.eventType === 'issue.updated');
    expect(typed.map((c) => [c.fromType, c.type])).toEqual([
      ['Task', null],
      ['Bug', 'Task'],
    ]);
    expect(await titles('type=none')).toEqual(['Chore', 'Crash']);
  });

  test('an archived type stays on its issues but cannot be picked again', async () => {
    const { ws, owner, start, file, filed, patch, change, titles } = await setUp();
    const types = await start();
    const bug = byName(types, 'Bug');
    const old = await filed({ title: 'Old bug', typeId: bug.id });
    const plain = await filed({ title: 'Plain' });
    await change(bug.id, { archived: true });

    const kept = (await request(`${ws}/issues/${old.id}`, { actor: owner })).json<{
      issue: Issue;
    }>().issue;
    expect(kept.typeId).toBe(bug.id);
    expect(await titles(`type=${bug.id}`)).toEqual(['Old bug']);
    // Its other edits still go through.
    expect((await patch(old.id, { title: 'Old bug, still' })).statusCode).toBe(200);

    expect(errorOf(await file({ title: 'New bug', typeId: bug.id }))).toBe('bad_type');
    expect(errorOf(await patch(plain.id, { typeId: bug.id }))).toBe('bad_type');
  });

  test('a board that uses only some types takes only those', async () => {
    const { owner, workspace, ws, start, file, filed, forBoard } = await setUp();
    const types = await start();
    const bug = byName(types, 'Bug');
    const task = byName(types, 'Task');
    const set = await forBoard([bug.id]);
    expect(set.statusCode).toBe(200);
    expect(set.json<{ typeIds: string[] }>().typeIds).toEqual([bug.id]);

    const boards = (await request(`${ws}/projects`, { actor: owner })).json<{
      projects: { typeIds: string[] }[];
    }>().projects;
    expect(boards[0]?.typeIds).toEqual([bug.id]);

    expect(errorOf(await file({ title: 'A task', typeId: task.id }))).toBe('bad_type');
    await filed({ title: 'A bug', typeId: bug.id });

    // A type from another workspace cannot be named for the board.
    const other = await setUp();
    const theirs = await other.start();
    expect(errorOf(await forBoard([theirs[0]!.id]))).toBe('bad_type');

    // Every type again.
    await forBoard([]);
    await filed({ title: 'A task', typeId: task.id });
    const trail = await trailOf(workspace.id);
    expect(trail.filter((e) => e.type === 'project.issue_types_set')).toHaveLength(2);
  });

  test('set in bulk, skipping issues on a board that doesn’t use the type', async () => {
    const { owner, workspace, ws, start, filed, forBoard } = await setUp();
    const types = await start();
    const bug = byName(types, 'Bug');
    const task = byName(types, 'Task');
    const here = await filed({ title: 'Here' });
    const elsewhere = await createProject(owner, workspace.id, 'Ops');
    const there = await filed({ title: 'There' }, elsewhere.id);
    await forBoard([task.id], elsewhere.id);

    const bulk = await request(`${ws}/issues/bulk`, {
      method: 'POST',
      actor: owner,
      payload: { issueIds: [here.id, there.id], change: { kind: 'type', typeId: bug.id } },
    });
    expect(bulk.statusCode).toBe(200);
    expect(bulk.json()).toMatchObject({
      changed: [here.id],
      skipped: [{ id: there.id, reason: 'type_not_on_board' }],
    });

    const archived = await request(`${ws}/issue-types/${task.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { archived: true },
    });
    expect(archived.statusCode).toBe(200);
    const refused = await request(`${ws}/issues/bulk`, {
      method: 'POST',
      actor: owner,
      payload: { issueIds: [here.id], change: { kind: 'type', typeId: task.id } },
    });
    expect(refused.statusCode).toBe(400);

    const cleared = await request(`${ws}/issues/bulk`, {
      method: 'POST',
      actor: owner,
      payload: { issueIds: [here.id], change: { kind: 'type', typeId: null } },
    });
    expect(cleared.json()).toMatchObject({ changed: [here.id] });
  });

  test('a type’s starting template fills a new issue of that type', async () => {
    const { ws, owner, start, filed, change } = await setUp();
    const types = await start();
    const bug = byName(types, 'Bug');
    const label = (
      await request(`${ws}/labels`, {
        method: 'POST',
        actor: owner,
        payload: { name: 'bug', colour: 'rose' },
      })
    ).json<{ label: { id: string } }>().label;
    const template = (
      await request(`${ws}/issue-templates`, {
        method: 'POST',
        actor: owner,
        payload: {
          name: 'Bug report',
          title: 'Bug:',
          description: 'Steps to see it:',
          priority: 'HIGH',
          labelIds: [label.id],
        },
      })
    ).json<{ template: { id: string } }>().template;
    expect((await change(bug.id, { templateId: template.id })).statusCode).toBe(200);

    const crash = await filed({ title: 'Crash', typeId: bug.id });
    const blank = (await request(`${ws}/issues/${crash.id}`, { actor: owner })).json<{
      issue: Issue;
    }>().issue;
    expect(blank).toMatchObject({ description: 'Steps to see it:', priority: 'HIGH' });
    expect(blank.labelIds).toEqual([label.id]);
    // What the person gave is kept.
    const given = await filed({
      title: 'Hang',
      typeId: bug.id,
      description: 'It froze',
      priority: 'LOW',
    });
    expect(given).toMatchObject({ description: 'It froze', priority: 'LOW' });
    // Another type, or none, takes nothing from it.
    expect((await filed({ title: 'Plain' })).description).toBeNull();

    // Another workspace’s template cannot be a type’s.
    const other = await setUp();
    const theirs = await other.start();
    const refused = await other.change(theirs[0]!.id, { templateId: template.id });
    expect(refused.statusCode).toBe(400);
    expect(errorOf(refused)).toBe('bad_template');
  });

  test('over the label limit, the labels the person chose are kept and the template’s give way', async () => {
    const { ws, owner, start, filed, change } = await setUp();
    const bug = byName(await start(), 'Bug');
    const make = async (name: string) =>
      (
        await request(`${ws}/labels`, {
          method: 'POST',
          actor: owner,
          payload: { name, colour: 'sky' },
        })
      ).json<{ label: { id: string } }>().label.id;
    const fromTemplate: string[] = [];
    for (let n = 0; n < 20; n += 1) fromTemplate.push(await make(`t${n}`));
    const chosen = await make('chosen');
    const template = (
      await request(`${ws}/issue-templates`, {
        method: 'POST',
        actor: owner,
        payload: { name: 'Full', title: 'Full:', labelIds: fromTemplate },
      })
    ).json<{ template: { id: string } }>().template;
    expect((await change(bug.id, { templateId: template.id })).statusCode).toBe(200);

    const issue = await filed({ title: 'Many', typeId: bug.id, labelIds: [chosen] });
    const read = (await request(`${ws}/issues/${issue.id}`, { actor: owner })).json<{
      issue: Issue;
    }>().issue;
    expect(read.labelIds).toHaveLength(20);
    expect(read.labelIds).toContain(chosen);
  });

  test('a board’s field for one type only is required only of that type', async () => {
    const { ws, owner, project, start, filed, patch } = await setUp();
    const types = await start();
    const bug = byName(types, 'Bug');
    const task = byName(types, 'Task');
    const field = await request(`${ws}/projects/${project.id}/fields`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Steps', kind: 'text', required: true, typeIds: [bug.id] },
    });
    expect(field.statusCode).toBe(201);
    expect(field.json<{ field: { typeIds: string[] } }>().field.typeIds).toEqual([bug.id]);

    const crash = await filed({ title: 'Crash', typeId: bug.id });
    const tidy = await filed({ title: 'Tidy', typeId: task.id });
    const refused = await patch(crash.id, { status: 'DONE' });
    expect(refused.statusCode).toBe(400);
    expect(errorOf(refused)).toBe('field_required');
    expect((await patch(tidy.id, { status: 'DONE' })).statusCode).toBe(200);

    // A field for a type from another workspace is refused.
    const other = await setUp();
    const theirs = await other.start();
    const wrong = await request(`${ws}/projects/${project.id}/fields`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Odd', kind: 'text', typeIds: [theirs[0]!.id] },
    });
    expect(errorOf(wrong)).toBe('bad_type');
  });
});
