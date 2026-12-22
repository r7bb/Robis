import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { issueAuthToken, NOT_ME_LINKS_MAX } from '@robis/auth';
import { authTokens } from '@robis/database';
import { accountChangeMail, isMailedAccountChange } from '@robis/mailer';
import { and, count, eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  closeHarness,
  createActor,
  getHarness,
  getMailer,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * A change to how an account signs in is mailed to its owner, with a link
 * that undoes every way in if it was not them. Done when: a new password and
 * a new API token are each mailed once, naming the token; the link signs out
 * everywhere and revokes the token; and revoking a token, which takes a way
 * in away, is not mailed.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function changesTo(actor: Actor) {
  return (await getMailer()).sent.filter(
    (m) =>
      m.to === actor.email && /password was|API token was|passkey was|Two-factor/.test(m.subject),
  );
}

const linkIn = (text: string) => /https?:\/\/\S+\/not-me\?token=(\S+)/.exec(text)?.[1];

describe('a change to how you sign in', () => {
  test('a new API token is mailed once, by name, with a link that undoes it', async () => {
    const ana = await createActor('Ana');
    const made = await request('/me/tokens', {
      method: 'POST',
      actor: ana,
      payload: { name: 'Deploy bot', write: false, lifetimeDays: null, password: ACTOR_PASSWORD },
    });
    expect(made.statusCode).toBe(201);
    const secret = made.json().secret as string;

    const mails = await changesTo(ana);
    expect(mails.map((m) => m.subject)).toEqual(['An API token was made for your Robis account']);
    expect(mails[0]!.text).toContain('"Deploy bot"');
    // The mail never holds the token itself.
    expect(mails[0]!.text).not.toContain(secret);

    const token = linkIn(mails[0]!.text);
    expect(token).toBeTruthy();
    const undone = await request('/auth/not-me', {
      method: 'POST',
      payload: { token: decodeURIComponent(token!) },
    });
    expect(undone.statusCode).toBe(200);
    // Signed out here too, and the token no longer works.
    expect((await request('/auth/me', { actor: ana })).statusCode).toBe(401);
    const used = await request('/workspaces', { headers: { authorization: `Bearer ${secret}` } });
    expect(used.statusCode).toBe(401);
  });

  test('a new password is mailed, and revoking a token is not', async () => {
    const ana = await createActor('Ana');
    const made = await request('/me/tokens', {
      method: 'POST',
      actor: ana,
      payload: { name: 'Old', write: false, lifetimeDays: null, password: ACTOR_PASSWORD },
    });
    const id = made.json().token.id as string;
    await request(`/me/tokens/${id}`, { method: 'DELETE', actor: ana });
    expect((await changesTo(ana)).map((m) => m.subject)).toEqual([
      'An API token was made for your Robis account',
    ]);

    const changed = await request('/auth/password', {
      method: 'POST',
      actor: ana,
      payload: { currentPassword: ACTOR_PASSWORD, newPassword: 'a quite new password 42' },
    });
    expect(changed.statusCode).toBe(200);
    expect((await changesTo(ana)).map((m) => m.subject)).toEqual([
      'An API token was made for your Robis account',
      'Your Robis password was changed',
    ]);
  });
});

describe('the links in change mails', () => {
  const makeToken = (actor: Actor, name: string) =>
    request('/me/tokens', {
      method: 'POST',
      actor,
      payload: { name, write: false, lifetimeDays: null, password: ACTOR_PASSWORD },
    });
  const undo = (token: string) =>
    request('/auth/not-me', { method: 'POST', payload: { token: decodeURIComponent(token) } });

  test("a later mail does not void an earlier one's link, and spending one spends them all", async () => {
    const ana = await createActor('Ana');
    await makeToken(ana, 'First');
    await makeToken(ana, 'Second');
    const [first, second] = (await changesTo(ana)).map((m) => linkIn(m.text)!);
    expect(first).not.toBe(second);

    expect((await undo(first!)).statusCode).toBe(200);
    expect((await undo(second!)).statusCode).toBe(400);
  });

  test('an address never confirmed is not mailed', async () => {
    const quiet = await createActor('Quiet', { unconfirmed: true });
    expect((await makeToken(quiet, 'Unseen')).statusCode).toBe(201);
    expect(await changesTo(quiet)).toEqual([]);
  });

  test(`an account keeps at most ${NOT_ME_LINKS_MAX} such links, the newest`, async () => {
    const ana = await createActor('Ana');
    const { ownerDb } = await getHarness();
    for (let i = 0; i < NOT_ME_LINKS_MAX + 3; i++) {
      await issueAuthToken(ownerDb, ana.id, 'not_me', new Date(Date.now() + i));
    }
    const [{ n } = { n: 0 }] = await ownerDb
      .select({ n: count() })
      .from(authTokens)
      .where(and(eq(authTokens.userId, ana.id), eq(authTokens.purpose, 'not_me')));
    expect(n).toBe(NOT_ME_LINKS_MAX);
  });
});

describe('the change mail', () => {
  const at = new Date('2026-12-22T17:05:00Z');

  test('says what, when in UTC, and how to undo it, with a name on one line', () => {
    const mail = accountChangeMail(
      'a@robis.test',
      { change: 'auth.passkey_added', at, name: 'Phone\nof someone' },
      'https://robis.me/not-me?token=x',
      60,
    );
    expect(mail.subject).toBe('A passkey was added to your Robis account');
    expect(mail.text).toContain('"Phone of someone"');
    expect(mail.text).toContain('22 December 2026 at 17:05 UTC');
    expect(mail.text).toContain('https://robis.me/not-me?token=x');
  });

  test('turning two-factor off says to turn it back on', () => {
    const mail = accountChangeMail(
      'a@robis.test',
      { change: 'auth.two_factor_disabled', at, name: null },
      'https://robis.me/not-me?token=x',
      60,
    );
    expect(mail.text).toContain('turn two-factor sign-in back on');
  });

  test('has no mail for a change that takes a way in away', () => {
    expect(isMailedAccountChange('auth.passkey_removed')).toBe(false);
    expect(isMailedAccountChange('auth.token_revoked')).toBe(false);
    expect(isMailedAccountChange('auth.token_created')).toBe(true);
  });
});
