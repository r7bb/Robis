import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runAutomationJobs } from '@robis/api/automation-runner';
import { runDueSchedules } from '@robis/api/automation-schedule';
import {
  auditEvents,
  automationRules,
  automationRuns,
  comments,
  issues,
  projects,
  pruneAutomationRuns,
} from '@robis/database';
import { slotRunKey } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import {
  type Actor,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Automation rules that run on a schedule, from an incoming webhook, when a
 * document changes or a customer asks, and with branches. Done when: a
 * scheduled rule runs once for each moment however often it is looked at;
 * a webhook with the wrong token is not found, with the right one files
 * an issue from its payload, and one over 64 KB is refused; and nothing a
 * rule does reaches another workspace.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const quiet = { error() {} };

async function drain() {
  const { db } = await getHarness();
  for (let pass = 0; pass < 20; pass++) {
    if ((await runAutomationJobs(db, 'test-runner', quiet)) === 0) return;
  }
  throw new Error('automation jobs never ran out');
}

async function setUp(name = 'Engineering') {
  const owner = await createActor(`Owner of ${name}`);
  const workspace = await createWorkspace(owner, name);
  const project = await createProject(owner, workspace.id);
  return { owner, workspace, project };
}

async function makeRule(owner: Actor, workspaceId: string, body: Record<string, unknown>) {
  return request(`/workspaces/${workspaceId}/automations`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'A rule', ...body },
  });
}

async function file(owner: Actor, workspaceId: string, projectId: string, title: string) {
  const made = await request(`/workspaces/${workspaceId}/projects/${projectId}/issues`, {
    method: 'POST',
    actor: owner,
    payload: { title },
  });
  return made.json().issue as { id: string; key: string };
}

const issuesTitled = async (workspaceId: string, title: string) => {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({ id: issues.id, description: issues.description, priority: issues.priority })
    .from(issues)
    .where(and(eq(issues.workspaceId, workspaceId), eq(issues.title, title)));
};

const runsOf = async (ruleId: string) => {
  const { ownerDb } = await getHarness();
  return ownerDb.select().from(automationRuns).where(eq(automationRuns.ruleId, ruleId));
};

const hook = (ruleId: string, token: string, payload: unknown, headers = {}) =>
  request(`/hooks/automations/${ruleId}/${token}`, { method: 'POST', payload, headers });

