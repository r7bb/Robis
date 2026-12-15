import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { buildApp } from '@robis/api/app';
import { loadEnv } from '@robis/api/env';
import { directMessages } from '@robis/database';
import { sql } from 'drizzle-orm';
import { directWorkspace, say, startWith } from './direct-harness.ts';
import {
  type Actor,
  closeHarness,
  getHarness,
  request,
  resetDatabase,
  TEST_URL,
} from './harness.ts';

/**
 * Findings of a security review of direct messages, each held by a test:
 * an id in capitals is the same person, words the database would refuse
 * are refused first, and so on below.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const start = (actor: Actor, workspaceId: string, userIds: string[]) =>
  request(`/workspaces/${workspaceId}/direct`, { method: 'POST', actor, payload: { userIds } });

describe('an id in capitals is the same person', () => {
  test('yourself, the same person twice and a pair are told apart from the case of an id', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const self = await start(sam, workspace.id, [sam.id.toUpperCase()]);
    expect(self.statusCode).toBe(400);
    expect(self.json().error).toBe('direct_self');
    const twice = await start(sam, workspace.id, [ana.id, ana.id.toUpperCase()]);
    expect(twice.statusCode).toBe(400);
    expect(twice.json().error).toBe('direct_duplicate');

    const upper = await start(sam, workspace.id, [ana.id.toUpperCase()]);
    expect(upper.statusCode).toBe(200);
    const lower = await start(sam, workspace.id, [ana.id]);
    expect(lower.json()).toMatchObject({
      conversation: { id: upper.json().conversation.id },
      created: false,
    });
    const fromAna = await start(ana, workspace.id, [sam.id.toUpperCase()]);
    expect(fromAna.json().conversation.id).toBe(upper.json().conversation.id);
  });

  test('a block closes a 1:1 started with the blocker’s id in capitals', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const made = await start(sam, workspace.id, [ana.id.toUpperCase()]);
    const id = made.json().conversation.id as string;
    await say(sam, workspace.id, id, 'hello');

    const blocked = await request(
      `/workspaces/${workspace.id}/direct/blocks/${sam.id.toUpperCase()}`,
      { method: 'PUT', actor: ana },
    );
    expect(blocked.statusCode).toBe(204);
    const again = await request(`/workspaces/${workspace.id}/direct/${id}/messages`, {
      method: 'POST',
      actor: sam,
      payload: { body: 'still here?' },
    });
    expect(again.statusCode).toBe(409);
    const list = await request(`/workspaces/${workspace.id}/direct/blocks`, { actor: ana });
    expect(list.json().blocks).toMatchObject([{ userId: sam.id }]);
  });
});

describe('words the database would refuse', () => {
  test('a message or an edit holding control characters is refused before it is written', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    for (const body of ['before\u0000after', 'bell\u0007', 'escape\u001b[31m']) {
      const sent = await request(`/workspaces/${workspace.id}/direct/${id}/messages`, {
        method: 'POST',
        actor: sam,
        payload: { body },
      });
      expect(sent.statusCode).toBe(400);
    }
    const kept = await say(sam, workspace.id, id, 'line one\nline two\twith a tab');
    const edited = await request(`/workspaces/${workspace.id}/direct-messages/${kept.id}`, {
      method: 'PATCH',
      actor: sam,
      payload: { body: 'changed\u0000' },
    });
    expect(edited.statusCode).toBe(400);
  });
});

describe('the logs', () => {
  test('a failed query’s log line holds no words it was writing', async () => {
    const { db } = await getHarness();
    const env = loadEnv({
      DATABASE_URL: TEST_URL,
      NODE_ENV: 'test',
      WEB_ORIGIN: 'http://localhost:3000',
    } as NodeJS.ProcessEnv);
    const written: string[] = [];
    const app = buildApp({ db, env, logger: { stream: { write: (line) => written.push(line) } } });
    // A write the database refuses, carrying words as a direct message would.
    app.get('/test-only/failing-write', async () => {
      await db.insert(directMessages).values({
        workspaceId: crypto.randomUUID(),
        conversationId: crypto.randomUUID(),
        authorId: crypto.randomUUID(),
        body: 'secretwordsfromadm',
      });
      return {};
    });
    app.get('/test-only/failing-read', async () => {
      await db.execute(sql`select ${'secretwordsfromadm'}::int`);
      return {};
    });
    await app.ready();
    for (const url of ['/test-only/failing-write', '/test-only/failing-read']) {
      const reply = await app.inject({ method: 'GET', url });
      expect(reply.statusCode).toBe(500);
      expect(reply.body).not.toContain('secretwordsfromadm');
    }
    await app.close();

    const lines = written.join('\n');
    expect(lines).toContain('unhandled error');
    expect(lines).not.toContain('secretwordsfromadm');
    const errors = written
      .map((line) => JSON.parse(line) as { msg?: string; err?: { code?: string } })
      .filter((line) => line.msg === 'unhandled error');
    // Still enough to know what failed: a foreign key, then a bad number.
    expect(errors.map((line) => line.err?.code)).toEqual(['23503', '22P02']);
  });
});
