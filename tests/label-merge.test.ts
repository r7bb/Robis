import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents } from '@robis/database';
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
 * Merging two labels that mean the same: every issue with the first gets
 * the second instead, the first is gone, and the trail says so. Nothing
 * else about the issues changes.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Label = { id: string; name: string; issues?: number };

async function setUp() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const base = `/workspaces/${workspace.id}`;
  const make = async (name: string, colour = 'rose') =>
    (
      await request(`${base}/labels`, { method: 'POST', actor: owner, payload: { name, colour } })
    ).json().label as Label;
  const file = async (title: string, labelIds: string[]) => {
    const issue = (
      await request(`${base}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title },
      })
    ).json().issue as { id: string };
    await request(`${base}/issues/${issue.id}/labels`, {
      method: 'PUT',
      actor: owner,
      payload: { labelIds },
    });
    return issue;
  };
  const labelsOf = async (issueId: string) =>
    (
      (await request(`${base}/issues/${issueId}`, { actor: owner })).json().issue
        .labelIds as string[]
    ).sort();
  const merge = (from: string, into: string, actor = owner) =>
    request(`${base}/labels/${from}/merge`, { method: 'POST', actor, payload: { into } });
  return { owner, workspace, base, make, file, labelsOf, merge };
}

describe('merging labels', () => {
  test('issues with the first get the second, once, and the first is gone', async () => {
    const { base, owner, make, file, labelsOf, merge } = await setUp();
    const defect = await make('Defect');
    const bug = await make('Bug');
    const other = await make('Infra', 'sky');
    const onlyDefect = await file('Only defect', [defect.id, other.id]);
    const both = await file('Both', [defect.id, bug.id]);
    const onlyBug = await file('Only bug', [bug.id]);

    const answer = await merge(defect.id, bug.id);
    expect(answer.statusCode).toBe(200);
    expect(answer.json()).toMatchObject({ label: { id: bug.id, name: 'Bug' }, moved: 1 });

    expect(await labelsOf(onlyDefect.id)).toEqual([bug.id, other.id].sort());
    expect(await labelsOf(both.id)).toEqual([bug.id]);
    expect(await labelsOf(onlyBug.id)).toEqual([bug.id]);

    const left = (await request(`${base}/labels`, { actor: owner })).json().labels as Label[];
    expect(left.map((l) => [l.name, l.issues])).toEqual([
      ['Bug', 3],
      ['Infra', 1],
    ]);
  });

  test('the trail names both and how many issues moved', async () => {
    const { workspace, make, file, merge } = await setUp();
    const defect = await make('Defect');
    const bug = await make('Bug');
    await file('One', [defect.id]);
    await merge(defect.id, bug.id);

    const { ownerDb } = await getHarness();
    const [entry] = await ownerDb
      .select({ payload: auditEvents.payload, entityId: auditEvents.entityId })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.workspaceId, workspace.id), eq(auditEvents.eventType, 'label.merged')),
      );
    expect(entry?.entityId).toBe(defect.id);
    expect(JSON.parse(entry!.payload)).toEqual({
      name: 'Defect',
      into: 'Bug',
      intoId: bug.id,
      issues: 1,
      // No rule named Defect, so none was changed.
      rules: 0,
    });
  });

  test('a label into itself is refused', async () => {
    const { make, merge } = await setUp();
    const bug = await make('Bug');
    expect((await merge(bug.id, bug.id)).statusCode).toBe(400);
  });

  test('a guest may not, and another workspace’s label is not found either way', async () => {
    const { owner, workspace, make, merge } = await setUp();
    const defect = await make('Defect');
    const bug = await make('Bug');
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await merge(defect.id, bug.id, guest)).statusCode).toBe(403);

    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Elsewhere');
    const foreign = (
      await request(`/workspaces/${theirs.id}/labels`, {
        method: 'POST',
        actor: stranger,
        payload: { name: 'Theirs', colour: 'sky' },
      })
    ).json().label as Label;
    expect((await merge(defect.id, foreign.id)).statusCode).toBe(404);
    expect((await merge(foreign.id, bug.id)).statusCode).toBe(404);
    expect((await merge('not-a-uuid', bug.id)).statusCode).toBe(404);

    // Nothing moved and nothing went: theirs is still theirs.
    const still = (await request(`/workspaces/${theirs.id}/labels`, { actor: stranger })).json()
      .labels as Label[];
    expect(still.map((l) => l.name)).toEqual(['Theirs']);
  });
});
