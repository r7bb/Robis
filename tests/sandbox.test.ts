import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { buildApp } from '@robis/api/app';
import { loadEnv } from '@robis/api/env';
import {
  decisionFollows,
  decisionOptions,
  decisionSources,
  decisions,
  issues,
  liveSandboxes,
  messages,
  projects,
  removeExpiredSandboxes,
  removeSandbox,
  SANDBOX_STORAGE_QUOTA_BYTES,
  sessions,
  users,
  WORKSPACE_STORAGE_QUOTA_BYTES,
  workspaceStorageQuota,
  workspaces,
} from '@robis/database';
import { ConsoleMailer, isUndeliverable } from '@robis/mailer';
import {
  contracts,
  DEMO_WORKSPACE,
  SANDBOX_HOURS,
  SANDBOX_REFUSED,
  SANDBOX_REFUSED_MESSAGE,
  TERMS_VERSION,
} from '@robis/shared';
import { endsAt } from '@robis/web/features/sandbox/sandbox-model.ts';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import {
  type Actor,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
  TEST_URL,
} from './harness.ts';

/**
 * Visitors' sandboxes: one click makes an account with the demo workspace
 * in it, signed in at once; nothing it does reaches anyone outside it; and
 * it is removed, with everything in it, once its day is up.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const AGREED = { ageConfirmed: true, termsVersion: TERMS_VERSION, timeZone: 'Europe/London' };

type Sandbox = Actor & { workspaceId: string; projectId: string; until: string };

async function startSandbox(app?: FastifyInstance): Promise<Sandbox> {
  const target = app ?? (await getHarness()).app;
  const response = await target.inject({ method: 'POST', url: '/auth/sandbox', payload: AGREED });
  if (response.statusCode !== 201) {
    throw new Error(`Failed to start a sandbox: ${response.statusCode} ${response.body}`);
  }
  const body = response.json() as {
    user: { id: string };
    workspaceId: string;
    projectId: string;
    until: string;
  };
  const setCookie = response.headers['set-cookie'];
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  const cookie = raw!.split(';')[0]!;
  const me = await target.inject({ method: 'GET', url: '/auth/me', headers: { cookie } });
  const user = me.json().user as { email: string; name: string; username: string };
  return { id: body.user.id, cookie, ...user, ...body };
}

/** A second app with sandboxes tightly limited, for the limits themselves. */
async function limitedApp(sandbox: {
  perNetworkPerHour?: number;
  allPerHour?: number;
  liveMax?: number;
}) {
  const { db } = await getHarness();
  const env = loadEnv({
    DATABASE_URL: TEST_URL,
    NODE_ENV: 'test',
    WEB_ORIGIN: 'http://localhost:3000',
    SANDBOX_ENABLED: '1',
  } as NodeJS.ProcessEnv);
  const app = buildApp({ db, env, signupFloorMs: 0, sandbox });
  await app.ready();
  return app;
}

