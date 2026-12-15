import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { DIGEST_HOUR_UTC, scanDigests } from '@robis/database';
import { directWorkspace, say, startWith } from './direct-harness.ts';
import {
  type Actor,
  closeHarness,
  getHarness,
  getMailer,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Telling people about direct messages (slice 2): the inbox, the day's
 * mail and the unread count say who wrote and never what. One waiting
 * notice per conversation; a muted one tells nobody; reading or leaving it
 * clears them.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const SECRET = 'marmaladewhisper';

type Notice = { kind: string; entityId: string | null; payload: object; readAt: string | null };

async function inbox(actor: Actor): Promise<Notice[]> {
  const response = await request('/notifications', { actor });
  expect(response.statusCode).toBe(200);
  return (response.json().notifications as Notice[]).filter((n) => n.kind === 'direct_message');
}

async function unreadIn(actor: Actor, workspaceId: string, conversationId: string) {
  const response = await request(`/workspaces/${workspaceId}/direct`, { actor });
  const found = (response.json().conversations as { id: string; unread: number }[]).find(
    (c) => c.id === conversationId,
  );
  return found?.unread;
}

describe('a new message', () => {
  test('tells the other person who wrote, with no words of it', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, `the ${SECRET} plan`);

    const notices = await inbox(ana);
    expect(notices).toHaveLength(1);
    expect(notices[0]?.entityId).toBe(id);
    expect(notices[0]?.payload).toEqual({ conversationId: id });
    expect(JSON.stringify(notices)).not.toContain(SECRET);
    // Nothing to the one who wrote it.
    expect(await inbox(sam)).toEqual([]);
  });

  test('keeps one waiting notice per conversation, however many arrive', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, 'one');
    await say(sam, workspace.id, id, 'two');
    await say(sam, workspace.id, id, 'three');
    expect(await inbox(ana)).toHaveLength(1);
    expect(await unreadIn(ana, workspace.id, id)).toBe(3);
  });

  test('reading the conversation reads its notice, and the next message tells again', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, 'one');
    const read = await request(`/workspaces/${workspace.id}/direct/${id}/read`, {
      method: 'PUT',
      actor: ana,
    });
    expect(read.statusCode).toBe(200);
    expect((await inbox(ana)).every((n) => n.readAt !== null)).toBe(true);

    await say(sam, workspace.id, id, 'two');
    const notices = await inbox(ana);
    expect(notices).toHaveLength(2);
    expect(notices.filter((n) => n.readAt === null)).toHaveLength(1);
  });
});

describe('a muted conversation', () => {
  test('still counts unread, but tells nobody', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const muted = await request(`/workspaces/${workspace.id}/direct/${id}/mute`, {
      method: 'PUT',
      actor: ana,
    });
    expect(muted.statusCode).toBe(204);
    await say(sam, workspace.id, id, 'quiet please');
    expect(await inbox(ana)).toEqual([]);
    expect(await unreadIn(ana, workspace.id, id)).toBe(1);

    const unmuted = await request(`/workspaces/${workspace.id}/direct/${id}/mute`, {
      method: 'DELETE',
      actor: ana,
    });
    expect(unmuted.statusCode).toBe(204);
    await say(sam, workspace.id, id, 'and now?');
    expect(await inbox(ana)).toHaveLength(1);
  });

  test('muting is your own: the other person is still told', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await request(`/workspaces/${workspace.id}/direct/${id}/mute`, { method: 'PUT', actor: sam });
    await say(ana, workspace.id, id, 'hello');
    expect(await inbox(sam)).toEqual([]);
    await say(sam, workspace.id, id, 'hi');
    expect(await inbox(ana)).toHaveLength(1);
  });
});

describe('leaving the workspace', () => {
  test('takes its waiting direct notices with it', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, 'before you go');
    expect(await inbox(ana)).toHaveLength(1);

    const removed = await request(`/workspaces/${workspace.id}/members/${ana.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
    expect(await inbox(ana)).toEqual([]);
  });
});

describe('the day’s mail', () => {
  test('says who sent a message, links to the conversation, and quotes nothing', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    (await getMailer()).clear();
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, `the ${SECRET} plan`);

    const { workerDb } = await getHarness();
    const digestHour = String(DIGEST_HOUR_UTC).padStart(2, '0');
    await scanDigests(workerDb, new Date(`2026-11-20T${digestHour}:30:00Z`));
    // Asking for the mailer lets the queued mail go.
    const mailer = await getMailer();
    const toAna = mailer.sent.filter((m) => m.to.toLowerCase() === ana.email.toLowerCase());
    expect(toAna).toHaveLength(1);
    expect(toAna[0]?.text).toContain('Sam sent you a message');
    expect(toAna[0]?.text).toContain(`/workspaces/${workspace.id}/direct?c=${id}`);
    expect(JSON.stringify(mailer.sent)).not.toContain(SECRET);
  });
});
