import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { POLL_OPTIONS_MAX } from '@robis/shared';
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
 * Polls on the feed: a post that asks a question with two to four answers.
 * Everyone in the workspace votes once, can change their vote or take it
 * back, and sees who chose what, as the feed shows reactions.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Poll = { options: { id: string; label: string; voters: string[] }[] };

async function setUp() {
  const author = await createActor('Author');
  const workspace = await createWorkspace(author);
  const voter = await createActor('Voter');
  await addMember(author, workspace.id, voter, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const ask = (options: unknown, body = 'Which name do we ship?') =>
    request(`${ws}/posts`, { method: 'POST', actor: author, payload: { body, poll: { options } } });
  const vote = (actor: Actor, postId: string, optionId: string) =>
    request(`${ws}/posts/${postId}/vote`, { method: 'PUT', actor, payload: { optionId } });
  const pollOf = async (actor: Actor, postId: string) => {
    const page = (await request(`${ws}/feed?scope=everyone`, { actor })).json();
    const item = page.items.find(
      (i: { kind: string; post?: { id: string } }) => i.kind === 'post' && i.post?.id === postId,
    );
    return item.post.poll as Poll | null;
  };
  return { author, voter, workspace, ws, ask, vote, pollOf };
}

describe('asking', () => {
  test('a post with two to four answers, in order, trimmed', async () => {
    const { ask } = await setUp();
    const made = await ask(['  Robis  ', 'Tessera', 'Loom']);
    expect(made.statusCode).toBe(201);
    const poll = made.json().post.poll as Poll;
    expect(poll.options.map((o) => o.label)).toEqual(['Robis', 'Tessera', 'Loom']);
    expect(poll.options.every((o) => o.voters.length === 0)).toBe(true);
  });

  test('too few, too many, blank or repeated answers are refused', async () => {
    const { ask } = await setUp();
    expect((await ask(['Only one'])).statusCode).toBe(400);
    expect(
      (await ask(Array.from({ length: POLL_OPTIONS_MAX + 1 }, (_, i) => `Option ${i}`))).statusCode,
    ).toBe(400);
    expect((await ask(['Yes', '   '])).statusCode).toBe(400);
    expect((await ask(['Yes', 'yes'])).statusCode).toBe(400);
    expect((await ask(['A'.repeat(81), 'B'])).statusCode).toBe(400);
  });

  test('a post without a poll has none', async () => {
    const { author, ws } = await setUp();
    const plain = await request(`${ws}/posts`, {
      method: 'POST',
      actor: author,
      payload: { body: 'No question here' },
    });
    expect(plain.json().post.poll).toBeNull();
  });
});

describe('voting', () => {
  test('one vote each: changed by voting again, taken back by deleting', async () => {
    const { author, voter, ws, ask, vote, pollOf } = await setUp();
    const post = (await ask(['Robis', 'Tessera'])).json().post as { id: string; poll: Poll };
    const [first, second] = post.poll.options;

    expect((await vote(voter, post.id, first!.id)).statusCode).toBe(200);
    expect((await vote(author, post.id, first!.id)).statusCode).toBe(200);
    let poll = (await pollOf(voter, post.id))!;
    expect(poll.options[0]!.voters.sort()).toEqual([author.id, voter.id].sort());

    await vote(voter, post.id, second!.id);
    poll = (await pollOf(author, post.id))!;
    expect(poll.options[0]!.voters).toEqual([author.id]);
    expect(poll.options[1]!.voters).toEqual([voter.id]);

    const taken = await request(`${ws}/posts/${post.id}/vote`, { method: 'DELETE', actor: voter });
    expect(taken.statusCode).toBe(204);
    poll = (await pollOf(author, post.id))!;
    expect(poll.options[1]!.voters).toEqual([]);
  });

  test('not for an answer from another poll, nor on a post with no poll', async () => {
    const { author, voter, ws, ask, vote } = await setUp();
    const one = (await ask(['Robis', 'Tessera'])).json().post as { id: string; poll: Poll };
    const two = (await ask(['Tea', 'Coffee'], 'Tea or coffee?')).json().post as {
      id: string;
      poll: Poll;
    };
    expect((await vote(voter, one.id, two.poll.options[0]!.id)).statusCode).toBe(400);
    const plain = (
      await request(`${ws}/posts`, { method: 'POST', actor: author, payload: { body: 'Hello' } })
    ).json().post as { id: string };
    expect((await vote(voter, plain.id, one.poll.options[0]!.id)).statusCode).toBe(400);
  });

  test('a stranger to the workspace gets not found', async () => {
    const { ask, vote } = await setUp();
    const post = (await ask(['Robis', 'Tessera'])).json().post as { id: string; poll: Poll };
    const stranger = await createActor('Stranger');
    expect((await vote(stranger, post.id, post.poll.options[0]!.id)).statusCode).toBe(404);
  });
});
