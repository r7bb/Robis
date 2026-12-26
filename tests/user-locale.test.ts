import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { users } from '@robis/database';
import { eq } from 'drizzle-orm';
import {
  type Actor,
  closeHarness,
  createActor,
  getHarness,
  refusal,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * The language kept on the account: none until chosen, set and cleared by
 * the person alone, read back with the rest of their account, and only one
 * Robis speaks.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const localeOf = async (actor: Actor) =>
  (await request('/auth/me', { actor })).json().user.locale as unknown;

const setLocale = (actor: Actor | undefined, locale: unknown) =>
  request('/auth/me/locale', { method: 'PUT', actor, payload: { locale } });

describe('the language on the account', () => {
  test('none until chosen; set, read back on me; null clears it', async () => {
    const sam = await createActor('Sam');
    expect(await localeOf(sam)).toBeNull();

    const set = await setLocale(sam, 'es');
    expect(set.statusCode).toBe(200);
    expect(set.json() as unknown).toEqual({ locale: 'es' });
    expect(await localeOf(sam)).toBe('es');

    const cleared = await setLocale(sam, null);
    expect(cleared.json() as unknown).toEqual({ locale: null });
    expect(await localeOf(sam)).toBeNull();
  });

  test('a language Robis does not have, or none given, is refused and changes nothing', async () => {
    const sam = await createActor('Sam');
    await setLocale(sam, 'en');

    for (const locale of ['fr', 'ES', '', 7]) {
      expect((await setLocale(sam, locale)).statusCode).toBe(400);
    }
    const empty = await request('/auth/me/locale', { method: 'PUT', actor: sam, payload: {} });
    expect(empty.statusCode).toBe(400);
    expect(await localeOf(sam)).toBe('en');
  });

  test('only your own: another account is untouched, and signed out is refused', async () => {
    const sam = await createActor('Sam');
    const ada = await createActor('Ada');
    await setLocale(ada, 'en');

    await setLocale(sam, 'es');
    expect(await localeOf(ada)).toBe('en');

    expect((await setLocale(undefined, 'es')).statusCode).toBe(401);
    expect(await localeOf(ada)).toBe('en');
  });

  test('the database holds only the languages Robis has', async () => {
    const sam = await createActor('Sam');
    const { db } = await getHarness();
    expect(
      await refusal(db.update(users).set({ locale: 'fr' }).where(eq(users.id, sam.id))),
    ).toMatch(/users_locale_known/);
  });
});