describe('a scheduled rule', () => {
  async function scheduled() {
    const set = await setUp();
    const made = await makeRule(set.owner, set.workspace.id, {
      trigger: 'schedule',
      schedule: { every: 'day', time: '09:00', timeZone: 'Europe/London' },
      action: { kind: 'file_issue', projectId: set.project.id, title: 'Check the backups' },
    });
    expect(made.statusCode).toBe(201);
    expect(made.json().rule.nextRunAt).not.toBeNull();
    expect(made.json().webhookToken).toBeNull();
    return { ...set, ruleId: made.json().rule.id as string };
  }

  async function dueAt(ruleId: string, slot: Date) {
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(automationRules)
      .set({ nextRunAt: slot })
      .where(eq(automationRules.id, ruleId));
  }

  test('runs once for its moment, however often it is looked at', async () => {
    const { owner, workspace, ruleId } = await scheduled();
    const { db, ownerDb } = await getHarness();
    const slot = new Date(Date.now() - 60_000);
    await dueAt(ruleId, slot);

    expect(await runDueSchedules(db, new Date())).toBe(1);
    // Moved on to its next moment, so a second look finds nothing due.
    expect(await runDueSchedules(db, new Date())).toBe(0);
    // A restart that saw the same moment due again still runs it once.
    await dueAt(ruleId, slot);
    await runDueSchedules(db, new Date());

    const filed = await issuesTitled(workspace.id, 'Check the backups');
    expect(filed).toHaveLength(1);
    const runs = await runsOf(ruleId);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      outcome: 'applied',
      runKey: slotRunKey(slot),
      eventId: null,
      issueId: filed[0]!.id,
      branch: 0,
    });
    const [made] = await ownerDb
      .select({ actorId: auditEvents.actorId, actorKind: auditEvents.actorKind })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.entityId, filed[0]!.id), eq(auditEvents.eventType, 'issue.created')),
      );
    expect(made).toEqual({ actorId: ruleId, actorKind: 'rule' });

    const listed = await request(`/workspaces/${workspace.id}/automations/${ruleId}/runs`, {
      actor: owner,
    });
    expect(listed.json().runs[0]).toMatchObject({
      source: 'schedule',
      outcome: 'applied',
      eventId: null,
      issue: { id: filed[0]!.id, title: 'Check the backups' },
    });
  });

  test('a run that cannot be done is a failed run with why, and the rule moves on', async () => {
    const { workspace, project, ruleId } = await scheduled();
    const { db, ownerDb } = await getHarness();
    await ownerDb.update(projects).set({ archived: true }).where(eq(projects.id, project.id));
    await dueAt(ruleId, new Date(Date.now() - 60_000));
    await runDueSchedules(db, new Date());
    expect(await issuesTitled(workspace.id, 'Check the backups')).toHaveLength(0);
    const [run] = await runsOf(ruleId);
    expect(run?.outcome).toBe('failed');
    expect(run?.note).toContain('archived');
    const [rule] = await ownerDb
      .select({ nextRunAt: automationRules.nextRunAt })
      .from(automationRules)
      .where(eq(automationRules.id, ruleId));
    expect(rule!.nextRunAt!.getTime()).toBeGreaterThan(Date.now());
  });

  test('a rule turned off is not run, and has no next run', async () => {
    const { owner, workspace, ruleId } = await scheduled();
    const off = await request(`/workspaces/${workspace.id}/automations/${ruleId}`, {
      method: 'PATCH',
      actor: owner,
      payload: { enabled: false },
    });
    expect(off.json().rule).toMatchObject({ enabled: false, nextRunAt: null });
    // Turning it off kept its schedule and its action.
    expect(off.json().rule.schedule).toMatchObject({ every: 'day', time: '09:00' });
    await dueAt(ruleId, new Date(Date.now() - 60_000));
    const { db } = await getHarness();
    expect(await runDueSchedules(db, new Date())).toBe(0);
  });

  test('a schedule cannot change an issue it does not have', async () => {
    const { owner, workspace } = await setUp();
    const made = await makeRule(owner, workspace.id, {
      trigger: 'schedule',
      schedule: { every: 'day', time: '09:00', timeZone: 'UTC' },
      action: { kind: 'set_status', status: 'DONE' },
    });
    expect(made.statusCode).toBe(400);
    expect(made.json().error).toBe('action_not_for_trigger');
  });
});

