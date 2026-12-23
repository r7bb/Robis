import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { accountEvents } from '@robis/database';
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
 * Download a copy of your account. Done when: it takes your password; it
 * holds your account, your workspaces and your profile in each, your
 * sessions, tokens, passkeys, settings, saved replies and your trail; it
 * holds no password, hash or secret and nothing of anyone else; and it is
 * recorded in your own trail.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const exportFor = (actor: Actor, password = ACTOR_PASSWORD) =>
  request('/me/export', { method: 'POST', actor, payload: { password } });

describe('a copy of your account', () => {
  test('is refused without the right password, and says nothing', async () => {
    const ana = await createActor('Ana');
    const wrong = await exportFor(ana, 'not the password at all');
    expect(wrong.statusCode).toBe(403);
    expect(wrong.json().error).toBe('password_incorrect');
    expect(wrong.body).not.toContain(ana.email);
  });

  test('holds your account, workspaces, tokens, settings and trail', async () => {
    const ana = await createActor('Ana');
    const workspace = await createWorkspace(ana, 'Studio');
    const board = await createProject(ana, workspace.id, 'Site');
    await request(`/workspaces/${workspace.id}/projects/${board.id}/watch`, {
      method: 'PUT',
      actor: ana,
    });
    const made = await request('/me/tokens', {
      method: 'POST',
      actor: ana,
      payload: {
        name: 'Backup script',
        write: false,
        lifetimeDays: 30,
        workspaceIds: [workspace.id],
        password: ACTOR_PASSWORD,
      },
    });
    expect(made.statusCode).toBe(201);
    const secret = made.json().secret as string;
    await request('/me/saved-replies', {
      method: 'POST',
      actor: ana,
      payload: { title: 'Thanks', body: 'Thank you, looking now.' },
    });
    await request('/me/time-off', { method: 'PUT', actor: ana, payload: { days: ['2099-01-02'] } });
    // A reminder if no one answers, on a message of hers in a room.
    const room = await request(`/workspaces/${workspace.id}/channels`, {
      method: 'POST',
      actor: ana,
      payload: { name: 'design' },
    });
    const channelId = room.json().channel.id as string;
    const message = await request(`/workspaces/${workspace.id}/channels/${channelId}/messages`, {
      method: 'POST',
      actor: ana,
      payload: { body: 'Secret plans for the launch' },
    });
    const messageId = message.json().message.id as string;
    const reminded = await request(
      `/workspaces/${workspace.id}/messages/${messageId}/answer-reminder`,
      { method: 'POST', actor: ana, payload: { after: 'hour' } },
    );
    expect(reminded.statusCode).toBe(201);

    const copy = await exportFor(ana);
    expect(copy.statusCode).toBe(200);
    const body = copy.json();
    expect(body.format).toBe('robis-account');
    expect(body.account.email).toBe(ana.email);
    expect(body.account.name).toBe('Ana');
    expect(body.account.timeOff).toEqual(['2099-01-02']);
    expect(body.workspaces).toEqual([
      expect.objectContaining({ name: 'Studio', role: 'OWNER', profile: expect.any(Object) }),
    ]);
    expect(body.tokens).toEqual([
      expect.objectContaining({ name: 'Backup script', scopes: ['read'], workspaces: ['Studio'] }),
    ]);
    expect(body.sessions.length).toBeGreaterThan(0);
    expect(body.savedReplies).toEqual([
      expect.objectContaining({ title: 'Thanks', body: 'Thank you, looking now.' }),
    ]);
    expect(body.twoFactor).toEqual({ on: false, since: null });
    const events = body.trail.map((e: { event: string }) => e.event);
    expect(events).toContain('auth.token_created');
    // Oldest first, ending with this copy, and nothing left out.
    expect(events.at(-1)).toBe('auth.account_exported');
    expect(body.trailComplete).toBe(true);
    expect(body.boardWatches).toEqual([{ workspace: 'Studio', board: 'Site' }]);
    // Where and when, never which message nor its words.
    expect(body.answerReminders).toEqual([
      {
        workspace: 'Studio',
        place: 'room',
        dueAt: reminded.json().reminder.dueAt,
        createdAt: expect.any(String),
      },
    ]);
    expect(copy.body).not.toContain(messageId);
    expect(copy.body).not.toContain('Secret plans');

    // No secret of any kind, however it is spelt.
    expect(copy.body).not.toContain(secret);
    expect(copy.body).not.toContain('$argon2');
    expect(copy.body.toLowerCase()).not.toMatch(/hash|sealed|public_?key|credential/);
  });

  test('holds nothing of another account in the same workspace', async () => {
    const ana = await createActor('Ana');
    const bo = await createActor('Bo');
    const workspace = await createWorkspace(ana, 'Studio');
    await addMember(ana, workspace.id, bo, 'MEMBER');
    const copy = await exportFor(ana);
    expect(copy.statusCode).toBe(200);
    expect(copy.body).not.toContain(bo.email);
  });

  test('is recorded in your own trail', async () => {
    const ana = await createActor('Ana');
    expect((await exportFor(ana)).statusCode).toBe(200);
    const { ownerDb } = await getHarness();
    const events = await ownerDb
      .select({ type: accountEvents.eventType })
      .from(accountEvents)
      .where(eq(accountEvents.userId, ana.id));
    expect(events.map((e) => e.type)).toContain('auth.account_exported');
  });
});
