import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Whether the feed has something new for you, for the dot on the phone's
 * Feed tab: a post by someone else since you last caught up, unless you
 * muted them, inside your own workspace only.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function team() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  return { owner, member, workspace };
}

const say = (actor: Actor, workspaceId: string, body: string) =>
  request(`/workspaces/${workspaceId}/posts`, { method: 'POST', actor, payload: { body } });

const newsFor = async (actor: Actor, workspaceId: string) =>
  request(`/workspaces/${workspaceId}/feed/news`, { actor });

const caughtUp = (actor: Actor, workspaceId: string) =>
  request(`/workspaces/${workspaceId}/feed/seen`, { method: 'POST', actor });

describe('something new on the feed', () => {
  test('a quiet feed has nothing new', async () => {
    const { member, workspace } = await team();
    const response = await newsFor(member, workspace.id);
    expect(response.statusCode).toBe(200);
    expect(response.json() as unknown).toEqual({ news: false });
  });

  test('someone else’s post is news until you catch up', async () => {
    const { owner, member, workspace } = await team();
    await say(owner, workspace.id, 'Shipped the new board');
    expect((await newsFor(member, workspace.id)).json() as unknown).toEqual({ news: true });

    await caughtUp(member, workspace.id);
    expect((await newsFor(member, workspace.id)).json() as unknown).toEqual({ news: false });

    await say(owner, workspace.id, 'And the calendar');
    expect((await newsFor(member, workspace.id)).json() as unknown).toEqual({ news: true });
  });

  test('your own posts are never news to you', async () => {
    const { member, workspace } = await team();
    await say(member, workspace.id, 'A note from me');
    expect((await newsFor(member, workspace.id)).json() as unknown).toEqual({ news: false });
  });

  test('a person you muted is not news', async () => {
    const { owner, member, workspace } = await team();
    const muted = await request(`/workspaces/${workspace.id}/mutes/${owner.id}`, {
      method: 'PUT',
      actor: member,
    });
    expect(muted.statusCode).toBeLessThan(300);
    await say(owner, workspace.id, 'Loud news');
    expect((await newsFor(member, workspace.id)).json() as unknown).toEqual({ news: false });
  });

  test('another workspace’s posts are not news here, and strangers are turned away', async () => {
    const { owner, member, workspace } = await team();
    const other = await createWorkspace(owner, 'Elsewhere');
    await addMember(owner, other.id, member, 'MEMBER');
    await say(owner, other.id, 'Over there');
    expect((await newsFor(member, workspace.id)).json() as unknown).toEqual({ news: false });

    const stranger = await createActor('Stranger');
    expect((await newsFor(stranger, workspace.id)).statusCode).toBe(404);
  });
});
