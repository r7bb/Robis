import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { users } from '@robis/database';
import { eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  closeHarness,
  createActor,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * An account whose password an operator set (`grant:owner`) is asked for
 * its owner's own at sign-in: the server says so until the password is
 * changed or reset, and only the person's own choice clears it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function givenPassword(email: string) {
  const { ownerDb } = await getHarness();
  await ownerDb.update(users).set({ passwordGivenAt: new Date() }).where(eq(users.email, email));
}

describe('a given password', () => {
  test('a person who chose their own is never asked', async () => {
    const me = await createActor('Chose');
    const response = await request('/auth/me', { actor: me });
    expect(response.json().user.passwordChosen).toBe(true);
  });

  test('is reported until its owner chooses one, which clears it', async () => {
    const me = await createActor('Given');
    await givenPassword(me.email);
    expect((await request('/auth/me', { actor: me })).json().user.passwordChosen).toBe(false);

    const wrong = await request('/auth/password', {
      method: 'POST',
      actor: me,
      payload: { currentPassword: 'not-the-given-one', newPassword: 'my-own-chosen-password' },
    });
    expect(wrong.statusCode).toBe(400);

    const changed = await request('/auth/password', {
      method: 'POST',
      actor: me,
      payload: { currentPassword: ACTOR_PASSWORD, newPassword: 'my-own-chosen-password' },
    });
    expect(changed.statusCode).toBe(200);
    const fresh = String(changed.headers['set-cookie'] ?? '').split(';')[0] ?? '';
    const after = await request('/auth/me', { headers: { cookie: fresh } });
    expect(after.json().user.passwordChosen).toBe(true);
  });
});
