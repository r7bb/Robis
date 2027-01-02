import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, automationRules } from '@robis/database';
import { and, eq } from 'drizzle-orm';
import {
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Automation rules name a label by its words. Renaming or merging the label
 * makes the rules naming it name the new words, in the same change, so a
 * rule keeps firing; the Labels page counts the rules naming each label.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Label = { id: string; name: string; rules: number };

async function setUp() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const base = `/workspaces/${workspace.id}`;
  const make = async (name: string) =>
    (
      await request(`${base}/labels`, {
        method: 'POST',
        actor: owner,
        payload: { name, colour: 'rose' },
      })
    ).json().label as Label;
  const rule = async (name: string, labelName: string) => {
    const made = await request(`${base}/automations`, {
      method: 'POST',
      actor: owner,
      payload: {
        name,
        trigger: 'issue.label_added',
        conditions: [{ field: 'label', op: 'is', value: labelName }],
        action: { kind: 'set_priority', priority: 'HIGH' },
        branches: [
          {
            conditions: [{ field: 'title', op: 'contains', value: labelName }],
            actions: [
              {
                kind: 'move_matching',
                projectId: project.id,
                conditions: [{ field: 'label', op: 'is', value: labelName }],
                status: 'TODO',
              },
            ],
          },
        ],
      },
    });
    expect(made.statusCode).toBe(201);
    return made.json().rule.id as string;
  };
  const stored = async (ruleId: string) => {
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ conditions: automationRules.conditions, branches: automationRules.branches })
      .from(automationRules)
      .where(eq(automationRules.id, ruleId));
    return JSON.stringify(row);
  };
  const list = async () =>
    (await request(`${base}/labels?with=rules`, { actor: owner })).json().labels as Label[];
  return { owner, workspace, base, make, rule, stored, list };
}

describe('rules naming a label', () => {
  test('are counted on the labels list, in any case they were written', async () => {
    const { make, rule, list } = await setUp();
    await make('Bug');
    await make('Infra');
    await rule('Bugs first', 'bug');
    await rule('Bugs again', 'BUG');
    expect((await list()).map((l) => [l.name, l.rules])).toEqual([
      ['Bug', 2],
      ['Infra', 0],
    ]);
  });

  test('are only counted when asked, as the pickers that refetch the list do not need them', async () => {
    const { owner, base, make, rule } = await setUp();
    await make('Bug');
    await rule('Bugs first', 'Bug');
    const plain = (await request(`${base}/labels`, { actor: owner })).json().labels as Label[];
    expect(plain.map((l) => l.rules)).toEqual([0]);
  });

  test('follow a rename, in conditions and in a Move matching action, words in titles left alone', async () => {
    const { owner, base, make, rule, stored, list, workspace } = await setUp();
    const bug = await make('Bug');
    const ruleId = await rule('Bugs first', 'Bug');
    const renamed = await request(`${base}/labels/${bug.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { name: 'Defect' },
    });
    expect(renamed.statusCode).toBe(200);
    const after = await stored(ruleId);
    expect(after).toContain('{"op":"is","field":"label","value":"Defect"}');
    expect(after).not.toContain('"field":"label","value":"Bug"');
    // A title condition is words, not the label.
    expect(after).toContain('"value":"Bug"');
    expect((await list()).find((l) => l.id === bug.id)?.rules).toBe(1);
    const { ownerDb } = await getHarness();
    const [audit] = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.workspaceId, workspace.id), eq(auditEvents.eventType, 'label.updated')),
      );
    const [history] = await ownerDb
      .select({ payload: auditEvents.payload, entityId: auditEvents.entityId })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'automation.updated'),
        ),
      );
    // The rule's own history says why it changed.
    expect(history?.entityId).toBe(ruleId);
    expect(JSON.parse(String(history?.payload))).toMatchObject({
      name: 'Bugs first',
      fields: ['conditions'],
      label: { from: 'Bug', to: 'Defect' },
    });
    const [touched] = await ownerDb
      .select({ createdAt: automationRules.createdAt, updatedAt: automationRules.updatedAt })
      .from(automationRules)
      .where(eq(automationRules.id, ruleId));
    expect(touched!.updatedAt.getTime()).toBeGreaterThan(touched!.createdAt.getTime());
    expect(JSON.parse(String(audit?.payload))).toMatchObject({
      from: 'Bug',
      name: 'Defect',
      rules: 1,
    });
  });

  test('name the kept label after a merge', async () => {
    const { owner, base, make, rule, stored } = await setUp();
    const defect = await make('Defect');
    const bug = await make('Bug');
    const ruleId = await rule('Defects first', 'defect');
    const merged = await request(`${base}/labels/${defect.id}/merge`, {
      method: 'POST',
      actor: owner,
      payload: { into: bug.id },
    });
    expect(merged.statusCode).toBe(200);
    expect(await stored(ruleId)).toContain('"field":"label","value":"Bug"');
  });

  test('in another workspace are left alone', async () => {
    const { owner, base, make } = await setUp();
    const other = await createWorkspace(owner, 'Other');
    const otherRule = await request(`/workspaces/${other.id}/automations`, {
      method: 'POST',
      actor: owner,
      payload: {
        name: 'Theirs',
        trigger: 'issue.label_added',
        conditions: [{ field: 'label', op: 'is', value: 'Bug' }],
        action: { kind: 'set_priority', priority: 'HIGH' },
      },
    });
    const bug = await make('Bug');
    await request(`${base}/labels/${bug.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { name: 'Defect' },
    });
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ conditions: automationRules.conditions })
      .from(automationRules)
      .where(eq(automationRules.id, otherRule.json().rule.id));
    expect(JSON.stringify(row?.conditions)).toContain('"value":"Bug"');
  });
});
