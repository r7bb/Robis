import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { MESSAGE_MAX_LENGTH } from '@robis/shared';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

beforeEach(resetDatabase);
afterAll(closeHarness);

/** A room with a message the member wrote, and the owner there too. */
async function setup() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  const base = `/workspaces/${workspace.id}`;
  const channel = (
    await request(`${base}/channels`, { method: 'POST', actor: owner, payload: { name: 'team' } })
  ).json().channel as { id: string };
  const message = (
    await request(`${base}/channels/${channel.id}/messages`, {
      method: 'POST',
      actor: member,
      payload: { body: 'Standup at 10' },
    })
  ).json().message as { id: string; editedAt: string | null };
  return { owner, member, workspace, base, channel, message };
}

const edit = (actor: Actor, base: string, messageId: string, body: unknown) =>
  request(`${base}/messages/${messageId}`, { method: 'PATCH', actor, payload: { body } });

describe('editing your own message', () => {
  test('the new words are kept, marked as edited, and the room shows them', async () => {
    const { member, base, channel, message } = await setup();
    expect(message.editedAt).toBeNull();

    const edited = await edit(member, base, message.id, 'Standup at 10:30');
    expect(edited.statusCode).toBe(200);
    expect(edited.json().message).toMatchObject({
      id: message.id,
      body: 'Standup at 10:30',
      authorName: 'Member',
    });
    expect(edited.json().message.editedAt).not.toBeNull();

    const listed = (
      await request(`${base}/channels/${channel.id}/messages`, { actor: member })
    ).json().messages as { id: string; body: string; editedAt: string | null }[];
    const shown = listed.find((m) => m.id === message.id);
    expect(shown?.body).toBe('Standup at 10:30');
    expect(shown?.editedAt).not.toBeNull();
  });

  test('words around it are trimmed, as a new message’s are', async () => {
    const { member, base, message } = await setup();
    const edited = await edit(member, base, message.id, '  Standup moved  ');
    expect(edited.json().message.body).toBe('Standup moved');
  });
});

describe('what is refused', () => {
  test('a room message or edit holding a control character is refused, not a server error', async () => {
    // The database refuses a NUL; caught at the door it is a plain 400, as a direct message's is.
    const { member, base, channel, message } = await setup();
    const sent = await request(`${base}/channels/${channel.id}/messages`, {
      method: 'POST',
      actor: member,
      payload: { body: 'Standup\u0000 at 10' },
    });
    expect(sent.statusCode).toBe(400);
    expect((await edit(member, base, message.id, 'Bell\u0007')).statusCode).toBe(400);
    // Line breaks and tabs are words' own and still go through.
    expect((await edit(member, base, message.id, 'Line one\n\tLine two')).statusCode).toBe(200);
  });

  test('someone else’s message, even for the owner: only its author changes its words', async () => {
    const { owner, base, message } = await setup();
    expect((await edit(owner, base, message.id, 'Not my words')).statusCode).toBe(403);
  });

  test('nothing left, or more than a message may hold', async () => {
    const { member, base, message } = await setup();
    expect((await edit(member, base, message.id, '   ')).statusCode).toBe(400);
    expect(
      (await edit(member, base, message.id, 'x'.repeat(MESSAGE_MAX_LENGTH + 1))).statusCode,
    ).toBe(400);
  });

  test('a stranger, another workspace, a bad id or a deleted message, all as not found', async () => {
    const { member, base, message } = await setup();
    const stranger = await createActor('Stranger');
    expect((await edit(stranger, base, message.id, 'Hi')).statusCode).toBe(404);
    const elsewhere = await createWorkspace(stranger, 'Elsewhere');
    expect((await edit(stranger, `/workspaces/${elsewhere.id}`, message.id, 'Hi')).statusCode).toBe(
      404,
    );
    expect((await edit(member, base, 'not-an-id', 'Hi')).statusCode).toBe(404);

    await request(`${base}/messages/${message.id}`, { method: 'DELETE', actor: member });
    expect((await edit(member, base, message.id, 'Hi')).statusCode).toBe(404);
  });
});
