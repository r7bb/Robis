import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, issueFieldValues } from '@robis/database';
import { eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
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
 * A board's own fields: added, changed, ordered and deleted by whoever may
 * set the board's rules, read by anyone who may read the board. Each issue
 * on it holds a value for each, checked by kind, set and cleared through
 * the issue's own update; a required one stops a move to Done while empty.
 * The Trash brings values back, and a deleted account's name leaves every
 * person field.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Field = {
  id: string;
  projectId: string;
  name: string;
  kind: string;
  options: { id: string; name: string; colour: string }[];
  min: number | null;
  max: number | null;
  required: boolean;
  onCard: boolean;
  position: number;
  issues: number;
};
type Issue = { id: string; status: string; fields: Record<string, unknown> };

async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string, extra: object = {}) =>
    (
      await request(`${ws}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title, ...extra },
      })
    ).json<{ issue: Issue }>().issue;
  return { owner, workspace, project, ws, file };
}

const add = (actor: Actor, ws: string, projectId: string, payload: object) =>
  request(`${ws}/projects/${projectId}/fields`, { method: 'POST', actor, payload });

async function made(actor: Actor, ws: string, projectId: string, payload: object) {
  const answer = await add(actor, ws, projectId, payload);
  expect(answer.statusCode).toBe(201);
  return answer.json<{ field: Field }>().field;
}

const listOf = async (actor: Actor, ws: string, projectId: string) =>
  (await request(`${ws}/projects/${projectId}/fields`, { actor })).json<{ fields: Field[] }>()
    .fields;

const patch = (actor: Actor, ws: string, issueId: string, payload: object) =>
  request(`${ws}/issues/${issueId}`, { method: 'PATCH', actor, payload });

const issueOf = async (actor: Actor, ws: string, issueId: string) =>
  (await request(`${ws}/issues/${issueId}`, { actor })).json<{ issue: Issue }>().issue;

async function trailOf(workspaceId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ type: auditEvents.eventType, payload: auditEvents.payload })
    .from(auditEvents)
    .where(eq(auditEvents.workspaceId, workspaceId));
  return rows.map((row) => ({ type: row.type, payload: JSON.parse(row.payload) }));
}

async function storedValues(issueId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({ fieldId: issueFieldValues.fieldId, value: issueFieldValues.value })
    .from(issueFieldValues)
    .where(eq(issueFieldValues.issueId, issueId));
}

const errorOf = (answer: { json: <T>() => T }) => answer.json<{ error: string }>().error;

describe('a board’s own fields', () => {
  test('add, change, order and delete them, each recorded', async () => {
    const { owner, workspace, project, ws, file } = await board();
    const goal = await made(owner, ws, project.id, { name: '  Sprint goal ', kind: 'text' });
    expect(goal).toMatchObject({
      projectId: project.id,
      name: 'Sprint goal',
      kind: 'text',
      options: [],
      required: false,
      onCard: false,
      position: 0,
      issues: 0,
    });
    const tier = await made(owner, ws, project.id, {
      name: 'Customer tier',
      kind: 'select',
      options: [
        { name: 'Gold', colour: 'amber' },
        { name: 'Silver', colour: 'slate' },
      ],
      onCard: true,
    });
    expect(tier.options.map((o) => o.name)).toEqual(['Gold', 'Silver']);
    expect(tier.position).toBe(1);

    // A name is the board's once, whatever its case; a blank one is refused.
    const again = await add(owner, ws, project.id, { name: 'SPRINT GOAL', kind: 'number' });
    expect(again.statusCode).toBe(409);
    expect(errorOf(again)).toBe('field_exists');
    expect((await add(owner, ws, project.id, { name: '  ', kind: 'text' })).statusCode).toBe(400);
    // Choices only for a kind that offers them; bounds only for a number.
    const odd = await add(owner, ws, project.id, {
      name: 'Odd',
      kind: 'text',
      options: [{ name: 'A', colour: 'sky' }],
    });
    expect(errorOf(odd)).toBe('bad_options');
    expect(errorOf(await add(owner, ws, project.id, { name: 'Odd', kind: 'date', min: 1 }))).toBe(
      'bad_bounds',
    );

    // A choice taken off goes from every issue's value.
    const gold = tier.options.find((o) => o.name === 'Gold')!;
    const silver = tier.options.find((o) => o.name === 'Silver')!;
    const issue = await file('Renew the contract');
    expect((await patch(owner, ws, issue.id, { fields: { [tier.id]: gold.id } })).statusCode).toBe(
      200,
    );
    const changed = await request(`${ws}/fields/${tier.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: {
        name: 'Tier',
        options: [
          { id: silver.id, name: 'Silver', colour: 'slate' },
          { name: 'Bronze', colour: 'rose' },
        ],
      },
    });
    expect(changed.statusCode).toBe(200);
    const after = changed.json<{ field: Field }>().field;
    expect(after.name).toBe('Tier');
    expect(after.options.map((o) => o.name)).toEqual(['Silver', 'Bronze']);
    expect(after.options[0]!.id).toBe(silver.id);
    expect((await issueOf(owner, ws, issue.id)).fields).toEqual({});

    const ordered = await request(`${ws}/projects/${project.id}/fields/order`, {
      method: 'PUT',
      actor: owner,
      payload: { fieldIds: [tier.id, goal.id] },
    });
    expect(ordered.statusCode).toBe(200);
    expect((await listOf(owner, ws, project.id)).map((f) => f.id)).toEqual([tier.id, goal.id]);
    const stale = await request(`${ws}/projects/${project.id}/fields/order`, {
      method: 'PUT',
      actor: owner,
      payload: { fieldIds: [goal.id] },
    });
    expect(errorOf(stale)).toBe('stale_order');

    await patch(owner, ws, issue.id, { fields: { [goal.id]: 'Ship it' } });
    expect(
      (await request(`${ws}/fields/${goal.id}`, { method: 'DELETE', actor: owner })).statusCode,
    ).toBe(204);
    expect(await storedValues(issue.id)).toEqual([]);

    const types = (await trailOf(workspace.id)).map((e) => e.type);
    for (const type of [
      'board_field.created',
      'board_field.updated',
      'board_field.reordered',
      'board_field.deleted',
      'issue.field_set',
    ]) {
      expect(types).toContain(type);
    }
  });

  test('two on the cards at most, and twenty five on a board', async () => {
    const { owner, project, ws } = await board();
    await made(owner, ws, project.id, { name: 'One', kind: 'text', onCard: true });
    await made(owner, ws, project.id, { name: 'Two', kind: 'text', onCard: true });
    const third = await add(owner, ws, project.id, { name: 'Three', kind: 'text', onCard: true });
    expect(errorOf(third)).toBe('too_many_on_card');
    for (let n = 3; n <= 25; n++)
      await made(owner, ws, project.id, { name: `F${n}`, kind: 'text' });
    const over = await add(owner, ws, project.id, { name: 'Too many', kind: 'text' });
    expect(errorOf(over)).toBe('too_many');
  });

  test('another workspace’s field is not found, and another board’s is refused on an issue', async () => {
    const { owner, project, ws, file, workspace } = await board();
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const theirBoard = await createProject(stranger, theirs.id);
    const theirField = await made(stranger, `/workspaces/${theirs.id}`, theirBoard.id, {
      name: 'Secret',
      kind: 'text',
    });
    const renamed = await request(`${ws}/fields/${theirField.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { name: 'Mine now' },
    });
    expect(renamed.statusCode).toBe(404);
    expect(
      (await request(`${ws}/fields/${theirField.id}`, { method: 'DELETE', actor: owner }))
        .statusCode,
    ).toBe(404);

    const issue = await file('Mine');
    const refused = await patch(owner, ws, issue.id, { fields: { [theirField.id]: 'x' } });
    expect(refused.statusCode).toBe(400);
    expect(errorOf(refused)).toBe('bad_field');

    // Another board in the same workspace: refused too.
    const other = await createProject(owner, workspace.id, 'Other board');
    const otherField = await made(owner, ws, other.id, { name: 'Elsewhere', kind: 'text' });
    expect(errorOf(await patch(owner, ws, issue.id, { fields: { [otherField.id]: 'x' } }))).toBe(
      'bad_field',
    );
    expect(project.id).not.toBe(other.id);
  });
});

describe('an issue’s values', () => {
  test('each kind is checked, kept and shown on the issue and the board', async () => {
    const { owner, workspace, project, ws, file } = await board();
    const size = await made(owner, ws, project.id, {
      name: 'Size',
      kind: 'number',
      min: 0,
      max: 10,
    });
    const tier = await made(owner, ws, project.id, {
      name: 'Tier',
      kind: 'select',
      options: [{ name: 'Gold', colour: 'amber' }],
    });
    const areas = await made(owner, ws, project.id, {
      name: 'Areas',
      kind: 'multi_select',
      options: [
        { name: 'Web', colour: 'sky' },
        { name: 'API', colour: 'violet' },
      ],
    });
    const signed = await made(owner, ws, project.id, { name: 'Signed', kind: 'checkbox' });
    const link = await made(owner, ws, project.id, { name: 'Design', kind: 'url' });
    const day = await made(owner, ws, project.id, { name: 'Launch', kind: 'date' });
    const issue = await file('Launch the site');

    const bad = [
      { [size.id]: 11 },
      { [size.id]: 'five' },
      { [tier.id]: '00000000-0000-4000-8000-000000000000' },
      { [link.id]: 'javascript:alert(1)' },
      { [day.id]: '2026-02-30' },
      { [signed.id]: 'yes' },
    ];
    for (const fields of bad) {
      const refused = await patch(owner, ws, issue.id, { fields });
      expect(refused.statusCode).toBe(400);
    }

    const [web, api] = areas.options;
    const set = await patch(owner, ws, issue.id, {
      fields: {
        [size.id]: 2.5,
        [tier.id]: tier.options[0]!.id,
        [areas.id]: [api!.id, web!.id, api!.id],
        [signed.id]: true,
        [link.id]: ' https://example.com/design ',
        [day.id]: '2026-12-31',
      },
    });
    expect(set.statusCode).toBe(200);
    const values = set.json<{ issue: Issue }>().issue.fields;
    expect(values).toEqual({
      [size.id]: 2.5,
      [tier.id]: tier.options[0]!.id,
      // Each once, in the field's order.
      [areas.id]: [web!.id, api!.id],
      [signed.id]: true,
      [link.id]: 'https://example.com/design',
      [day.id]: '2026-12-31',
    });
    expect((await issueOf(owner, ws, issue.id)).fields).toEqual(values);
    const listed = (await request(`${ws}/projects/${project.id}/issues`, { actor: owner })).json<{
      issues: Issue[];
    }>().issues;
    expect(listed.find((i) => i.id === issue.id)?.fields).toEqual(values);

    // Unticking, or an empty value, clears it; null too.
    const cleared = await patch(owner, ws, issue.id, {
      fields: { [signed.id]: false, [areas.id]: [], [size.id]: null },
    });
    expect(Object.keys(cleared.json<{ issue: Issue }>().issue.fields).sort()).toEqual(
      [tier.id, link.id, day.id].sort(),
    );

    // Set and cleared, on the issue's history: a choice by its name.
    const trail = await trailOf(workspace.id);
    const tierSet = trail.find(
      (e) => e.type === 'issue.field_set' && e.payload.fieldId === tier.id,
    );
    expect(tierSet?.payload).toMatchObject({ field: 'Tier', kind: 'select', value: 'Gold' });
    const linkSet = trail.find(
      (e) => e.type === 'issue.field_set' && e.payload.fieldId === link.id,
    );
    // A link's words are never copied into the trail.
    expect(linkSet?.payload.value).toBeNull();
    expect(trail.some((e) => e.type === 'issue.field_cleared')).toBe(true);
    const history = (await request(`${ws}/issues/${issue.id}/history`, { actor: owner })).json<{
      changes: { eventType: string; field: string | null; value: string | null }[];
    }>().changes;
    expect(history).toContainEqual(
      expect.objectContaining({ eventType: 'issue.field_set', field: 'Tier', value: 'Gold' }),
    );
  });

  test('the board lists its issues by a choice, a person or a tick', async () => {
    const { owner, workspace, project, ws, file } = await board();
    const tier = await made(owner, ws, project.id, {
      name: 'Tier',
      kind: 'select',
      options: [
        { name: 'Gold', colour: 'amber' },
        { name: 'Silver', colour: 'slate' },
      ],
    });
    const signed = await made(owner, ws, project.id, { name: 'Signed', kind: 'checkbox' });
    const note = await made(owner, ws, project.id, { name: 'Note', kind: 'text' });
    const gold = await file('Gold one', { fields: { [tier.id]: tier.options[0]!.id } });
    const silver = await file('Silver one', {
      fields: { [tier.id]: tier.options[1]!.id, [signed.id]: true },
    });
    const none = await file('No tier');
    const list = async (query: string) =>
      (await request(`${ws}/projects/${project.id}/issues?${query}`, { actor: owner }))
        .json<{ issues: Issue[] }>()
        .issues.map((i) => i.id);

    expect(await list(`field=${tier.id}&fieldValue=${tier.options[0]!.id}`)).toEqual([gold.id]);
    expect(await list(`field=${tier.id}&fieldValue=none`)).toEqual([none.id]);
    expect(await list(`field=${signed.id}&fieldValue=true`)).toEqual([silver.id]);
    expect((await list(`field=${signed.id}&fieldValue=false`)).sort()).toEqual(
      [gold.id, none.id].sort(),
    );
    const byText = await request(
      `${ws}/projects/${project.id}/issues?field=${note.id}&fieldValue=true`,
      { actor: owner },
    );
    expect(byText.statusCode).toBe(400);
    expect(workspace.id).toBeTruthy();
  });

  test('a person must be a member of the workspace', async () => {
    const { owner, workspace, project, ws, file } = await board();
    const reviewer = await made(owner, ws, project.id, { name: 'Reviewer', kind: 'person' });
    const member = await createActor('Member');
    await addMember(owner, workspace.id, member, 'MEMBER');
    const outsider = await createActor('Outsider');
    const issue = await file('Review it');

    const refused = await patch(owner, ws, issue.id, { fields: { [reviewer.id]: outsider.id } });
    expect(refused.statusCode).toBe(400);
    expect(errorOf(refused)).toBe('bad_person');
    const set = await patch(owner, ws, issue.id, { fields: { [reviewer.id]: member.id } });
    expect(set.statusCode).toBe(200);
    expect(set.json<{ issue: Issue }>().issue.fields).toEqual({ [reviewer.id]: member.id });
  });

  test('a required field stops a move to Done while it is empty', async () => {
    const { owner, project, ws, file } = await board();
    const signed = await made(owner, ws, project.id, {
      name: 'Signed off by',
      kind: 'text',
      required: true,
    });
    const issue = await file('Ship it');

    const refused = await patch(owner, ws, issue.id, { status: 'DONE' });
    expect(refused.statusCode).toBe(400);
    expect(errorOf(refused)).toBe('field_required');
    expect((await issueOf(owner, ws, issue.id)).status).not.toBe('DONE');
    // Other moves are not held up.
    expect((await patch(owner, ws, issue.id, { status: 'IN_REVIEW' })).statusCode).toBe(200);

    // Filled in the same change, it may move.
    const done = await patch(owner, ws, issue.id, {
      status: 'DONE',
      fields: { [signed.id]: 'Ada' },
    });
    expect(done.statusCode).toBe(200);
    expect(done.json<{ issue: Issue }>().issue.status).toBe('DONE');

    // Filed straight into Done: only with a value.
    const filed = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Already done', status: 'DONE' },
    });
    expect(filed.statusCode).toBe(400);
    expect(errorOf(filed)).toBe('field_required');
    const withValue = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Already done', status: 'DONE', fields: { [signed.id]: 'Ada' } },
    });
    expect(withValue.statusCode).toBe(201);

    // Several at once: one missing it is left, and said why.
    const other = await file('Ship this too');
    const bulk = await request(`${ws}/issues/bulk`, {
      method: 'POST',
      actor: owner,
      payload: { issueIds: [other.id], change: { kind: 'status', status: 'DONE' } },
    });
    expect(bulk.statusCode).toBe(200);
    expect(bulk.json<{ skipped: { id: string; reason: string }[] }>().skipped).toEqual([
      { id: other.id, reason: 'field_required' },
    ]);
  });

  test('a guest reads them but cannot manage them, nor set a value', async () => {
    const { owner, workspace, project, ws, file } = await board();
    const goal = await made(owner, ws, project.id, { name: 'Goal', kind: 'text' });
    const issue = await file('Plan it');
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');

    expect((await listOf(guest, ws, project.id)).map((f) => f.name)).toEqual(['Goal']);
    expect((await add(guest, ws, project.id, { name: 'Mine', kind: 'text' })).statusCode).toBe(403);
    expect(
      (
        await request(`${ws}/fields/${goal.id}`, {
          method: 'PATCH',
          actor: guest,
          payload: { name: 'Mine' },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await request(`${ws}/fields/${goal.id}`, { method: 'DELETE', actor: guest })).statusCode,
    ).toBe(403);
    expect((await patch(guest, ws, issue.id, { fields: { [goal.id]: 'x' } })).statusCode).toBe(403);
  });
});

describe('values and the Trash', () => {
  test('a deleted issue comes back with its values, less a field deleted meanwhile', async () => {
    const { owner, project, ws, file } = await board();
    const goal = await made(owner, ws, project.id, { name: 'Goal', kind: 'text' });
    const tier = await made(owner, ws, project.id, {
      name: 'Tier',
      kind: 'select',
      options: [{ name: 'Gold', colour: 'amber' }],
    });
    const issue = await file('Keep me', {
      fields: { [goal.id]: 'Launch', [tier.id]: tier.options[0]!.id },
    });
    expect(
      (await request(`${ws}/issues/${issue.id}`, { method: 'DELETE', actor: owner })).statusCode,
    ).toBe(204);
    expect(await storedValues(issue.id)).toEqual([]);
    expect(
      (await request(`${ws}/fields/${tier.id}`, { method: 'DELETE', actor: owner })).statusCode,
    ).toBe(204);

    const back = await request(`${ws}/trash/${issue.id}/restore`, {
      method: 'POST',
      actor: owner,
    });
    expect(back.statusCode).toBe(200);
    expect((await issueOf(owner, ws, issue.id)).fields).toEqual({ [goal.id]: 'Launch' });
  });
});

describe('a deleted account', () => {
  test('leaves every person field that named it', async () => {
    const { owner, workspace, project, ws, file } = await board();
    const reviewer = await made(owner, ws, project.id, { name: 'Reviewer', kind: 'person' });
    const goal = await made(owner, ws, project.id, { name: 'Goal', kind: 'text' });
    const leaving = await createActor('Leaving');
    await addMember(owner, workspace.id, leaving, 'MEMBER');
    const issue = await file('Review it', {
      fields: { [reviewer.id]: leaving.id, [goal.id]: 'Launch' },
    });

    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: leaving,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    expect((await issueOf(owner, ws, issue.id)).fields).toEqual({ [goal.id]: 'Launch' });
  });
});
