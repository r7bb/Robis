import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  confirmSessionWithProvider,
  decideSignIn,
  dropSignInFlow,
  holdSignUp,
  linkSignIn,
  type ProviderIdentity,
  pendingSignUp,
  sessionConfirmedUntil,
  startSignInFlow,
  takeSignInFlow,
  unlinkSignIn,
} from '@robis/auth';
import { signInLinks, users } from '@robis/database';
import { eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  closeHarness,
  createActor,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * The account rules for signing in with another provider: a provider
 * account reaches only the Robis account it was linked to, an address an
 * account already has is never linked silently, and the last way in
 * cannot be unlinked.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

let subjects = 0;
function identity(email: string, overrides: Partial<ProviderIdentity> = {}): ProviderIdentity {
  return {
    provider: 'google',
    issuer: 'https://accounts.google.com',
    subject: `subject-${++subjects}`,
    email: email.toLowerCase(),
    name: 'Someone',
    ...overrides,
  };
}

async function link(actor: Actor, who: ProviderIdentity) {
  const { db } = await getHarness();
  return db.transaction((tx) => linkSignIn(tx, actor.id, who));
}

async function unlink(userId: string, provider: ProviderIdentity['provider']) {
  const { db } = await getHarness();
  return db.transaction((tx) => unlinkSignIn(tx, userId, provider));
}

/** As a provider-made account is: no password of its own. */
async function makePasswordless(actor: Actor) {
  const { ownerDb } = await getHarness();
  await ownerDb.update(users).set({ passwordless: true }).where(eq(users.id, actor.id));
}

describe('signing in with a provider', () => {
  test('an address an account already has is not linked silently', async () => {
    const { db } = await getHarness();
    const actor = await createActor('Ada');
    const stranger = identity(actor.email);

    expect(await decideSignIn(db, stranger)).toEqual({ kind: 'link_first' });
    // Nothing was linked by asking.
    const links = await db.select().from(signInLinks).where(eq(signInLinks.userId, actor.id));
    expect(links).toHaveLength(0);
    expect((await decideSignIn(db, stranger)).kind).toBe('link_first');
  });

  test('a linked provider account signs in to its own account, whatever address it gives now', async () => {
    const { db } = await getHarness();
    const actor = await createActor('Ada');
    const mine = identity(actor.email);
    expect(await link(actor, mine)).toBe('linked');

    const later = { ...mine, email: 'ada.new@elsewhere.test' };
    const decided = await decideSignIn(db, later);
    expect(decided.kind).toBe('linked');
    expect(decided.kind === 'linked' && decided.userId).toBe(actor.id);
  });

  test('the same subject at another issuer is someone else', async () => {
    const { db } = await getHarness();
    const actor = await createActor('Ada');
    const mine = identity(actor.email, { provider: 'oidc', issuer: 'https://sso.acme.test' });
    await link(actor, mine);
    const elsewhere = { ...mine, issuer: 'https://sso.other.test', email: 'x@other.test' };
    expect((await decideSignIn(db, elsewhere)).kind).toBe('new');
  });

  test('a new address may make an account', async () => {
    const { db } = await getHarness();
    expect((await decideSignIn(db, identity('newcomer@robis.test'))).kind).toBe('new');
  });

  test('a deleted account is not signed in to through its old link', async () => {
    const { db } = await getHarness();
    const actor = await createActor('Leaving');
    const mine = identity(actor.email);
    await link(actor, mine);
    const deleted = await request('/auth/me', {
      method: 'DELETE',
      actor,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(deleted.statusCode).toBe(204);
    // The link went with the account: the provider's id and address are personal.
    expect(await db.select().from(signInLinks)).toHaveLength(0);
    expect((await decideSignIn(db, mine)).kind).toBe('new');
  });
});

describe('linking', () => {
  test('a provider account linked to someone cannot be linked to another', async () => {
    const first = await createActor('First');
    const second = await createActor('Second');
    const shared = identity('shared@robis.test');
    expect(await link(first, shared)).toBe('linked');
    expect(await link(second, shared)).toBe('linked_elsewhere');
  });

  test('an account has one link per provider', async () => {
    const actor = await createActor('Ada');
    expect(await link(actor, identity(actor.email))).toBe('linked');
    expect(await link(actor, identity('other@robis.test'))).toBe('already_linked');
    expect(
      await link(
        actor,
        identity('octo@robis.test', { provider: 'github', issuer: 'https://github.com' }),
      ),
    ).toBe('linked');
  });
});

describe('unlinking', () => {
  test('is allowed while the password remains', async () => {
    const actor = await createActor('Ada');
    await link(actor, identity(actor.email));
    expect(await unlink(actor.id, 'google')).toBe('unlinked');
    expect(await unlink(actor.id, 'google')).toBe('not_linked');
  });

  test('is refused for the last way in, and allowed while another provider remains', async () => {
    const actor = await createActor('Ada');
    await makePasswordless(actor);
    await link(actor, identity(actor.email));
    expect(await unlink(actor.id, 'google')).toBe('last_way_in');

    await link(
      actor,
      identity('octo@robis.test', { provider: 'github', issuer: 'https://github.com' }),
    );
    expect(await unlink(actor.id, 'google')).toBe('unlinked');
    expect(await unlink(actor.id, 'github')).toBe('last_way_in');
  });

  test('through the account page: refused with last_way_in, and recorded when done', async () => {
    const actor = await createActor('Ada');
    await link(actor, identity(actor.email));
    await link(
      actor,
      identity('octo@robis.test', { provider: 'github', issuer: 'https://github.com' }),
    );
    await makePasswordless(actor);

    const listed = (await request('/auth/sign-in-methods', { actor })).json();
    expect(listed.password).toBe(false);
    expect(listed.linked.map((l: { provider: string }) => l.provider).sort()).toEqual([
      'github',
      'google',
    ]);

    const first = await request('/auth/sign-in-methods/google', { method: 'DELETE', actor });
    expect(first.statusCode).toBe(200);
    const last = await request('/auth/sign-in-methods/github', { method: 'DELETE', actor });
    expect(last.statusCode).toBe(409);
    expect(last.json().error).toBe('last_way_in');

    const events = (await request('/auth/me/events', { actor })).json().events;
    const types = events.map((e: { type: string }) => e.type);
    expect(types.filter((t: string) => t === 'auth.sign_in_unlinked')).toHaveLength(1);
  });
});

describe('an account with no password of its own', () => {
  test('is told so when a password is asked for, not that it is wrong', async () => {
    const actor = await createActor('Ada');
    await makePasswordless(actor);
    const asked = await request('/me/export', {
      method: 'POST',
      actor,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(asked.statusCode).toBe(403);
    expect(asked.json().error).toBe('no_password');
  });

  test('its links are in the copy of the account', async () => {
    const actor = await createActor('Ada');
    await link(actor, identity(actor.email));
    const copy = await request('/me/export', {
      method: 'POST',
      actor,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(copy.statusCode).toBe(200);
    expect(copy.json().signInLinks).toMatchObject([
      { provider: 'google', email: actor.email.toLowerCase() },
    ]);
  });
});

/** The session token an actor's cookie carries. */
const tokenOf = (actor: Actor) => actor.cookie.slice(actor.cookie.indexOf('=') + 1);

describe('confirming it is you with a provider', () => {
  test('lets an account with no password take a copy and delete itself', async () => {
    const actor = await createActor('Ada');
    const google = identity(actor.email);
    await link(actor, google);
    await makePasswordless(actor);

    const before = await request('/me/export', { method: 'POST', actor, payload: {} });
    expect(before.statusCode).toBe(403);
    expect(before.json().error).toBe('confirm_needed');

    const { db } = await getHarness();
    expect(
      await confirmSessionWithProvider(db, {
        userId: actor.id,
        sessionToken: tokenOf(actor),
        identity: { ...google, email: 'changed@robis.test' },
      }),
    ).toBe('confirmed');
    const listed = (await request('/auth/sign-in-methods', { actor })).json();
    expect(listed.confirmedUntil).not.toBeNull();

    const copy = await request('/me/export', { method: 'POST', actor, payload: {} });
    expect(copy.statusCode).toBe(200);
    const gone = await request('/auth/me', { method: 'DELETE', actor, payload: {} });
    expect(gone.statusCode).toBe(204);
  });

  test('is refused for another account at the same provider', async () => {
    const actor = await createActor('Ada');
    await link(actor, identity(actor.email));
    await makePasswordless(actor);
    const { db } = await getHarness();
    expect(
      await confirmSessionWithProvider(db, {
        userId: actor.id,
        sessionToken: tokenOf(actor),
        identity: identity(actor.email),
      }),
    ).toBe('wrong_account');
    const asked = await request('/me/export', { method: 'POST', actor, payload: {} });
    expect(asked.json().error).toBe('confirm_needed');
  });

  test('counts only for the session that asked, and only for ten minutes', async () => {
    const actor = await createActor('Ada');
    const google = identity(actor.email);
    await link(actor, google);
    const { db } = await getHarness();
    expect(
      await confirmSessionWithProvider(db, {
        userId: actor.id,
        sessionToken: 'another-browser',
        identity: google,
      }),
    ).toBe('signed_out');

    const longAgo = new Date(Date.now() - 11 * 60_000);
    await confirmSessionWithProvider(
      db,
      { userId: actor.id, sessionToken: tokenOf(actor), identity: google },
      longAgo,
    );
    expect(await sessionConfirmedUntil(db, tokenOf(actor), actor.id)).toBeNull();
  });

  test('an account with a password is still asked for it', async () => {
    const actor = await createActor('Ada');
    const asked = await request('/me/export', { method: 'POST', actor, payload: {} });
    expect(asked.statusCode).toBe(403);
    expect(asked.json().error).toBe('password_required');
  });
});

describe('a sign-in under way', () => {
  test('is spent once, only in the browser that holds it, and a sign-up is not taken as one', async () => {
    const { db } = await getHarness();
    const browser = await startSignInFlow(db, {
      provider: 'google',
      purpose: 'sign_in',
      userId: null,
      state: 'state',
      nonce: 'nonce',
      codeVerifier: 'verifier',
    });
    expect(await takeSignInFlow(db, 'another-browser')).toBeNull();
    expect((await takeSignInFlow(db, browser))?.state).toBe('state');
    expect(await takeSignInFlow(db, browser)).toBeNull();

    const signUp = await holdSignUp(db, identity('newcomer@robis.test'));
    expect(await takeSignInFlow(db, signUp)).toBeNull();
    expect((await pendingSignUp(db, signUp))?.email).toBe('newcomer@robis.test');
  });

  test('has expired after ten minutes', async () => {
    const { db } = await getHarness();
    const past = new Date(Date.now() - 11 * 60_000);
    const browser = await startSignInFlow(
      db,
      {
        provider: 'github',
        purpose: 'sign_in',
        userId: null,
        state: 's',
        nonce: null,
        codeVerifier: 'v',
      },
      past,
    );
    expect(await takeSignInFlow(db, browser)).toBeNull();
  });

  test('is dropped when the same browser starts again', async () => {
    const { db } = await getHarness();
    const browser = await startSignInFlow(db, {
      provider: 'google',
      purpose: 'sign_in',
      userId: null,
      state: 'first',
      nonce: 'nonce',
      codeVerifier: 'verifier',
    });
    await dropSignInFlow(db, browser);
    expect(await takeSignInFlow(db, browser)).toBeNull();
  });
});
