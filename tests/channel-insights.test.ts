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
 * A room's insights: messages a day for two weeks, its most-reacted messages
 * and who writes most there, for anyone who may read the room.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Insights = {
  days: { day: string; count: number }[];
  top: { messageId: string; authorName: string; excerpt: string; reactions: number }[];
  people: { userId: string; name: string; messages: number }[];
};

async function setup() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const base = `/workspaces/${workspace.id}`;
  const channel = (
    await request(`${base}/channels`, { method: 'POST', actor: owner, payload: { name: 'team' } })
  ).json().channel as { id: string };
  const say = async (body: string, actor: Actor) =>
    (
      await request(`${base}/channels/${channel.id}/messages`, {
        method: 'POST',
        actor,
        payload: { body },
      })
    ).json().message as { id: string };
  const react = (actor: Actor, messageId: string, reaction: string) =>
    request(`${base}/messages/${messageId}/reactions/${reaction}`, { method: 'PUT', actor });
  const insights = async (actor: Actor) =>
    request(`${base}/channels/${channel.id}/insights`, { actor });
  return { owner, member, guest, base, channel, say, react, insights };
}

describe('a room’s insights', () => {
  test('messages a day, the most-reacted, and who writes most', async () => {
    const { owner, member, guest, say, react, insights } = await setup();
    const loved = await say('Ship it on Friday', owner);
    const liked = await say('The release notes are drafted', member);
    await say('Lunch?', member);
    await say('Coffee first', member);
    for (const [actor, reaction] of [
      [owner, 'love'],
      [member, 'love'],
      [guest, 'party'],
    ] as const) {
      expect((await react(actor, loved.id, reaction)).statusCode).toBe(200);
    }
    await react(owner, liked.id, 'ok');

    const answer = await insights(guest);
    expect(answer.statusCode).toBe(200);
    const { days, top, people } = answer.json() as Insights;
    expect(days).toHaveLength(14);
    // All four on the last day or two shown (a run at midnight can split them), none before.
    expect(days.reduce((sum, d) => sum + d.count, 0)).toBe(4);
    expect(days.slice(0, -2).every((d) => d.count === 0)).toBe(true);
    expect(top.map((t) => [t.excerpt, t.reactions])).toEqual([
      ['Ship it on Friday', 3],
      ['The release notes are drafted', 1],
    ]);
    expect(people.map((p) => [p.name, p.messages])).toEqual([
      ['Member', 3],
      ['Owner', 1],
    ]);
  });

  test('an empty room has two weeks of nothing, and no one', async () => {
    const { owner, insights } = await setup();
    const { days, top, people } = (await insights(owner)).json() as Insights;
    expect(days.every((d) => d.count === 0)).toBe(true);
    expect(top).toEqual([]);
    expect(people).toEqual([]);
  });

  test('a room that is not here, or a stranger, sees nothing', async () => {
    const { owner, base, channel } = await setup();
    const stranger = await createActor('Stranger');
    expect(
      (await request(`${base}/channels/${channel.id}/insights`, { actor: stranger })).statusCode,
    ).toBe(404);
    expect(
      (
        await request(`${base}/channels/00000000-0000-4000-8000-000000000000/insights`, {
          actor: owner,
        })
      ).statusCode,
    ).toBe(404);
  });
});