describe('starting a sandbox', () => {
  test('signs in at once, in the demo workspace, as a visitor no one can mail', async () => {
    const before = Date.now();
    const sandbox = await startSandbox();

    expect(sandbox.name).toBe('Visitor');
    expect(sandbox.username).toMatch(/^visitor_[a-z2-9]{8}$/);
    expect(sandbox.email.endsWith('@sandbox.invalid')).toBe(true);
    expect(isUndeliverable(sandbox.email)).toBe(true);
    const until = Date.parse(sandbox.until);
    expect(until - before).toBeGreaterThan(SANDBOX_HOURS * 3_600_000 - 60_000);
    expect(until - before).toBeLessThanOrEqual(SANDBOX_HOURS * 3_600_000 + 60_000);

    const me = await request('/auth/me', { actor: sandbox });
    expect(me.json().user.sandboxUntil).toBe(sandbox.until);
    // Made just now: too new for a look back at the year.
    expect(Date.parse(me.json().user.createdAt)).toBeGreaterThanOrEqual(before - 60_000);
    expect(me.json().user.avatar).not.toBeNull();
    expect(me.json().user.consent.needed).toBe(false);

    const board = await request(
      `/workspaces/${sandbox.workspaceId}/projects/${sandbox.projectId}/issues`,
      { actor: sandbox },
    );
    expect(board.statusCode).toBe(200);
    // And the follow-up made an issue from last week's meeting notes.
    expect(board.json().issues.length).toBe(DEMO_WORKSPACE.issues.length + 1);
  });

  test('the cookie ends when the sandbox does', async () => {
    const { app } = await getHarness();
    const response = await app.inject({ method: 'POST', url: '/auth/sandbox', payload: AGREED });
    const raw = [response.headers['set-cookie']].flat()[0]!;
    const expires = Date.parse(/Expires=([^;]+)/i.exec(raw)?.[1] ?? '');
    expect(Math.abs(expires - Date.parse(response.json().until))).toBeLessThan(2000);
  });

  test('is used like any workspace: filing an issue works', async () => {
    const sandbox = await startSandbox();
    const filed = await request(
      `/workspaces/${sandbox.workspaceId}/projects/${sandbox.projectId}/issues`,
      { method: 'POST', actor: sandbox, payload: { title: 'My first try' } },
    );
    expect(filed.statusCode).toBe(201);
  });

  test('asks the age and terms question, as signing up does', async () => {
    const noAge = await request('/auth/sandbox', {
      method: 'POST',
      payload: { termsVersion: TERMS_VERSION },
    });
    expect(noAge.statusCode).toBe(400);
    const oldTerms = await request('/auth/sandbox', {
      method: 'POST',
      payload: { ...AGREED, termsVersion: '2000-01-01' },
    });
    expect(oldTerms.statusCode).toBe(409);
    expect(oldTerms.json().error).toBe('terms_changed');
  });

  test('the sign-up form is told sandboxes are offered', async () => {
    const mode = await request('/auth/signup-mode');
    expect(mode.json().sandbox).toBe(true);
  });

  test('is not offered unless the server turns it on', async () => {
    const { db } = await getHarness();
    const env = loadEnv({
      DATABASE_URL: TEST_URL,
      NODE_ENV: 'test',
      WEB_ORIGIN: 'http://localhost:3000',
    } as NodeJS.ProcessEnv);
    const app = buildApp({ db, env, signupFloorMs: 0 });
    await app.ready();
    try {
      const started = await app.inject({ method: 'POST', url: '/auth/sandbox', payload: AGREED });
      expect(started.statusCode).toBe(404);
      const mode = await app.inject({ method: 'GET', url: '/auth/signup-mode' });
      expect(mode.json().sandbox).toBe(false);
    } finally {
      await app.close();
    }
  });

  test('one network may start only a few an hour', async () => {
    const app = await limitedApp({ perNetworkPerHour: 2 });
    try {
      await startSandbox(app);
      await startSandbox(app);
      const third = await app.inject({ method: 'POST', url: '/auth/sandbox', payload: AGREED });
      expect(third.statusCode).toBe(429);
    } finally {
      await app.close();
    }
  });

  test('only so many start in an hour across everyone', async () => {
    const app = await limitedApp({ perNetworkPerHour: 100, allPerHour: 1 });
    try {
      await startSandbox(app);
      const second = await app.inject({ method: 'POST', url: '/auth/sandbox', payload: AGREED });
      expect(second.statusCode).toBe(429);
    } finally {
      await app.close();
    }
  });

  test('past the number alive at once, a visitor is asked to come back later', async () => {
    const app = await limitedApp({ liveMax: 1, perNetworkPerHour: 100 });
    try {
      await startSandbox(app);
      const second = await app.inject({ method: 'POST', url: '/auth/sandbox', payload: AGREED });
      expect(second.statusCode).toBe(503);
      expect(second.json().error).toBe('sandboxes_full');
    } finally {
      await app.close();
    }
  });
});

/** A path from a contract, with each parameter filled: the sandbox's own workspace and project where named. */
function pathFor(path: string, sandbox: Sandbox): string {
  return path
    .replace(':workspaceId', sandbox.workspaceId)
    .replace(':projectId', sandbox.projectId)
    .replace(/:[A-Za-z]+/g, crypto.randomUUID());
}

