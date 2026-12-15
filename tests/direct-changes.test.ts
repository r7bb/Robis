import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { workspaceStorageUsed } from '@robis/database';
import { localDiskStorage } from '@robis/storage';
import { Runner } from '@robis/worker/runner';
import { storagePurgeHandler } from '@robis/worker/storage-purge';
import sharp from 'sharp';
import {
  bodiesIn,
  directFiles,
  directWorkspace,
  picture,
  say,
  sendPicture,
  startWith,
} from './direct-harness.ts';
import {
  ACTOR_PASSWORD,
  type Actor,
  closeHarness,
  getHarness,
  MEDIA_ROOT,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * What happens to a direct message once written (slice 3): its author
 * edits or deletes it, anyone in the conversation reacts, pins or answers
 * it, and a picture is its own message, stripped of metadata and served to
 * the participants alone. Nobody else may do any of it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function runPurges() {
  const { workerDb: db } = await getHarness();
  const runner = new Runner({
    db,
    handlers: { 'storage.purge': storagePurgeHandler(localDiskStorage(MEDIA_ROOT)) },
  });
  await runner.tick();
}

const messageUrl = (workspaceId: string, messageId: string) =>
  `/workspaces/${workspaceId}/direct-messages/${messageId}`;

type Listed = {
  id: string;
  body: string;
  editedAt: string | null;
  pinnedAt: string | null;
  reactions: { reaction: string; count: number; mine: boolean }[];
  replyTo: { id: string; excerpt: string } | null;
  image: { url: string } | null;
};

async function listed(actor: Actor, workspaceId: string, conversationId: string) {
  const response = await request(`/workspaces/${workspaceId}/direct/${conversationId}/messages`, {
    actor,
  });
  expect(response.statusCode).toBe(200);
  return response.json().messages as Listed[];
}

async function unreadDirectNotices(actor: Actor) {
  const response = await request('/notifications', { actor });
  return (response.json().notifications as { kind: string; readAt: string | null }[]).filter(
    (n) => n.kind === 'direct_message' && n.readAt === null,
  );
}

describe('editing', () => {
  test('is its author’s alone, and marks the message edited', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const message = await say(sam, workspace.id, id, 'helo');

    const theirs = await request(messageUrl(workspace.id, message.id), {
      method: 'PATCH',
      actor: ana,
      payload: { body: 'not mine to change' },
    });
    expect(theirs.statusCode).toBe(403);

    const edited = await request(messageUrl(workspace.id, message.id), {
      method: 'PATCH',
      actor: sam,
      payload: { body: 'hello' },
    });
    expect(edited.statusCode).toBe(200);
    expect(edited.json().message.editedAt).not.toBeNull();
    expect(await bodiesIn(ana, workspace.id, id)).toEqual(['hello']);
  });
});

