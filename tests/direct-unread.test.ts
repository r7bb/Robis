import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { directWorkspace, say, startWith } from './direct-harness.ts';
import { type Actor, closeHarness, request, resetDatabase } from './harness.ts';

/**
 * Mark a conversation unread from one of its messages, to come back to it:
 * that message and what came after count as unread again, for you alone.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function unreadOf(actor: Actor, workspaceId: string) {
  const list = await request(`/workspaces/${workspaceId}/direct`, { actor });
  return list.json().conversations[0].unread as number;
}

async function readAll(actor: Actor, ws: string, id: string) {
  const read = await request(`/workspaces/${ws}/direct/${id}/read`, { method: 'PUT', actor });
  expect(read.statusCode).toBe(200);
}

describe('marking unread from a message', () => {
  test('it and what came after count again, as the answer says', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, 'One');
    const second = await say(sam, workspace.id, id, 'Two');
    await say(sam, workspace.id, id, 'Three');
    await readAll(ana, workspace.id, id);
    expect(await unreadOf(ana, workspace.id)).toBe(0);

    const marked = await request(`/workspaces/${workspace.id}/direct/${id}/unread`, {
      method: 'PUT',
      actor: ana,
      payload: { messageId: second.id },
    });
    expect(marked.statusCode).toBe(200);
    expect(marked.json().unread).toBe(2);
    expect(await unreadOf(ana, workspace.id)).toBe(2);
    // Theirs alone: the other person's place does not move.
    expect(await unreadOf(sam, workspace.id)).toBe(0);
  });

  test('your own words never count, even from the first message', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const first = await say(ana, workspace.id, id, 'Mine');
    await say(sam, workspace.id, id, 'Theirs');
    await readAll(ana, workspace.id, id);
    const marked = await request(`/workspaces/${workspace.id}/direct/${id}/unread`, {
      method: 'PUT',
      actor: ana,
      payload: { messageId: first.id },
    });
    expect(marked.json().unread).toBe(1);
  });

  test('reading it again clears it', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const only = await say(sam, workspace.id, id, 'Come back to this');
    await readAll(ana, workspace.id, id);
    await request(`/workspaces/${workspace.id}/direct/${id}/unread`, {
      method: 'PUT',
      actor: ana,
      payload: { messageId: only.id },
    });
    expect(await unreadOf(ana, workspace.id)).toBe(1);
    await readAll(ana, workspace.id, id);
    expect(await unreadOf(ana, workspace.id)).toBe(0);
  });

  test('a message from another conversation is not found, and nothing moves', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const ours = await startWith(sam, workspace.id, ana);
    const theirs = await startWith(owner, workspace.id, sam);
    const elsewhere = await say(owner, workspace.id, theirs, 'Not yours');
    await say(sam, workspace.id, ours, 'Hello');
    await readAll(ana, workspace.id, ours);
    const marked = await request(`/workspaces/${workspace.id}/direct/${ours}/unread`, {
      method: 'PUT',
      actor: ana,
      payload: { messageId: elsewhere.id },
    });
    expect(marked.statusCode).toBe(404);
    expect(await unreadOf(ana, workspace.id)).toBe(0);
  });
});