describe('an incoming webhook', () => {
  async function hooked() {
    const set = await setUp();
    const made = await makeRule(set.owner, set.workspace.id, {
      trigger: 'webhook.received',
      action: {
        kind: 'file_issue',
        projectId: set.project.id,
        titlePath: 'alert.title',
        descriptionPath: 'alert.body',
      },
    });
    expect(made.statusCode).toBe(201);
    const { rule, webhookToken } = made.json();
    return { ...set, ruleId: rule.id as string, token: webhookToken as string, rule };
  }

  test('runs older than ninety days are tidied away; newer ones stay', async () => {
    const { ruleId, workspace } = await hooked();
    const { ownerDb } = await getHarness();
    const day = 86_400_000;
    const now = new Date();
    await ownerDb.insert(automationRuns).values([
      {
        ruleId,
        workspaceId: workspace.id,
        runKey: 'old',
        depth: 0,
        outcome: 'applied',
        at: new Date(now.getTime() - 91 * day),
      },
      {
        ruleId,
        workspaceId: workspace.id,
        runKey: 'new',
        depth: 0,
        outcome: 'applied',
        at: new Date(now.getTime() - 89 * day),
      },
    ]);
    await pruneAutomationRuns(ownerDb, now);
    expect((await runsOf(ruleId)).map((run) => run.runKey)).toEqual(['new']);
  });

  test('its token is shown once and kept only hashed', async () => {
    const { owner, workspace, ruleId, token, rule } = await hooked();
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(rule.webhookOn).toBe(true);
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ hash: automationRules.hookTokenHash })
      .from(automationRules)
      .where(eq(automationRules.id, ruleId));
    expect(row!.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.hash).not.toContain(token);
    const listed = await request(`/workspaces/${workspace.id}/automations`, { actor: owner });
    expect(JSON.stringify(listed.json())).not.toContain(token);
  });

  test('the wrong token is not found; the right one files an issue from the payload', async () => {
    const { workspace, ruleId, token } = await hooked();
    const payload = { alert: { title: 'Printer on fire', body: 'Third floor, by the window' } };
    expect((await hook(ruleId, 'x'.repeat(43), payload)).statusCode).toBe(404);
    expect((await hook(crypto.randomUUID(), token, payload)).statusCode).toBe(404);
    expect((await hook('not-a-rule', token, payload)).statusCode).toBe(404);
    expect(await issuesTitled(workspace.id, 'Printer on fire')).toHaveLength(0);

    const sent = await hook(ruleId, token, payload);
    expect(sent.statusCode).toBe(202);
    expect(sent.json().outcome).toBe('applied');
    const filed = await issuesTitled(workspace.id, 'Printer on fire');
    expect(filed).toHaveLength(1);
    expect(filed[0]!.description).toBe('Third floor, by the window');
    const [run] = await runsOf(ruleId);
    expect(run).toMatchObject({ outcome: 'applied', issueId: filed[0]!.id });
    // What was done is kept; what the payload said is not.
    expect(run!.note).not.toContain('Third floor');
  });

  test('a body over 64 KB is refused, and one that is not JSON is a bad request', async () => {
    const { workspace, ruleId, token } = await hooked();
    const huge = await hook(ruleId, token, { alert: { title: 'x'.repeat(70_000) } });
    expect(huge.statusCode).toBe(413);
    const garbled = await hook(ruleId, token, '{not json', { 'content-type': 'application/json' });
    expect(garbled.statusCode).toBe(400);
    expect(await runsOf(ruleId)).toHaveLength(0);
    expect(await issuesTitled(workspace.id, 'x'.repeat(200))).toHaveLength(0);
  });

  test('a payload with no title is a failed run, and the same delivery runs once', async () => {
    const { workspace, ruleId, token } = await hooked();
    const empty = await hook(ruleId, token, { alert: {} });
    expect(empty.json().outcome).toBe('failed');
    const headers = { 'idempotency-key': 'delivery-1' };
    const payload = { alert: { title: 'Disk nearly full' } };
    expect((await hook(ruleId, token, payload, headers)).json().outcome).toBe('applied');
    expect((await hook(ruleId, token, payload, headers)).json().outcome).toBe('already_run');
    expect(await issuesTitled(workspace.id, 'Disk nearly full')).toHaveLength(1);
    expect((await runsOf(ruleId)).map((r) => r.outcome).sort()).toEqual(['applied', 'failed']);
  });

  test('a new address turns the old one off, and turning it off turns off both', async () => {
    const { owner, workspace, ruleId, token } = await hooked();
    const path = `/workspaces/${workspace.id}/automations/${ruleId}/hook-token`;
    const rotated = await request(path, { method: 'POST', actor: owner });
    expect(rotated.statusCode).toBe(200);
    const fresh = rotated.json().token as string;
    expect(fresh).not.toBe(token);
    const payload = { alert: { title: 'After rotation' } };
    expect((await hook(ruleId, token, payload)).statusCode).toBe(404);
    expect((await hook(ruleId, fresh, payload)).statusCode).toBe(202);
    expect((await request(path, { method: 'DELETE', actor: owner })).statusCode).toBe(204);
    expect((await hook(ruleId, fresh, payload)).statusCode).toBe(404);
    // Changing the rule afterwards does not quietly make it a new address.
    const renamed = await request(`/workspaces/${workspace.id}/automations/${ruleId}`, {
      method: 'PATCH',
      actor: owner,
      payload: { name: 'Alerts, renamed' },
    });
    expect(renamed.json().webhookToken).toBeNull();
    expect(renamed.json().rule.webhookOn).toBe(false);
    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.entityId, ruleId));
    const types = trail.map((row) => row.eventType);
    expect(types).toContain('automation.hook_rotated');
    expect(types).toContain('automation.hook_revoked');
    for (const row of trail) expect(row.payload).not.toContain(fresh);
  });

  test('branches: the first that matches runs, else the otherwise', async () => {
    const { owner, workspace, project } = await setUp();
    const known = await file(owner, workspace.id, project.id, 'Checkout is slow');
    const made = await makeRule(owner, workspace.id, {
      trigger: 'webhook.received',
      conditions: [{ field: 'payload', path: 'alert.level', op: 'is', value: 'critical' }],
      action: { kind: 'file_issue', projectId: project.id, titlePath: 'alert.title' },
      branches: [
        {
          conditions: [{ field: 'payload', path: 'alert.level', op: 'is', value: 'low' }],
          actions: [{ kind: 'comment_by_key', keyPath: 'issue', body: 'Seen again, low.' }],
        },
        {
          conditions: [],
          actions: [{ kind: 'comment_by_key', keyPath: 'issue', bodyPath: 'note' }],
        },
      ],
    });
    expect(made.statusCode).toBe(201);
    const { rule, webhookToken } = made.json();
    const send = (alert: object, extra = {}) =>
      hook(rule.id, webhookToken, { alert, issue: known.key.toLowerCase(), ...extra });

    await send({ level: 'critical', title: 'Checkout is down' });
    await send({ level: 'low' });
    await send({ level: 'medium' }, { note: 'Medium this time.' });

    expect(await issuesTitled(workspace.id, 'Checkout is down')).toHaveLength(1);
    const { ownerDb } = await getHarness();
    const said = await ownerDb
      .select({ body: comments.body })
      .from(comments)
      .where(eq(comments.issueId, known.id));
    const bodies = said.map((c) => c.body).join('\n');
    expect(bodies).toContain('Seen again, low.');
    expect(bodies).toContain('Medium this time.');
    expect((await runsOf(rule.id)).map((r) => r.branch).sort()).toEqual([0, 1, 2]);
  });
});

