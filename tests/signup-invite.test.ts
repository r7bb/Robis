import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { buildApp } from '@robis/api/app';
import { loadEnv } from '@robis/api/env';
import { inviteCodesFrom } from '@robis/api/signup';
import { signups } from '@robis/database';
import { eq } from 'drizzle-orm';
import {
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
  TEST_URL,
} from './harness.ts';

/**
 * Signing up by invitation only: while the server has invite codes, a link
 * goes only to someone who gives one, or whose address a workspace invited.
 * The answer is the same either way, so the form still says nothing about
 * who is on Robis.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

let app: ReturnType<typeof buildApp> | null = null;
afterEach(async () => {
  await app?.close();
  app = null;
});

async function inviteOnly() {
  const { db } = await getHarness();
  app = buildApp({
    db,
    env: loadEnv({
      DATABASE_URL: TEST_URL,
      NODE_ENV: 'test',
      WEB_ORIGIN: 'http://localhost:3000',
      SIGNUP_INVITE_CODES: ' early-bird-7Qm2xLp9 , friends-2026-Zr8vKt4w ,',
    } as NodeJS.ProcessEnv),
    signupFloorMs: 0,
    rateLimits: { authPerMinute: 100_000, passwordForgotPerHourPerAddress: 100 },
  });
  await app.ready();
  const start = (payload: Record<string, unknown>) =>
    app!.inject({ method: 'POST', url: '/auth/signup', payload });
  return { start, server: app };
}

async function linksTo(email: string) {
  const { ownerDb } = await getHarness();
  return (await ownerDb.select().from(signups).where(eq(signups.email, email))).length;
}

describe('invite codes', () => {
  test('are read from a comma list, blanks dropped; one too short to resist guessing stops the server', () => {
    expect(inviteCodesFrom(' early-bird-7Qm2xLp9 , friends-2026-Zr8vKt4w ,')).toEqual([
      'early-bird-7Qm2xLp9',
      'friends-2026-Zr8vKt4w',
    ]);
    expect(inviteCodesFrom('')).toEqual([]);
    expect(() => inviteCodesFrom('robis2026')).toThrow('16 to 64 characters');
  });

  test('with none set, anyone may sign up, and the form is told so', async () => {
    expect((await request('/auth/signup-mode')).json() as unknown).toEqual({
      inviteOnly: false,
      providers: [],
      sandbox: true,
    });
    const started = await request('/auth/signup', {
      method: 'POST',
      payload: { email: 'open@robis.test' },
    });
    expect(started.statusCode).toBe(202);
    expect(await linksTo('open@robis.test')).toBe(1);
  });
});

describe('while sign-up is by invitation only', () => {
  test('the form is told, and only a known code sends a link; the answer never differs', async () => {
    const { start, server } = await inviteOnly();
    const mode = await server.inject({ method: 'GET', url: '/auth/signup-mode' });
    expect(mode.json() as unknown).toEqual({ inviteOnly: true, providers: [], sandbox: false });

    const none = await start({ email: 'none@robis.test' });
    const wrong = await start({ email: 'wrong@robis.test', inviteCode: 'early-bird-7Qm2xLp8' });
    const right = await start({ email: 'right@robis.test', inviteCode: 'friends-2026-Zr8vKt4w' });
    for (const answer of [none, wrong, right]) {
      expect(answer.statusCode).toBe(202);
      expect(answer.json() as unknown).toEqual({ status: 'check_inbox' });
    }
    expect(await linksTo('none@robis.test')).toBe(0);
    expect(await linksTo('wrong@robis.test')).toBe(0);
    expect(await linksTo('right@robis.test')).toBe(1);
  });

  test('past twenty wrong codes in an hour from one network, even a right one does not count', async () => {
    const { start } = await inviteOnly();
    for (let n = 0; n < 20; n++) {
      await start({ email: `guess${n}@robis.test`, inviteCode: `wrong-code-number-${n}` });
    }
    await start({ email: 'late@robis.test', inviteCode: 'early-bird-7Qm2xLp9' });
    expect(await linksTo('late@robis.test')).toBe(0);
  });

  test('an address a workspace invited needs no code', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const invited = await request(`/workspaces/${workspace.id}/members`, {
      method: 'POST',
      actor: owner,
      payload: { email: 'guest@robis.test', role: 'MEMBER' },
    });
    expect(invited.statusCode).toBe(202);
    const { start } = await inviteOnly();
    expect((await start({ email: 'guest@robis.test' })).statusCode).toBe(202);
    expect(await linksTo('guest@robis.test')).toBe(1);
  });
});
