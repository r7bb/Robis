import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { buildApp } from '@robis/api/app';
import { loadEnv } from '@robis/api/env';
import {
  accountEvents,
  isMailSuppressed,
  jobs,
  MAIL_PASSWORD_RESET_JOB,
  mailAddressHashes,
  mailSuppressions,
  users,
} from '@robis/database';
import { setLogSink } from '@robis/telemetry/log';
import { and, eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  closeHarness,
  createActor,
  getHarness,
  getMailer,
  request,
  resetDatabase,
  TEST_MAIL_EVENTS_TOKEN,
  TEST_URL,
} from './harness.ts';

/**
 * Bounces and complaints: Brevo's webhook reports an address, Robis stops
 * mailing it, keeping only a keyed fingerprint, and the address's owner
 * (or a link that reached the mailbox) turns mail back on.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const NOW_S = () => Math.floor(Date.now() / 1000);

const report = (body: unknown, token: string | null = TEST_MAIL_EVENTS_TOKEN) =>
  request('/mail/events', {
    method: 'POST',
    payload: body,
    headers: token === null ? {} : { authorization: `Bearer ${token}` },
  });

const brevo = (event: string, email: string, ts = NOW_S()) => ({
  event,
  email,
  id: 1,
  date: '2026-12-27 12:00:00',
  ts,
  'message-id': '<abc@smtp-relay.mailin.fr>',
  ts_event: ts,
  subject: 'Reset your password',
  tags: [],
  reason: 'mailbox does not exist',
});

async function rows() {
  const { ownerDb } = await getHarness();
  return ownerDb.select().from(mailSuppressions);
}

async function stopped(address: string): Promise<boolean> {
  const { db } = await getHarness();
  return isMailSuppressed(db, address);
}

const mailStop = (actor: Actor) => request('/auth/me/mail-stop', { actor });
const resumeMail = (actor: Actor) => request('/auth/me/mail-stop', { method: 'DELETE', actor });

describe('the webhook', () => {
  test('not served when no token is set: 404', async () => {
    const { db } = await getHarness();
    const app = buildApp({
      db,
      env: loadEnv({
        DATABASE_URL: TEST_URL,
        NODE_ENV: 'test',
        WEB_ORIGIN: 'http://localhost:3000',
      } as NodeJS.ProcessEnv),
    });
    await app.ready();
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/mail/events',
        payload: brevo('hard_bounce', 'gone@example.com'),
        headers: { authorization: 'Bearer anything' },
      });
      expect(response.statusCode).toBe(404);
      expect(await rows()).toEqual([]);
    } finally {
      await app.close();
    }
  });

  test('a missing or wrong token: a bare 401, and nothing stored', async () => {
    for (const token of [null, '', 'wrong', `${TEST_MAIL_EVENTS_TOKEN}x`]) {
      const response = await report(brevo('hard_bounce', 'gone@example.com'), token);
      expect(response.statusCode).toBe(401);
      expect(response.json() as unknown).toEqual({
        error: 'unauthorized',
        message: 'Unauthorized',
      });
    }
    const basic = await request('/mail/events', {
      method: 'POST',
      payload: brevo('hard_bounce', 'gone@example.com'),
      headers: { authorization: `Basic ${TEST_MAIL_EVENTS_TOKEN}` },
    });
    expect(basic.statusCode).toBe(401);
    expect(await rows()).toEqual([]);
  });

  test('a hard bounce is kept as a fingerprint, with no address anywhere in the row', async () => {
    const at = NOW_S() - 120;
    const response = await report(brevo('hard_bounce', '  Gone.Person@Example.com ', at));
    expect(response.statusCode).toBe(200);
    expect(response.json() as unknown).toEqual({ received: 1, stopped: 1, ignored: 0 });

    const [row, ...more] = await rows();
    expect(more).toEqual([]);
    expect(row).toMatchObject({
      addressHash: mailAddressHashes('gone.person@example.com').current,
      reason: 'hard_bounce',
      firstSeenAt: new Date(at * 1000),
      lastSeenAt: new Date(at * 1000),
    });
    const text = JSON.stringify(row).toLowerCase();
    for (const part of ['gone.person', 'example.com', 'gone', '@']) {
      expect(text).not.toContain(part);
    }
    expect(await stopped('gone.person@example.com')).toBe(true);
    expect(await stopped('GONE.PERSON@example.com')).toBe(true);
    expect(await stopped('someone.else@example.com')).toBe(false);
  });

  test('each of the four stopping events stops mail; a batch is read as one', async () => {
    const response = await report([
      brevo('hard_bounce', 'a@example.com'),
      brevo('invalid_email', 'b@example.com'),
      brevo('blocked', 'c@example.com'),
      brevo('spam', 'd@example.com'),
    ]);
    expect(response.json() as unknown).toEqual({ received: 4, stopped: 4, ignored: 0 });
    const reasons = (await rows()).map((row) => row.reason).sort();
    expect(reasons).toEqual(['blocked', 'hard_bounce', 'invalid_email', 'spam']);
  });

  test('every other event is taken with 200 and stops nothing', async () => {
    const events = [
      'soft_bounce',
      'delivered',
      'request',
      'opened',
      'click',
      'deferred',
      'unsubscribed',
      'something_new',
    ].map((event) => brevo(event, 'kept@example.com'));
    const response = await report(events);
    expect(response.statusCode).toBe(200);
    expect(response.json() as unknown).toEqual({ received: 8, stopped: 0, ignored: 8 });
    expect(await rows()).toEqual([]);
  });

  test('the same report twice changes nothing; a later one moves the last time on', async () => {
    const first = NOW_S() - 600;
    const event = brevo('hard_bounce', 'twice@example.com', first);
    await report(event);
    const before = await rows();
    expect((await report(event)).statusCode).toBe(200);
    expect(await rows()).toEqual(before);

    // A complaint later: the reason and last time move on, the first time stays.
    await report(brevo('spam', 'twice@example.com', first + 300));
    // An older report arriving late moves nothing back.
    await report(brevo('blocked', 'twice@example.com', first - 300));
    const [row] = await rows();
    expect(row).toMatchObject({
      reason: 'spam',
      firstSeenAt: new Date((first - 300) * 1000),
      lastSeenAt: new Date((first + 300) * 1000),
    });
  });

  test('junk in a batch is skipped and counted; a body that is not events is a 400', async () => {
    const response = await report([brevo('spam', 'x@example.com'), null, { event: 'spam' }, 7]);
    expect(response.statusCode).toBe(200);
    expect(response.json() as unknown).toEqual({ received: 4, stopped: 1, ignored: 3 });

    const many = Array.from({ length: 501 }, () => brevo('spam', 'y@example.com'));
    expect((await report(many)).statusCode).toBe(400);
    expect([400, 415]).toContain((await report('just text')).statusCode);
    expect(await stopped('y@example.com')).toBe(false);
  });
});

describe('sending', () => {
  test('mail to a stopped address is skipped, logged without it, and the job ends done', async () => {
    const actor = await createActor('Bounced');
    await report(brevo('hard_bounce', actor.email));
    const { mailRunner, ownerDb } = await getHarness();
    const mailer = await getMailer();
    mailer.clear();

    const lines: string[] = [];
    const previous = setLogSink((line) => lines.push(line));
    try {
      const asked = await request('/auth/password/forgot', {
        method: 'POST',
        payload: { email: actor.email },
      });
      expect(asked.statusCode).toBe(202);
      const tick = await mailRunner.tick();
      expect(tick.claimed).toBeGreaterThan(0);
      expect(tick).toMatchObject({ completed: tick.claimed, failed: 0, dead: 0 });
    } finally {
      setLogSink(previous);
    }

    expect(mailer.sent).toEqual([]);
    // Completed jobs are deleted; a failed one would wait for a retry.
    expect(await ownerDb.select().from(jobs).where(eq(jobs.kind, MAIL_PASSWORD_RESET_JOB))).toEqual(
      [],
    );
    const skipped = lines.filter((line) => line.includes('the address is suppressed'));
    expect(skipped).toHaveLength(1);
    expect(JSON.parse(skipped[0]!)).toMatchObject({ kind: MAIL_PASSWORD_RESET_JOB });
    expect(skipped[0]!.toLowerCase()).not.toContain(actor.email.toLowerCase());
  });

  test('mail to an address that is not stopped goes as before', async () => {
    const actor = await createActor('Fine');
    await report(brevo('hard_bounce', 'someone.else@example.com'));
    await request('/auth/password/forgot', { method: 'POST', payload: { email: actor.email } });
    expect((await getMailer()).lastTo(actor.email)?.subject).toBeDefined();
  });

  test('a soft bounce leaves mail going', async () => {
    const actor = await createActor('Full mailbox');
    await report(brevo('soft_bounce', actor.email));
    (await getMailer()).clear();
    await request('/auth/password/forgot', { method: 'POST', payload: { email: actor.email } });
    expect((await getMailer()).lastTo(actor.email)).toBeDefined();
  });
});

describe('your account', () => {
  test('nothing to show while mail goes out', async () => {
    const actor = await createActor('Fine');
    const response = await mailStop(actor);
    expect(response.statusCode).toBe(200);
    expect(response.json() as unknown).toEqual({ stopped: null });
  });

  test('a stop on your confirmed address shows why and since when', async () => {
    const actor = await createActor('Complained');
    const at = NOW_S() - 3600;
    await report(brevo('spam', actor.email, at));
    const response = await mailStop(actor);
    expect(response.json() as unknown).toEqual({
      stopped: { reason: 'spam', since: new Date(at * 1000).toISOString() },
    });
  });

  test('an unconfirmed address shows nothing and cannot be turned back on', async () => {
    const actor = await createActor('Unconfirmed', { unconfirmed: true });
    await report(brevo('spam', actor.email));
    expect((await mailStop(actor)).json() as unknown).toEqual({ stopped: null });
    const resumed = await resumeMail(actor);
    expect(resumed.json() as unknown).toEqual({ ok: true, resumed: false });
    expect(await stopped(actor.email)).toBe(true);
  });

  test('Send mail again clears your own address only, and is on your trail', async () => {
    const actor = await createActor('Back');
    const other = await createActor('Other');
    await report([brevo('hard_bounce', actor.email), brevo('hard_bounce', other.email)]);

    const response = await resumeMail(actor);
    expect(response.statusCode).toBe(200);
    expect(response.json() as unknown).toEqual({ ok: true, resumed: true });
    expect(await stopped(actor.email)).toBe(false);
    expect(await stopped(other.email)).toBe(true);
    expect((await mailStop(actor)).json() as unknown).toEqual({ stopped: null });

    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ payload: accountEvents.payload })
      .from(accountEvents)
      .where(
        and(eq(accountEvents.userId, actor.id), eq(accountEvents.eventType, 'auth.mail_resumed')),
      );
    expect(trail).toHaveLength(1);
    // Nothing about the address on the trail.
    expect(trail[0]!.payload.toLowerCase()).not.toContain(actor.email.toLowerCase());

    // Mail goes to it again.
    await request('/auth/password/forgot', { method: 'POST', payload: { email: actor.email } });
    expect((await getMailer()).lastTo(actor.email)).toBeDefined();
  });

  test('an address in the body is never used', async () => {
    const actor = await createActor('Asker');
    const other = await createActor('Other');
    await report(brevo('spam', other.email));
    const response = await request('/auth/me/mail-stop', {
      method: 'DELETE',
      actor,
      payload: { email: other.email },
    });
    // The contract takes no body: refused, or answered for the asker alone.
    expect([200, 400]).toContain(response.statusCode);
    expect(await stopped(other.email)).toBe(true);
  });

  test('asking again with nothing stopped answers resumed: false and records nothing', async () => {
    const actor = await createActor('Nothing');
    expect((await resumeMail(actor)).json() as unknown).toEqual({ ok: true, resumed: false });
    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select()
      .from(accountEvents)
      .where(
        and(eq(accountEvents.userId, actor.id), eq(accountEvents.eventType, 'auth.mail_resumed')),
      );
    expect(trail).toEqual([]);
  });

  test('signed out: 401', async () => {
    expect((await request('/auth/me/mail-stop')).statusCode).toBe(401);
    expect((await request('/auth/me/mail-stop', { method: 'DELETE' })).statusCode).toBe(401);
  });
});

describe('a link that reached the mailbox turns mail back on', () => {
  const tokenIn = (text: string | undefined) => {
    const raw = /token=(\S+)/.exec(text ?? '')?.[1];
    return raw === undefined ? undefined : decodeURIComponent(raw);
  };

  test('a password reset link', async () => {
    const actor = await createActor('Resetting');
    await request('/auth/password/forgot', { method: 'POST', payload: { email: actor.email } });
    const token = tokenIn((await getMailer()).lastTo(actor.email)?.text);
    expect(token).toBeDefined();
    await report(brevo('hard_bounce', actor.email));

    const reset = await request('/auth/password/reset', {
      method: 'POST',
      payload: { token, newPassword: 'a-completely-different-password' },
    });
    expect(reset.statusCode).toBe(200);
    expect(await stopped(actor.email)).toBe(false);
  });

  test('a confirmation link', async () => {
    const actor = await createActor('Confirming', { unconfirmed: true });
    const token = tokenIn((await getMailer()).lastTo(actor.email)?.text);
    expect(token).toBeDefined();
    await report(brevo('blocked', actor.email));

    const verified = await request('/auth/email/verify', { method: 'POST', payload: { token } });
    expect(verified.statusCode).toBe(200);
    expect(await stopped(actor.email)).toBe(false);
  });

  test('a change of address link, for the new address', async () => {
    const actor = await createActor('Moving');
    const next = `moved-${Date.now()}@robis.test`;
    const asked = await request('/auth/me/email', {
      method: 'POST',
      actor,
      payload: { email: next, password: ACTOR_PASSWORD },
    });
    expect(asked.statusCode).toBe(200);
    const token = tokenIn((await getMailer()).lastTo(next)?.text);
    expect(token).toBeDefined();
    await report(brevo('hard_bounce', next));

    const confirmed = await request('/auth/email/change', { method: 'POST', payload: { token } });
    expect(confirmed.statusCode).toBe(200);
    expect(await stopped(next)).toBe(false);
  });
});

describe('your personal data', () => {
  test('the account copy says whether mail to your address is stopped, never the fingerprint', async () => {
    const actor = await createActor('Copy');
    const before = await request('/me/export', {
      method: 'POST',
      actor,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(before.json().account.mailStopped).toBeNull();

    const at = NOW_S() - 60;
    await report(brevo('invalid_email', actor.email, at));
    const after = await request('/me/export', {
      method: 'POST',
      actor,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(after.statusCode).toBe(200);
    expect(after.json().account.mailStopped).toEqual({
      reason: 'invalid_email',
      since: new Date(at * 1000).toISOString(),
    });
    expect(after.body).not.toContain(mailAddressHashes(actor.email).current);
  });

  test('deleting your account deletes the stop on your address', async () => {
    const actor = await createActor('Leaving');
    const stranger = 'stranger@example.com';
    await report([brevo('spam', actor.email), brevo('spam', stranger)]);

    const done = await request('/auth/me', {
      method: 'DELETE',
      actor,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(done.statusCode).toBe(204);
    expect(await stopped(actor.email)).toBe(false);
    expect(await stopped(stranger)).toBe(true);
    expect(await rows()).toHaveLength(1);
  });

  test('deleting your account leaves the stop on an address you only asked to change to', async () => {
    const actor = await createActor('Asked');
    const theirs = 'complained@example.com';
    await report([brevo('spam', theirs)]);
    const { ownerDb } = await getHarness();
    await ownerDb.update(users).set({ pendingEmail: theirs }).where(eq(users.id, actor.id));

    const done = await request('/auth/me', {
      method: 'DELETE',
      actor,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(done.statusCode).toBe(204);
    expect(await stopped(theirs)).toBe(true);
  });
});