describe('other workspaces', () => {
  test('a rule cannot name another workspace’s board', async () => {
    const mine = await setUp('Mine');
    const theirs = await setUp('Theirs');
    const made = await makeRule(mine.owner, mine.workspace.id, {
      trigger: 'webhook.received',
      action: { kind: 'file_issue', projectId: theirs.project.id, title: 'Sneaky' },
    });
    expect(made.statusCode).toBe(400);
    expect(made.json().error).toBe('not_a_board');
  });

  test('a payload naming another workspace’s issue comments on nothing', async () => {
    const mine = await setUp('Mine');
    const theirs = await setUp('Theirs');
    const target = await file(theirs.owner, theirs.workspace.id, theirs.project.id, 'Private');
    const made = await makeRule(mine.owner, mine.workspace.id, {
      trigger: 'webhook.received',
      action: { kind: 'comment_by_key', keyPath: 'issue', body: 'Hello from elsewhere' },
    });
    const { rule, webhookToken } = made.json();
    const sent = await hook(rule.id, webhookToken, { issue: target.key });
    expect(sent.json().outcome).toBe('failed');
    const { ownerDb } = await getHarness();
    expect(
      await ownerDb.select().from(comments).where(eq(comments.issueId, target.id)),
    ).toHaveLength(0);
  });

  test('one rule’s token does not open another rule’s address', async () => {
    const mine = await setUp('Mine');
    const theirs = await setUp('Theirs');
    const body = (projectId: string) => ({
      trigger: 'webhook.received',
      action: { kind: 'file_issue', projectId, title: 'Filed by a hook' },
    });
    const a = (await makeRule(mine.owner, mine.workspace.id, body(mine.project.id))).json();
    const b = (await makeRule(theirs.owner, theirs.workspace.id, body(theirs.project.id))).json();
    expect((await hook(b.rule.id, a.webhookToken, {})).statusCode).toBe(404);
    expect(await issuesTitled(theirs.workspace.id, 'Filed by a hook')).toHaveLength(0);
  });
});

