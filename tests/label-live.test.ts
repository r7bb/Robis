import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { REALTIME_CHANNEL, type ServerEvent } from '@robis/shared';
import postgres from 'postgres';
import {
  closeHarness,
  createActor,
  createWorkspace,
  request,
  resetDatabase,
  TEST_URL,
} from './harness.ts';

/**
 * A label made, changed or deleted is heard at once by every open page in
 * its workspace, so a board shows the new name or colour without a reload.
 */

let listener: postgres.Sql;
const heard: ServerEvent[] = [];

beforeAll(async () => {
  listener = postgres(TEST_URL, { max: 1, prepare: false, onnotice: () => {} });
  await listener.listen(REALTIME_CHANNEL, (payload) => {
    heard.push((JSON.parse(payload) as { event: ServerEvent }).event);
  });
});
beforeEach(async () => {
  await resetDatabase();
  heard.length = 0;
});
afterAll(async () => {
  await listener.end({ timeout: 5 });
  await closeHarness();
});

async function labelEvents(workspaceId: string, count: number) {
  const deadline = Date.now() + 2000;
  const mine = () =>
    heard.filter((e) => e.type === 'label.changed' && e.workspaceId === workspaceId);
  while (mine().length < count && Date.now() < deadline) await Bun.sleep(10);
  return mine();
}

describe('labels, live', () => {
  test('making, changing and deleting a label each tell the workspace', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const base = `/workspaces/${workspace.id}/labels`;
    const made = await request(base, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Infra', colour: 'sky' },
    });
    const id = made.json().label.id as string;
    await request(`${base}/${id}`, { method: 'PATCH', actor: owner, payload: { colour: 'rose' } });
    await request(`${base}/${id}`, { method: 'DELETE', actor: owner });

    const events = await labelEvents(workspace.id, 3);
    expect(events).toHaveLength(3);
    expect(events[0]).toEqual({
      type: 'label.changed',
      workspaceId: workspace.id,
      actorId: owner.id,
    });
  });

  test('a refused change tells nobody', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const base = `/workspaces/${workspace.id}/labels`;
    await request(base, { method: 'POST', actor: owner, payload: { name: 'Bug', colour: 'rose' } });
    const other = await request(base, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Infra', colour: 'sky' },
    });
    // Both makings heard first, so a late one is not taken for the refusal.
    await labelEvents(workspace.id, 2);
    heard.length = 0;
    const clash = await request(`${base}/${other.json().label.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { name: 'bug' },
    });
    expect(clash.statusCode).toBe(409);
    await Bun.sleep(200);
    expect(heard.filter((e) => e.type === 'label.changed')).toHaveLength(0);
  });
});