describe('what a sandbox may not do', () => {
  test('every refused action is answered 403 sandbox_refused', async () => {
    const sandbox = await startSandbox();
    const answers: Record<string, string> = {};
    for (const key of SANDBOX_REFUSED) {
      const route = contracts[key];
      const response = await request(pathFor(route.path, sandbox), {
        method: route.method as 'POST',
        actor: sandbox,
        payload: {},
      });
      answers[key] = `${response.statusCode} ${response.json().error}`;
    }
    expect(answers).toEqual(
      Object.fromEntries(SANDBOX_REFUSED.map((key) => [key, '403 sandbox_refused'])),
    );
  });

  test('a refusal says plainly that a sandbox cannot do it, and what to do instead', async () => {
    const sandbox = await startSandbox();
    const route = contracts['automations.update'];
    const response = await request(pathFor(route.path, sandbox), {
      method: 'PATCH',
      actor: sandbox,
      payload: { enabled: false },
    });
    expect(response.json().message).toBe(SANDBOX_REFUSED_MESSAGE);
    expect(SANDBOX_REFUSED_MESSAGE).toStartWith('A sandbox cannot do this.');
  });

  test('a real account doing the same is not refused as a sandbox', async () => {
    const ada = await createActor('Ada');
    const workspace = await createWorkspace(ada);
    const route = contracts['members.invite'];
    const response = await request(route.path.replace(':workspaceId', workspace.id), {
      method: 'POST',
      actor: ada,
      payload: {},
    });
    expect(response.json().error).not.toBe('sandbox_refused');
  });

  test('nobody can invite a sandbox: its username is answered as no account', async () => {
    const sandbox = await startSandbox();
    const ada = await createActor('Ada');
    const workspace = await createWorkspace(ada);
    const invited = await request(`/workspaces/${workspace.id}/members`, {
      method: 'POST',
      actor: ada,
      payload: { username: sandbox.username, role: 'MEMBER' },
    });
    expect(invited.statusCode).toBe(404);
  });

  test('a sandbox past its time is signed out, before it is removed', async () => {
    const sandbox = await startSandbox();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(users)
      .set({ sandboxUntil: new Date(Date.now() - 1000) })
      .where(eq(users.id, sandbox.id));
    expect((await request('/auth/me', { actor: sandbox })).statusCode).toBe(401);
  });

  test('stores less than a real workspace may', async () => {
    const { db } = await getHarness();
    const sandbox = await startSandbox();
    const ada = await createActor('Ada');
    const real = await createWorkspace(ada);
    expect(await workspaceStorageQuota(db, sandbox.workspaceId)).toBe(SANDBOX_STORAGE_QUOTA_BYTES);
    expect(await workspaceStorageQuota(db, real.id)).toBe(WORKSPACE_STORAGE_QUOTA_BYTES);
  });
});

describe('many workspaces with the same name', () => {
  test('past the numbered slugs, a new one is still made, with a random ending', async () => {
    const ada = await createActor('Ada');
    const made = [];
    for (let i = 0; i < 7; i += 1) made.push(await createWorkspace(ada, 'Demo workspace'));
    const slugs = made.map((w) => w.slug);
    expect(slugs.slice(0, 5)).toEqual([
      'demo-workspace',
      'demo-workspace-2',
      'demo-workspace-3',
      'demo-workspace-4',
      'demo-workspace-5',
    ]);
    for (const slug of slugs.slice(5)) expect(slug).toMatch(/^demo-workspace-[a-z0-9]{6}$/);
    expect(new Set(slugs).size).toBe(7);
  });
});

