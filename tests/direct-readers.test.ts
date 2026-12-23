import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { directWorkspace, joined, say, startWith } from './direct-harness.ts';
import {
  type Actor,
  closeHarness,
  createActor,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Read receipts in direct messages, from the read places conversations
 * already keep: who else in it has read how far, and nobody who left, is
 * blocked either way, or is not in it at all.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Reader = { userId: string; lastReadAt: string };

const readersOf = (actor: Actor, workspaceId: string, conversationId: string) =>
  request(`/workspaces/${workspaceId}/direct/${conversationId}/readers`, { actor });

async function readers(actor: Actor, workspaceId: string, conversationId: string) {
  const response = await readersOf(actor, workspaceId, conversationId);
  expect(response.statusCode).toBe(200);
  return response.json().readers as Reader[];
}

async function readAll(actor: Actor, workspaceId: string, conversationId: string) {
  const read = await request(`/workspaces/${workspaceId}/direct/${conversationId}/read`, {
    method: 'PUT',
    actor,
  });
  expect(read.statusCode).toBe(200);
}

describe('direct read receipts', () => {
  test('list the other person once they have read, never yourself', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const sent = (await say(sam, workspace.id, id, 'Seen this?')) as { createdAt?: string };
    // Sam's own message counts as read by Sam, but Sam never reads about Sam.
    expect(await readers(sam, workspace.id, id)).toEqual([]);

    await readAll(ana, workspace.id, id);
    const listed = await readers(sam, workspace.id, id);
    expect(listed.map((reader) => reader.userId)).toEqual([ana.id]);
    expect(Date.parse(listed[0]!.lastReadAt)).toBeGreaterThanOrEqual(
      Date.parse(sent.createdAt ?? ''),
    );
    // And the other way: Sam's place, from sending, is Ana's to read.
    expect((await readers(ana, workspace.id, id)).map((reader) => reader.userId)).toEqual([sam.id]);
  });

  test('in a group, leave out whoever left it', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const bo = await joined(owner, workspace.id, 'Bo', 'MEMBER');
    const id = await startWith(sam, workspace.id, ana, bo);
    await say(sam, workspace.id, id, 'All here?');
    await readAll(ana, workspace.id, id);
    await readAll(bo, workspace.id, id);
    expect((await readers(sam, workspace.id, id)).map((r) => r.userId).sort()).toEqual(
      [ana.id, bo.id].sort(),
    );

    const left = await request(`/workspaces/${workspace.id}/direct/${id}/leave`, {
      method: 'POST',
      actor: bo,
    });
    expect(left.statusCode).toBe(204);
    expect((await readers(sam, workspace.id, id)).map((r) => r.userId)).toEqual([ana.id]);
  });

  test('a block, either way, stops reads reaching each other', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const bo = await joined(owner, workspace.id, 'Bo', 'MEMBER');
    const id = await startWith(sam, workspace.id, ana, bo);
    await say(sam, workspace.id, id, 'Morning');
    await readAll(ana, workspace.id, id);
    await readAll(bo, workspace.id, id);

    const blocked = await request(`/workspaces/${workspace.id}/direct/blocks/${sam.id}`, {
      method: 'PUT',
      actor: ana,
    });
    expect(blocked.statusCode).toBe(204);
    // Sam no longer learns when Ana reads, nor Ana when Sam does; Bo is untouched.
    expect((await readers(sam, workspace.id, id)).map((r) => r.userId)).toEqual([bo.id]);
    expect((await readers(ana, workspace.id, id)).map((r) => r.userId)).toEqual([bo.id]);
  });

  test('is the same 404 for anyone not in it, and for another workspace', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, 'Just us');
    await readAll(ana, workspace.id, id);

    // The owner is a member here, but not in this conversation.
    const asked = await readersOf(owner, workspace.id, id);
    expect(asked.statusCode).toBe(404);

    const outsider = await createActor('Outsider');
    const theirs = await createWorkspace(outsider);
    expect((await readersOf(outsider, workspace.id, id)).statusCode).toBe(404);
    expect((await readersOf(outsider, theirs.id, id)).statusCode).toBe(404);
    // A participant asking through another workspace finds nothing either.
    expect((await readersOf(sam, theirs.id, id)).statusCode).toBe(404);
  });
});
