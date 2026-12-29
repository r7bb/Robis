import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { positionBetween } from '@robis/shared';
import {
  ACTOR_PASSWORD,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

beforeEach(resetDatabase);
afterAll(closeHarness);

describe('issue numbering', () => {
  test('numbers increment per project and render as a key', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const project = await createProject(owner, workspace.id, 'Robis');

    const first = await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
      method: 'POST',
      payload: { title: 'First' },
      actor: owner,
    });
    const second = await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
      method: 'POST',
      payload: { title: 'Second' },
      actor: owner,
    });

    expect(first.json().issue.number).toBe(1);
    expect(second.json().issue.number).toBe(2);
    expect(second.json().issue.key).toBe(`${project.key}-2`);
  });

  test('each project has its own counter', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const web = await createProject(owner, workspace.id, 'Web App');
    const mobile = await createProject(owner, workspace.id, 'Mobile Client');

    const webIssue = await request(`/workspaces/${workspace.id}/projects/${web.id}/issues`, {
      method: 'POST',
      payload: { title: 'Web' },
      actor: owner,
    });
    const mobileIssue = await request(`/workspaces/${workspace.id}/projects/${mobile.id}/issues`, {
      method: 'POST',
      payload: { title: 'Mobile' },
      actor: owner,
    });

    expect(webIssue.json().issue.number).toBe(1);
    expect(mobileIssue.json().issue.number).toBe(1);
    expect(web.key).not.toBe(mobile.key);
  });

  /**
   * The reason the counter is incremented with `UPDATE ... RETURNING` inside
   * the insert transaction rather than read-then-write.
   *
   * Under a read-then-write implementation this fails: several requests read
   * the same counter value and collide on `issues_project_number_key`, so some
   * requests 500 and two issues end up sharing a key.
   */
  test('concurrent creates never duplicate or skip a number', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const project = await createProject(owner, workspace.id, 'Robis');

    const CONCURRENCY = 25;

    const responses = await Promise.all(
      Array.from({ length: CONCURRENCY }, (_, i) =>
        request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
          method: 'POST',
          payload: { title: `Concurrent ${i}` },
          actor: owner,
        }),
      ),
    );

    for (const response of responses) {
      expect(response.statusCode).toBe(201);
    }

    const numbers = responses.map((r) => r.json().issue.number).sort((a, b) => a - b);

    // A contiguous 1..N run proves both that nothing collided and that nothing
    // was silently skipped.
    expect(numbers).toEqual(Array.from({ length: CONCURRENCY }, (_, i) => i + 1));
  });
});

describe('assignment', () => {
  test('an issue can be assigned to a workspace member', async () => {
    const owner = await createActor('Owner');
    const member = await createActor('Member');
    const workspace = await createWorkspace(owner);
    const project = await createProject(owner, workspace.id);
    await addMember(owner, workspace.id, member, 'MEMBER');

    const response = await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
      method: 'POST',
      payload: { title: 'Assigned', assigneeId: member.id },
      actor: owner,
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().issue.assigneeId).toBe(member.id);
  });

  /**
   * Without this check the assignee field would accept any uuid, letting a
   * caller confirm which user ids exist and attach outsiders to internal work.
   */
  test('an issue cannot be assigned to a non-member', async () => {
    const owner = await createActor('Owner');
    const outsider = await createActor('Outsider');
    const workspace = await createWorkspace(owner);
    const project = await createProject(owner, workspace.id);

    const response = await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
      method: 'POST',
      payload: { title: 'Nope', assigneeId: outsider.id },
      actor: owner,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe('bad_assignee');
  });
});

describe('updates', () => {
  async function seedIssue() {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const project = await createProject(owner, workspace.id);

    const issue = (
      await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
        method: 'POST',
        payload: { title: 'Fix OAuth refresh' },
        actor: owner,
      })
    ).json().issue;

    return { owner, workspace, project, issue };
  }

  test('a status change is accepted and recorded in the activity feed', async () => {
    const { owner, workspace, issue } = await seedIssue();

    const moved = await request(`/workspaces/${workspace.id}/issues/${issue.id}`, {
      method: 'PATCH',
      payload: { status: 'IN_PROGRESS' },
      actor: owner,
    });

    expect(moved.statusCode).toBe(200);
    expect(moved.json().issue.status).toBe('IN_PROGRESS');

    const activity = await request(`/workspaces/${workspace.id}/activity`, { actor: owner });
    const statusEvents = activity
      .json()
      .events.filter((e: { eventType: string }) => e.eventType === 'issue.status_changed');

    expect(statusEvents).toHaveLength(1);
    // The key and title are recorded alongside the transition so the feed can
    // name the issue after it is deleted, when no join would find it.
    expect(statusEvents[0].payload).toEqual({
      key: issue.key,
      title: issue.title,
      fields: ['status'],
      from: 'TODO',
      to: 'IN_PROGRESS',
      // And the new value, for Rewind (R1).
      values: { status: 'IN_PROGRESS' },
    });
  });

  test('an empty patch is rejected rather than silently doing nothing', async () => {
    const { owner, workspace, issue } = await seedIssue();

    const response = await request(`/workspaces/${workspace.id}/issues/${issue.id}`, {
      method: 'PATCH',
      payload: {},
      actor: owner,
    });

    expect(response.statusCode).toBe(400);
  });

  test('an unknown status is rejected', async () => {
    const { owner, workspace, issue } = await seedIssue();

    const response = await request(`/workspaces/${workspace.id}/issues/${issue.id}`, {
      method: 'PATCH',
      payload: { status: 'ALMOST_DONE' },
      actor: owner,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe('validation_failed');
  });
});

