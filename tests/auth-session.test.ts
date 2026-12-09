import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { closeHarness, createActor, request, resetDatabase } from './harness.ts';

/**
 * Whether this browser is signed in, for pages anyone may visit (the
 * landing page): always a plain answer, never a 401, so a visitor's console
 * stays clean and nothing about an account is said.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

describe('session', () => {
  test('a visitor is told no, with a 200, not a 401', async () => {
    const answer = await request('/auth/session');
    expect(answer.statusCode).toBe(200);
    expect(answer.json() as unknown).toEqual({ signedIn: false });
  });

  test('someone signed in is told yes, and nothing more', async () => {
    const someone = await createActor('Someone');
    const answer = await request('/auth/session', { actor: someone });
    expect(answer.statusCode).toBe(200);
    expect(answer.json() as unknown).toEqual({ signedIn: true });
  });

  test('a cookie that is no session is a visitor', async () => {
    const answer = await request('/auth/session', {
      headers: { cookie: 'robis_session=not-a-real-session' },
    });
    expect(answer.json() as unknown).toEqual({ signedIn: false });
  });
});
