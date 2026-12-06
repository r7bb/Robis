import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  type Actor,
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

async function setup() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  const base = `/workspaces/${workspace.id}`;
  const project = await createProject(owner, workspace.id);
  const label = (
    await request(`${base}/labels`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Lift', colour: 'sky' },
    })
  ).json().label as { id: string };
  const parent = (
    await request(`${base}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Building works' },
    })
  ).json().issue as { id: string };
  const issue = (
    await request(`${base}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: {
        title: 'Service the lift',
        description: 'Every quarter',
        priority: 'HIGH',
        estimateMinutes: 90,
        dueOn: '2026-12-24',
        assigneeId: member.id,
        parentId: parent.id,
      },
    })
  ).json().issue as { id: string };
  await request(`${base}/issues/${issue.id}`, {
    method: 'PATCH',
    actor: owner,
    payload: { status: 'DONE' },
  });
  await request(`${base}/issues/${issue.id}/labels`, {
    method: 'PUT',
    actor: owner,
    payload: { labelIds: [label.id] },
  });
  return { owner, member, workspace, base, project, issue, label, parent };
}

const duplicate = (actor: Actor, base: string, issueId: string) =>
  request(`${base}/issues/${issueId}/duplicate`, { method: 'POST', actor });

describe('duplicating an issue', () => {
  test('a new issue on the same board, as new work, with the words and fields that describe it', async () => {
    const { member, base, issue, label, parent } = await setup();
    const made = await duplicate(member, base, issue.id);
    expect(made.statusCode).toBe(201);
    const { id, key } = made.json().issue as { id: string; key: string };
    expect(id).not.toBe(issue.id);
    expect(key).toMatch(/-\d+$/);

    const copy = (await request(`${base}/issues/${id}`, { actor: member })).json().issue;
    expect(copy).toMatchObject({
      title: 'Service the lift (copy)',
      description: 'Every quarter',
      priority: 'HIGH',
      estimateMinutes: 90,
      parentId: parent.id,
      status: 'TODO',
      assigneeId: null,
      dueOn: null,
    });
    expect(copy.labelIds ?? copy.labels?.map((l: { id: string }) => l.id)).toEqual([label.id]);
  });

  test('a long title is cut to fit, its mark kept', async () => {
    const { owner, base, project } = await setup();
    const long = (
      await request(`${base}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'x'.repeat(200) },
      })
    ).json().issue as { id: string };
    const { id } = (await duplicate(owner, base, long.id)).json().issue as { id: string };
    const copy = (await request(`${base}/issues/${id}`, { actor: owner })).json().issue;
    expect(copy.title).toHaveLength(200);
    expect(copy.title.endsWith(' (copy)')).toBe(true);
  });
});

describe('what is refused', () => {
  test('a guest, who may not file on the board straight away', async () => {
    const { owner, workspace, base, issue } = await setup();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await duplicate(guest, base, issue.id)).statusCode).toBe(403);
  });

  test('at most twenty copies a minute from one person', async () => {
    const { owner, base, issue } = await setup();
    const answers: number[] = [];
    for (let n = 0; n < 21; n++) answers.push((await duplicate(owner, base, issue.id)).statusCode);
    expect(answers.slice(0, 20).every((code) => code === 201)).toBe(true);
    expect(answers[20]).toBe(429);
  });

  test('a stranger, another workspace and a bad id are all not found', async () => {
    const { base, issue } = await setup();
    const stranger = await createActor('Stranger');
    expect((await duplicate(stranger, base, issue.id)).statusCode).toBe(404);
    const elsewhere = await createWorkspace(stranger, 'Elsewhere');
    expect((await duplicate(stranger, `/workspaces/${elsewhere.id}`, issue.id)).statusCode).toBe(
      404,
    );
    expect((await duplicate(stranger, `/workspaces/${elsewhere.id}`, 'nope')).statusCode).toBe(404);
  });
});
