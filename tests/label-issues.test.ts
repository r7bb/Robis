import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Where a label is used: the issues carrying it, across every project in
 * the workspace, open work first, so a label is weighed before it is
 * merged, renamed or deleted.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Label = { id: string; name: string };
type Row = { id: string; key: string; title: string; status: string; projectName: string };

async function setUp() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const web = await createProject(owner, workspace.id, 'Web App');
  const api = await createProject(owner, workspace.id, 'Api');
  const base = `/workspaces/${workspace.id}`;
  const make = async (name: string) =>
    (
      await request(`${base}/labels`, {
        method: 'POST',
        actor: owner,
        payload: { name, colour: 'rose' },
      })
    ).json().label as Label;
  const file = async (projectId: string, title: string, labelIds: string[], status?: string) => {
    const issue = (
      await request(`${base}/projects/${projectId}/issues`, {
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
    if (status) {
      await request(`${base}/issues/${issue.id}`, {
        method: 'PATCH',
        actor: owner,
        payload: { status },
      });
    }
    return issue;
  };
  const issuesOf = (labelId: string, actor = owner) =>
    request(`${base}/labels/${labelId}/issues`, { actor });
  return { owner, workspace, web, api, make, file, issuesOf };
}

describe('the issues a label is on', () => {
  test('lists them across projects, open work before finished, and no others', async () => {
    const { web, api, make, file, issuesOf } = await setUp();
    const bug = await make('Bug');
    const other = await make('Infra');
    const done = await file(web.id, 'Fixed already', [bug.id], 'DONE');
    const open = await file(api.id, 'Still broken', [bug.id]);
    await file(web.id, 'Not a bug', [other.id]);

    const answer = await issuesOf(bug.id);
    expect(answer.statusCode).toBe(200);
    const body = answer.json() as { issues: Row[]; total: number };
    expect(body.total).toBe(2);
    expect(body.issues.map((row) => row.id)).toEqual([open.id, done.id]);
    expect(body.issues[0]).toMatchObject({
      title: 'Still broken',
      status: 'TODO',
      projectName: 'Api',
    });
    expect(body.issues[0]?.key).toMatch(/^[A-Z]+-\d+$/);
    expect(body.issues[1]).toMatchObject({ status: 'DONE', projectName: 'Web App' });
  });

  test('a label on nothing lists nothing', async () => {
    const { make, issuesOf } = await setUp();
    const unused = await make('Unused');
    expect((await issuesOf(unused.id)).json() as unknown).toEqual({ issues: [], total: 0 });
  });

  test('a guest may read them; another workspace’s label is not found', async () => {
    const { owner, workspace, web, make, file, issuesOf } = await setUp();
    const bug = await make('Bug');
    await file(web.id, 'Broken', [bug.id]);
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await issuesOf(bug.id, guest)).json().total).toBe(1);

    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Elsewhere');
    const foreign = (
      await request(`/workspaces/${theirs.id}/labels`, {
        method: 'POST',
        actor: stranger,
        payload: { name: 'Theirs', colour: 'sky' },
      })
    ).json().label as Label;
    expect((await issuesOf(foreign.id)).statusCode).toBe(404);
    expect((await issuesOf('not-a-uuid')).statusCode).toBe(404);

    const outsider = await createActor('Outsider');
    expect((await issuesOf(bug.id, outsider)).statusCode).toBe(404);
  });
});
