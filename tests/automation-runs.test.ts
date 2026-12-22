import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runAutomationJobs } from '@robis/api/automation-runner';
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
 * What a rule did: its runs name the issue each change was to, so the
 * rules page can link to it, and a removed issue leaves the run unnamed.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function drain() {
  const { db } = await getHarness();
  for (let pass = 0; pass < 20; pass++) {
    if ((await runAutomationJobs(db, 'test-runner', { error() {} })) === 0) return;
  }
}

async function setUp() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const made = await request(`/workspaces/${workspace.id}/automations`, {
    method: 'POST',
    actor: owner,
    payload: {
      name: 'Urgent first',
      trigger: 'issue.created',
      conditions: [{ field: 'priority', op: 'is', value: 'URGENT' }],
      action: { kind: 'set_status', status: 'IN_PROGRESS' },
    },
  });
  return { owner, workspace, project, ruleId: made.json().rule.id as string };
}

async function file(owner: Actor, workspaceId: string, projectId: string, fields = {}) {
  const made = await request(`/workspaces/${workspaceId}/projects/${projectId}/issues`, {
    method: 'POST',
    actor: owner,
    payload: { title: 'Login is broken', ...fields },
  });
  return made.json().issue as { id: string; key: string; title: string };
}

const runsOf = (actor: Actor, workspaceId: string, ruleId: string) =>
  request(`/workspaces/${workspaceId}/automations/${ruleId}/runs`, { actor });

describe("a rule's runs", () => {
  test('name the issue each change was to, newest first', async () => {
    const { owner, workspace, project, ruleId } = await setUp();
    const urgent = await file(owner, workspace.id, project.id, {
      priority: 'URGENT',
      title: 'Payments fail',
    });
    await drain();
    const calm = await file(owner, workspace.id, project.id, { priority: 'LOW' });
    await drain();
    const res = await runsOf(owner, workspace.id, ruleId);
    expect(res.statusCode).toBe(200);
    const runs = res.json().runs as {
      outcome: string;
      issue: { id: string; key: string; title: string } | null;
    }[];
    expect(runs.map((r) => [r.outcome, r.issue?.id])).toEqual([
      ['unmatched', calm.id],
      ['applied', urgent.id],
    ]);
    expect(runs[1]?.issue).toEqual({ id: urgent.id, key: urgent.key, title: 'Payments fail' });
  });

  test('a removed issue leaves its run unnamed', async () => {
    const { owner, workspace, project, ruleId } = await setUp();
    const issue = await file(owner, workspace.id, project.id, { priority: 'URGENT' });
    await drain();
    const gone = await request(`/workspaces/${workspace.id}/issues/${issue.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(gone.statusCode).toBeLessThan(300);
    const runs = (await runsOf(owner, workspace.id, ruleId)).json().runs;
    expect(runs).toHaveLength(1);
    expect(runs[0].issue).toBeNull();
  });

  test('members are refused and strangers do not find it', async () => {
    const { owner, workspace, ruleId } = await setUp();
    const member = await createActor('Member');
    await addMember(owner, workspace.id, member, 'MEMBER');
    const stranger = await createActor('Stranger');
    expect((await runsOf(member, workspace.id, ruleId)).statusCode).toBe(403);
    expect((await runsOf(stranger, workspace.id, ruleId)).statusCode).toBe(404);
  });
});

describe('changing a rule', () => {
  test('a webhook rule keeps its signing secret when its conditions change', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const base = `/workspaces/${workspace.id}/automations`;
    const made = await request(base, {
      method: 'POST',
      actor: owner,
      payload: {
        name: 'Tell the build',
        trigger: 'issue.created',
        action: { kind: 'webhook', url: 'https://hooks.example.com/robis' },
      },
    });
    const before = made.json().rule as { id: string; action: { secret: string } };
    const changed = await request(`${base}/${before.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: {
        name: 'Tell the build of bugs',
        trigger: 'issue.label_added',
        conditions: [{ field: 'label', op: 'is', value: 'bug' }],
        action: { kind: 'webhook', url: 'https://hooks.example.com/robis' },
      },
    });
    expect(changed.statusCode).toBe(200);
    const after = changed.json().rule;
    expect(after).toMatchObject({
      name: 'Tell the build of bugs',
      trigger: 'issue.label_added',
      conditions: [{ field: 'label', op: 'is', value: 'bug' }],
    });
    expect(after.action.secret).toBe(before.action.secret);
  });
});