describe('cascading deletes', () => {
  test('deleting a workspace removes its projects and issues', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const project = await createProject(owner, workspace.id);

    await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
      method: 'POST',
      payload: { title: 'Doomed' },
      actor: owner,
    });

    expect(
      (
        await request(`/workspaces/${workspace.id}`, {
          method: 'DELETE',
          actor: owner,
          payload: { password: ACTOR_PASSWORD },
        })
      ).statusCode,
    ).toBe(204);

    // The workspace is gone, so even its former owner is now a stranger to it.
    expect((await request(`/workspaces/${workspace.id}`, { actor: owner })).statusCode).toBe(404);
    expect((await request('/workspaces', { actor: owner })).json().workspaces).toHaveLength(0);
  });

  test('deleting a project removes its issues but leaves the workspace', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const project = await createProject(owner, workspace.id);

    const issue = (
      await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
        method: 'POST',
        payload: { title: 'Doomed' },
        actor: owner,
      })
    ).json().issue;

    await request(`/workspaces/${workspace.id}/projects/${project.id}`, {
      method: 'DELETE',
      actor: owner,
    });

    expect(
      (await request(`/workspaces/${workspace.id}/issues/${issue.id}`, { actor: owner }))
        .statusCode,
    ).toBe(404);
    expect((await request(`/workspaces/${workspace.id}`, { actor: owner })).statusCode).toBe(200);
  });
});

describe('board order (C1)', () => {
  test('a new issue goes to the top, a move changes one row, and a bad key is refused', async () => {
    const owner = await createActor('Orderer');
    const workspace = await createWorkspace(owner);
    const project = await createProject(owner, workspace.id);
    const url = `/workspaces/${workspace.id}/projects/${project.id}/issues`;
    const file = async (title: string) =>
      (await request(url, { method: 'POST', actor: owner, payload: { title } })).json().issue;
    const first = await file('First');
    const second = await file('Second');
    expect(second.position < first.position).toBe(true);

    const moved = await request(`/workspaces/${workspace.id}/issues/${second.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { position: positionBetween(first.position, null) },
    });
    expect(moved.statusCode).toBe(200);
    expect(moved.json().issue.position > first.position).toBe(true);

    const bad = await request(`/workspaces/${workspace.id}/issues/${second.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { position: '<script>' },
    });
    expect(bad.statusCode).toBe(400);
  });

  test('a new issue asked into a gap lands there, in its column, and a bad key is refused', async () => {
    const owner = await createActor('Placer');
    const workspace = await createWorkspace(owner);
    const project = await createProject(owner, workspace.id);
    const url = `/workspaces/${workspace.id}/projects/${project.id}/issues`;
    const file = async (payload: Record<string, unknown>) =>
      request(url, { method: 'POST', actor: owner, payload });
    const lower = (await file({ title: 'Lower' })).json().issue;
    const upper = (await file({ title: 'Upper' })).json().issue;

    const between = positionBetween(upper.position, lower.position);
    const placed = await file({ title: 'Between', status: 'IN_PROGRESS', position: between });
    expect(placed.statusCode).toBe(201);
    expect(placed.json().issue).toMatchObject({ position: between, status: 'IN_PROGRESS' });

    // Read back as the board reads it: in its place, between the two.
    const { issues } = (await request(url, { actor: owner })).json();
    const order = [...issues]
      .sort((a: { position: string }, b: { position: string }) =>
        a.position < b.position ? -1 : 1,
      )
      .map((issue: { title: string }) => issue.title);
    expect(order).toEqual(['Upper', 'Between', 'Lower']);

    const bad = await file({ title: 'Nowhere', position: '<script>' });
    expect(bad.statusCode).toBe(400);
  });
});