describe('deleting', () => {
  test('is its author’s alone; replies lose their quote; a closed conversation still lets you', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const first = await say(sam, workspace.id, id, 'take this back');
    const reply = await request(`/workspaces/${workspace.id}/direct/${id}/messages`, {
      method: 'POST',
      actor: ana,
      payload: { body: 'what?', replyToId: first.id },
    });
    expect(reply.json().message.replyTo.excerpt).toBe('take this back');

    const theirs = await request(messageUrl(workspace.id, first.id), {
      method: 'DELETE',
      actor: ana,
    });
    expect(theirs.statusCode).toBe(403);

    // Ana leaves the workspace: the pair closes, but Sam's words are still his to take back.
    await request(`/workspaces/${workspace.id}/members/${ana.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    const gone = await request(messageUrl(workspace.id, first.id), {
      method: 'DELETE',
      actor: sam,
    });
    expect(gone.statusCode).toBe(204);
    const left = await listed(sam, workspace.id, id);
    expect(left.map((m) => m.body)).toEqual(['what?']);
    expect(left[0]?.replyTo).toBeNull();
  });

  test('takes away the notice it alone made', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const oops = await say(sam, workspace.id, id, 'wrong window');
    expect(await unreadDirectNotices(ana)).toHaveLength(1);

    await request(messageUrl(workspace.id, oops.id), { method: 'DELETE', actor: sam });
    expect(await unreadDirectNotices(ana)).toEqual([]);
  });

  test('leaves the notice while something else still waits unread', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, 'one');
    const two = await say(sam, workspace.id, id, 'two');
    await request(messageUrl(workspace.id, two.id), { method: 'DELETE', actor: sam });
    expect(await unreadDirectNotices(ana)).toHaveLength(1);
  });
});

describe('reactions', () => {
  test('anyone in it reacts once each; the list counts them', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const message = await say(sam, workspace.id, id, 'shipped it');
    const url = `${messageUrl(workspace.id, message.id)}/reactions/party`;

    await request(url, { method: 'PUT', actor: ana });
    await request(url, { method: 'PUT', actor: ana });
    const both = await request(url, { method: 'PUT', actor: sam });
    expect(both.json().reactions).toEqual([{ reaction: 'party', count: 2, mine: true }]);

    await request(url, { method: 'DELETE', actor: sam });
    const [shown] = await listed(ana, workspace.id, id);
    expect(shown?.reactions).toEqual([{ reaction: 'party', count: 1, mine: true }]);
  });
});

describe('pins', () => {
  test('anyone in it pins and unpins; the pins list says who', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const message = await say(sam, workspace.id, id, 'the address is 4 Elm Row');

    const pinned = await request(`${messageUrl(workspace.id, message.id)}/pin`, {
      method: 'PUT',
      actor: ana,
    });
    expect(pinned.statusCode).toBe(200);
    expect(pinned.json().message.pinnedAt).not.toBeNull();

    const pins = await request(`/workspaces/${workspace.id}/direct/${id}/pins`, { actor: sam });
    expect(pins.json().pins).toMatchObject([{ id: message.id, pinnedByName: 'Ana' }]);

    await request(`${messageUrl(workspace.id, message.id)}/pin`, { method: 'DELETE', actor: sam });
    const after = await request(`/workspaces/${workspace.id}/direct/${id}/pins`, { actor: sam });
    expect(after.json().pins).toEqual([]);
  });
});

describe('a picture', () => {
  test('is its own message, stripped of metadata, served to the participants only', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const original = await picture('EXIF-NOTE-secret');
    expect(original.includes('EXIF-NOTE-secret')).toBe(true);

    const sent = await sendPicture(sam, workspace.id, id, original);
    expect(sent.statusCode).toBe(201);
    const { message } = sent.json();
    expect(message.body).toBe('');
    expect(message.image.url).toBe(
      `/workspaces/${workspace.id}/direct-messages/${message.id}/image`,
    );

    const { app } = await getHarness();
    const fetchAs = (actor: Actor) =>
      app.inject({ method: 'GET', url: message.image.url, headers: { cookie: actor.cookie } });
    const served = await fetchAs(ana);
    expect(served.statusCode).toBe(200);
    expect(served.headers['cache-control']).toBe('private, no-store');
    expect(served.rawPayload.includes('EXIF-NOTE-secret')).toBe(false);
    expect((await sharp(served.rawPayload).metadata()).exif).toBeUndefined();
    expect((await fetchAs(owner)).statusCode).toBe(404);
    // The owner cannot send one into it either; the same 404, and nothing stored.
    expect((await sendPicture(owner, workspace.id, id)).statusCode).toBe(404);
    expect(directFiles(workspace.id)).toHaveLength(1);
    // A picture tells the other person, as words do.
    expect(await unreadDirectNotices(ana)).toHaveLength(1);
  });

  test('counts toward storage and goes with its message, and with its workspace', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const { ownerDb } = await getHarness();
    const before = await workspaceStorageUsed(ownerDb, workspace.id);
    const first = (await sendPicture(sam, workspace.id, id)).json().message as { id: string };
    await sendPicture(ana, workspace.id, id);
    expect(await workspaceStorageUsed(ownerDb, workspace.id)).toBeGreaterThan(before);
    expect(directFiles(workspace.id)).toHaveLength(2);

    await request(messageUrl(workspace.id, first.id), { method: 'DELETE', actor: sam });
    await runPurges();
    expect(directFiles(workspace.id)).toHaveLength(1);

    await request(`/workspaces/${workspace.id}`, {
      method: 'DELETE',
      actor: owner,
      payload: { password: ACTOR_PASSWORD },
    });
    await runPurges();
    expect(directFiles(workspace.id)).toEqual([]);
  });
});

describe('a closed conversation', () => {
  test('takes no new words, edits, reactions, pins or pictures', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const message = await say(sam, workspace.id, id, 'before');
    await request(`/workspaces/${workspace.id}/members/${ana.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    const attempts = await Promise.all([
      request(messageUrl(workspace.id, message.id), {
        method: 'PATCH',
        actor: sam,
        payload: { body: 'after' },
      }),
      request(`${messageUrl(workspace.id, message.id)}/reactions/ok`, {
        method: 'PUT',
        actor: sam,
      }),
      request(`${messageUrl(workspace.id, message.id)}/pin`, { method: 'PUT', actor: sam }),
      sendPicture(sam, workspace.id, id),
    ]);
    expect(attempts.map((a) => a.statusCode)).toEqual([409, 409, 409, 409]);
    expect(directFiles(workspace.id)).toEqual([]);
  });
});