describe('removing sandboxes', () => {
  test('one past its time goes with its workspace; live ones and real accounts stay', async () => {
    const { db, ownerDb } = await getHarness();
    const expired = await startSandbox();
    const live = await startSandbox();
    const ada = await createActor('Ada');
    const real = await createWorkspace(ada);
    await request(`/workspaces/${expired.workspaceId}/projects/${expired.projectId}/issues`, {
      method: 'POST',
      actor: expired,
      payload: { title: 'Written in the sandbox' },
    });
    await ownerDb
      .update(users)
      .set({ sandboxUntil: new Date(Date.now() - 1000) })
      .where(eq(users.id, expired.id));

    const failures: unknown[] = [];
    const removed = await removeExpiredSandboxes(db, new Date(), (_id, error) =>
      failures.push(error),
    );

    expect(failures).toEqual([]);
    expect(removed).toBe(1);
    const left = await ownerDb.select({ id: users.id }).from(users);
    expect(left.map((u) => u.id).sort()).toEqual([live.id, ada.id].sort());
    const spaces = await ownerDb.select({ id: workspaces.id }).from(workspaces);
    expect(spaces.map((w) => w.id).sort()).toEqual([live.workspaceId, real.id].sort());
    const orphans = await ownerDb
      .select({ id: issues.id })
      .from(issues)
      .where(eq(issues.workspaceId, expired.workspaceId));
    expect(orphans).toEqual([]);
    expect(await liveSandboxes(db)).toBe(1);
  });

  test('its decisions, their options, sources and followers, and its messages go with it', async () => {
    const { db, ownerDb } = await getHarness();
    const sandbox = await startSandbox();
    const w = sandbox.workspaceId;
    /** How many rows of each it holds: decisions, options, sources, followers, messages. */
    const held = async () =>
      (
        await Promise.all([
          ownerDb.select().from(decisions).where(eq(decisions.workspaceId, w)),
          ownerDb.select().from(decisionOptions).where(eq(decisionOptions.workspaceId, w)),
          ownerDb.select().from(decisionSources).where(eq(decisionSources.workspaceId, w)),
          ownerDb.select().from(decisionFollows).where(eq(decisionFollows.workspaceId, w)),
          ownerDb.select().from(messages).where(eq(messages.workspaceId, w)),
        ])
      ).map((rows) => rows.length);
    expect((await held()).every((count) => count > 0)).toBe(true);

    await removeSandbox(db, sandbox.id);

    expect(await held()).toEqual([0, 0, 0, 0, 0]);
  });

  test('one that cannot be removed stays signed out and is given no more time', async () => {
    const { db, ownerDb } = await getHarness();
    const stuck = await startSandbox();
    const ada = await createActor('Ada');
    const real = await createWorkspace(ada);
    // Something outside the sandbox naming it, as nothing should: its removal fails.
    await ownerDb
      .insert(projects)
      .values({ workspaceId: real.id, name: 'Named', key: 'NAM', createdBy: stuck.id });
    const past = new Date(Date.now() - 1000);
    await ownerDb.update(users).set({ sandboxUntil: past }).where(eq(users.id, stuck.id));

    const failures: string[] = [];
    const removed = await removeExpiredSandboxes(db, new Date(), (id) => failures.push(id));

    expect(removed).toBe(0);
    expect(failures).toEqual([stuck.id]);
    const [row] = await ownerDb
      .select({ until: users.sandboxUntil })
      .from(users)
      .where(eq(users.id, stuck.id));
    expect(row?.until?.getTime()).toBe(past.getTime());
    const left = await ownerDb.select().from(sessions).where(eq(sessions.userId, stuck.id));
    expect(left).toEqual([]);
  });

  test('a visitor can end theirs now: it is removed and the cookie cleared', async () => {
    const { ownerDb } = await getHarness();
    const sandbox = await startSandbox();
    const ended = await request('/auth/sandbox/end', { method: 'POST', actor: sandbox });
    expect(ended.statusCode).toBe(200);
    expect(String([ended.headers['set-cookie']].flat()[0])).toMatch(/Expires=Thu, 01 Jan 1970/);
    const row = await ownerDb.select().from(users).where(eq(users.id, sandbox.id));
    expect(row).toEqual([]);
    expect((await request('/auth/me', { actor: sandbox })).statusCode).toBe(401);
  });

  test('a real account cannot be ended that way', async () => {
    const ada = await createActor('Ada');
    const ended = await request('/auth/sandbox/end', { method: 'POST', actor: ada });
    expect(ended.statusCode).toBe(403);
  });
});

describe('mail to an address that cannot receive it', () => {
  test('.invalid addresses are undeliverable, others are not', () => {
    expect(isUndeliverable('x@sandbox.invalid')).toBe(true);
    expect(isUndeliverable('agent.1@agents.robis.invalid')).toBe(true);
    expect(isUndeliverable('ada@robis.test')).toBe(false);
    expect(isUndeliverable('ada@invalid.example')).toBe(false);
  });

  test('the console driver writes nothing for one', async () => {
    const lines: string[] = [];
    const mailer = new ConsoleMailer((line) => lines.push(line));
    await mailer.send({ to: 'x@sandbox.invalid', subject: 'Hi', text: 'Hello' });
    expect(lines).toEqual([]);
    await mailer.send({ to: 'ada@robis.test', subject: 'Hi', text: 'Hello' });
    expect(lines.length).toBe(1);
  });
});

describe('when the banner says a sandbox ends', () => {
  const now = new Date(2026, 11, 3, 10, 0);
  const at = (day: number, hour: number, minute: number) => new Date(2026, 11, day, hour, minute);

  test('later today, or tomorrow, at the time on the visitor’s clock', () => {
    expect(endsAt(at(3, 14, 5), now)).toBe('at 14:05 today');
    expect(endsAt(at(4, 9, 30), now)).toBe('at 09:30 tomorrow');
  });

  test('in a few minutes near the end, and now once it has passed', () => {
    expect(endsAt(at(3, 10, 10), now)).toBe('in a few minutes');
    expect(endsAt(at(3, 9, 59), now)).toBe('now');
  });
});
