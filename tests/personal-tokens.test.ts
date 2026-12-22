import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { accountEvents, personalAccessTokens } from '@robis/database';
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
 * Personal access tokens (C7). Done when: a token without the write scope
 * gets 403 on a write, while a write token may; a token is shown once,
 * works on workspace routes only (never on account routes, so it cannot
 * make another), records when it was used, and stops at once when revoked
 * or expired.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function makeToken(actor: Actor, write: boolean, lifetimeDays: number | null = null) {
  const made = await request('/me/tokens', {
    method: 'POST',
    actor,
    payload: {
      name: write ? 'Deploy bot' : 'Read only',
      write,
      lifetimeDays,
      password: ACTOR_PASSWORD,
    },
  });
  expect(made.statusCode).toBe(201);
  return made.json() as { token: { id: string; scopes: string[] }; secret: string };
}

const withToken = (secret: string) => ({ authorization: `Bearer ${secret}` });

describe('a personal access token', () => {
  test('without the write scope reads but gets 403 on a write; a write token may write', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const project = await createProject(owner, workspace.id);
    const issues = `/workspaces/${workspace.id}/projects/${project.id}/issues`;

    const reader = await makeToken(owner, false);
    expect(reader.secret).toMatch(/^rbp_[A-Za-z0-9_-]{43}$/);
    expect(reader.token.scopes).toEqual(['read']);
    const listed = await request('/me/tokens', { actor: owner });
    expect(JSON.stringify(listed.json())).not.toContain(reader.secret);

    expect((await request(issues, { headers: withToken(reader.secret) })).statusCode).toBe(200);
    const refused = await request(issues, {
      method: 'POST',
      headers: withToken(reader.secret),
      payload: { title: 'Not allowed' },
    });
    expect(refused.statusCode).toBe(403);
    expect(refused.json().message).toContain('only read');

    const writer = await makeToken(owner, true);
    const filed = await request(issues, {
      method: 'POST',
      headers: withToken(writer.secret),
      payload: { title: 'Filed by a token' },
    });
    expect(filed.statusCode).toBe(201);
    // Done as its owner, who the trail names.
    expect(filed.json().issue.createdBy).toBe(owner.id);

    const { ownerDb } = await getHarness();
    const [used] = await ownerDb
      .select()
      .from(personalAccessTokens)
      .where(eq(personalAccessTokens.id, reader.token.id));
    expect(used!.lastUsedAt).not.toBeNull();
  });

  test('never reaches account routes, nor a workspace its owner is not in', async () => {
    const owner = await createActor('Owner');
    const writer = await makeToken(owner, true);
    expect((await request('/me/tokens', { headers: withToken(writer.secret) })).statusCode).toBe(
      401,
    );
    const another = await request('/me/tokens', {
      method: 'POST',
      headers: withToken(writer.secret),
      payload: { name: 'Sneaky', write: true, lifetimeDays: null, password: ACTOR_PASSWORD },
    });
    expect(another.statusCode).toBe(401);
    expect((await request('/workspaces', { headers: withToken(writer.secret) })).statusCode).toBe(
      401,
    );

    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const peek = await request(`/workspaces/${theirs.id}`, { headers: withToken(writer.secret) });
    expect(peek.statusCode).toBe(404);
  });

  test('stops at once when revoked or expired, and both are in the account trail', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const path = `/workspaces/${workspace.id}`;
    const token = await makeToken(owner, false, 30);
    expect((await request(path, { headers: withToken(token.secret) })).statusCode).toBe(200);

    const revoked = await request(`/me/tokens/${token.token.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(revoked.statusCode).toBe(204);
    expect((await request(path, { headers: withToken(token.secret) })).statusCode).toBe(401);

    const old = await makeToken(owner, false, 30);
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(personalAccessTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(personalAccessTokens.id, old.token.id));
    expect((await request(path, { headers: withToken(old.secret) })).statusCode).toBe(401);

    const trail = await ownerDb
      .select({ eventType: accountEvents.eventType })
      .from(accountEvents)
      .where(eq(accountEvents.userId, owner.id));
    const types = trail.map((e) => e.eventType);
    expect(types.filter((t) => t === 'auth.token_created')).toHaveLength(2);
    expect(types).toContain('auth.token_revoked');
  });
});

describe('a token kept to some workspaces', () => {
  async function keptToken(actor: Actor, workspaceIds: string[] | null) {
    return request('/me/tokens', {
      method: 'POST',
      actor,
      payload: {
        name: 'Kept',
        write: false,
        lifetimeDays: null,
        password: ACTOR_PASSWORD,
        workspaceIds,
      },
    });
  }

  test('reaches only those, and is no token at all in the rest', async () => {
    const owner = await createActor('Owner');
    const kept = await createWorkspace(owner, 'Kept');
    const other = await createWorkspace(owner, 'Other');
    const made = await keptToken(owner, [kept.id, kept.id]);
    expect(made.statusCode).toBe(201);
    const { token, secret } = made.json() as {
      token: { id: string; workspaceIds: string[] | null };
      secret: string;
    };
    expect(token.workspaceIds).toEqual([kept.id]);

    expect(
      (await request(`/workspaces/${kept.id}`, { headers: withToken(secret) })).statusCode,
    ).toBe(200);
    expect(
      (await request(`/workspaces/${other.id}`, { headers: withToken(secret) })).statusCode,
    ).toBe(401);

    // A refused call does not count as a use.
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(personalAccessTokens)
      .set({ lastUsedAt: null })
      .where(eq(personalAccessTokens.id, token.id));
    await request(`/workspaces/${other.id}`, { headers: withToken(secret) });
    const [row] = await ownerDb
      .select({ lastUsedAt: personalAccessTokens.lastUsedAt })
      .from(personalAccessTokens)
      .where(eq(personalAccessTokens.id, token.id));
    expect(row?.lastUsedAt).toBeNull();

    const listed = (await request('/me/tokens', { actor: owner })).json() as {
      tokens: { workspaceIds: string[] | null }[];
    };
    expect(listed.tokens[0]?.workspaceIds).toEqual([kept.id]);
  });

  test('left out, it reaches every workspace its owner is in', async () => {
    const owner = await createActor('Owner');
    const one = await createWorkspace(owner, 'One');
    const two = await createWorkspace(owner, 'Two');
    const { token, secret } = (await makeToken(owner, false)) as unknown as {
      token: { workspaceIds: string[] | null };
      secret: string;
    };
    expect(token.workspaceIds).toBeNull();
    for (const workspace of [one, two]) {
      expect(
        (await request(`/workspaces/${workspace.id}`, { headers: withToken(secret) })).statusCode,
      ).toBe(200);
    }
  });

  test('refused for a workspace its maker is not in, or that does not exist, in the same words', async () => {
    const owner = await createActor('Owner');
    const mine = await createWorkspace(owner, 'Mine');
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const notIn = await keptToken(owner, [mine.id, theirs.id]);
    const unknown = await keptToken(owner, [mine.id, crypto.randomUUID()]);
    expect(notIn.statusCode).toBe(400);
    expect(unknown.statusCode).toBe(400);
    expect(notIn.json().message).toBe(unknown.json().message);
    expect((await keptToken(owner, [])).statusCode).toBe(400);
    const listed = (await request('/me/tokens', { actor: owner })).json() as { tokens: unknown[] };
    expect(listed.tokens).toHaveLength(0);
  });

  test('leaving a workspace takes it off the token, and revokes one kept to it alone', async () => {
    const owner = await createActor('Owner');
    const host = await createActor('Host');
    const theirs = await createWorkspace(host, 'Theirs');
    const mine = await createWorkspace(owner, 'Mine');
    await addMember(host, theirs.id, owner, 'MEMBER');
    const both = (await keptToken(owner, [theirs.id, mine.id])).json() as { secret: string };
    const alone = (await keptToken(owner, [theirs.id])).json() as { secret: string };

    const left = await request(`/workspaces/${theirs.id}/members/me`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(left.statusCode).toBe(204);

    const listed = (await request('/me/tokens', { actor: owner })).json() as {
      tokens: { workspaceIds: string[] | null }[];
    };
    expect(listed.tokens.map((token) => token.workspaceIds)).toEqual([[mine.id]]);

    // Back in the workspace: neither token reaches it again.
    await addMember(host, theirs.id, owner, 'MEMBER');
    for (const { secret } of [both, alone]) {
      expect(
        (await request(`/workspaces/${theirs.id}`, { headers: withToken(secret) })).statusCode,
      ).toBe(401);
    }
    expect(
      (await request(`/workspaces/${mine.id}`, { headers: withToken(both.secret) })).statusCode,
    ).toBe(200);

    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ payload: accountEvents.payload })
      .from(accountEvents)
      .where(eq(accountEvents.eventType, 'auth.token_revoked'));
    expect(trail.map((event) => JSON.parse(event.payload))).toEqual([
      { name: 'Kept', reason: 'left_workspace' },
    ]);
  });

  test('the account trail says how many workspaces, never which', async () => {
    const owner = await createActor('Owner');
    const kept = await createWorkspace(owner, 'Kept');
    expect((await keptToken(owner, [kept.id])).statusCode).toBe(201);
    const { ownerDb } = await getHarness();
    const [event] = await ownerDb
      .select({ payload: accountEvents.payload })
      .from(accountEvents)
      .where(eq(accountEvents.eventType, 'auth.token_created'));
    expect(JSON.parse(event?.payload ?? '{}')).toMatchObject({ workspaces: 1 });
    expect(event?.payload).not.toContain(kept.id);
  });
});

describe('a password change', () => {
  test('revokes every token, and a token needs the password to be made', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const wrong = await request('/me/tokens', {
      method: 'POST',
      actor: owner,
      payload: { name: 'Guess', write: true, lifetimeDays: null, password: 'not-it' },
    });
    expect(wrong.statusCode).toBeGreaterThanOrEqual(400);
    const token = await makeToken(owner, true);
    const path = `/workspaces/${workspace.id}`;
    expect((await request(path, { headers: withToken(token.secret) })).statusCode).toBe(200);
    const { ownerDb } = await getHarness();
    const { revokeAllSessions } = await import('@robis/auth');
    await revokeAllSessions(ownerDb, owner.id);
    expect((await request(path, { headers: withToken(token.secret) })).statusCode).toBe(401);
  });
});