describe('more triggers', () => {
  test('a customer asking for an issue sets off its rules', async () => {
    const { owner, workspace, project } = await setUp();
    await makeRule(owner, workspace.id, {
      trigger: 'issue.customer_request_added',
      action: { kind: 'set_priority', priority: 'HIGH' },
    });
    const asked = await file(owner, workspace.id, project.id, 'Export to PDF');
    const added = await request(
      `/workspaces/${workspace.id}/issues/${asked.id}/customer-requests`,
      { method: 'POST', actor: owner, payload: { name: 'Acme' } },
    );
    expect(added.statusCode).toBe(201);
    await drain();
    expect((await issuesTitled(workspace.id, 'Export to PDF'))[0]!.priority).toBe('HIGH');
  });

  test('a document renamed sets off a rule that looks at its title', async () => {
    const { owner, workspace, project } = await setUp();
    await makeRule(owner, workspace.id, {
      trigger: 'document.changed',
      conditions: [{ field: 'title', op: 'contains', value: 'launch' }],
      action: { kind: 'file_issue', projectId: project.id, title: 'Review the launch plan' },
    });
    const made = await request(`/workspaces/${workspace.id}/documents`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Plan' },
    });
    const documentId = made.json().document.id as string;
    const rename = async (title: string) => {
      const renamed = await request(`/workspaces/${workspace.id}/documents/${documentId}`, {
        method: 'PATCH',
        actor: owner,
        payload: { title },
      });
      expect(renamed.statusCode).toBe(200);
      await drain();
    };
    await rename('Notes');
    expect(await issuesTitled(workspace.id, 'Review the launch plan')).toHaveLength(0);
    await rename('Launch plan');
    expect(await issuesTitled(workspace.id, 'Review the launch plan')).toHaveLength(1);
  });
});

describe('trying a rule', () => {
  test('a sample payload shows the branch and what it would file, changing nothing', async () => {
    const { owner, workspace, project } = await setUp();
    const tried = await request(`/workspaces/${workspace.id}/automations/preview`, {
      method: 'POST',
      actor: owner,
      payload: {
        trigger: 'webhook.received',
        conditions: [{ field: 'payload', path: 'level', op: 'is', value: 'high' }],
        action: { kind: 'file_issue', projectId: project.id, titlePath: 'title' },
        sample: JSON.stringify({ level: 'HIGH', title: 'Queue backed up' }),
      },
    });
    expect(tried.statusCode).toBe(200);
    expect(tried.json()).toMatchObject({
      sampleOk: true,
      branch: 0,
      steps: [{ kind: 'file_issue', ok: true, text: 'Queue backed up' }],
    });
    expect(await issuesTitled(workspace.id, 'Queue backed up')).toHaveLength(0);
  });

  test('a schedule shows its next runs and what the next would move', async () => {
    const { owner, workspace, project } = await setUp();
    await file(owner, workspace.id, project.id, 'Stale thing');
    const tried = await request(`/workspaces/${workspace.id}/automations/preview`, {
      method: 'POST',
      actor: owner,
      payload: {
        trigger: 'schedule',
        schedule: { every: 'weekday', time: '08:30', timeZone: 'America/New_York' },
        action: {
          kind: 'move_matching',
          projectId: project.id,
          conditions: [{ field: 'title', op: 'contains', value: 'stale' }],
          status: 'CANCELED',
        },
      },
    });
    expect(tried.statusCode).toBe(200);
    const answer = tried.json();
    expect(answer.nextRuns).toHaveLength(3);
    expect(answer.steps[0]).toMatchObject({ kind: 'move_matching', ok: true, count: 1 });
    expect(answer.steps[0].issues[0].title).toBe('Stale thing');
  });
});
