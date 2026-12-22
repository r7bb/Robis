import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { personalAccessTokens, users } from '@robis/database';
import { tokenExpiryMail } from '@robis/mailer';
import { runTokenExpiryScan } from '@robis/worker/token-expiry';
import { eq } from 'drizzle-orm';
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
 * A personal access token that stops within the week: its owner hears
 * once, by email, to a confirmed address. A token that stops later, has
 * stopped, was revoked, or never stops tells nobody; a second scan tells
 * nobody again.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 24 * 60 * 60 * 1000;
const SUBJECT = 'A Robis API token of yours stops working soon';

async function makeToken(actor: Actor, name: string, lifetimeDays: 30 | 90 | null) {
  const made = await request('/me/tokens', {
    method: 'POST',
    actor,
    payload: { name, write: false, lifetimeDays, password: ACTOR_PASSWORD },
  });
  expect(made.statusCode).toBe(201);
  const { ownerDb } = await getHarness();
  const id = (made.json() as { token: { id: string } }).token.id;
  const [row] = await ownerDb
    .select({ expiresAt: personalAccessTokens.expiresAt })
    .from(personalAccessTokens)
    .where(eq(personalAccessTokens.id, id));
  return { id, expiresAt: row!.expiresAt };
}

/** The scan as the worker runs it, at a chosen moment. */
async function scanAt(now: Date) {
  const { workerDb } = await getHarness();
  await runTokenExpiryScan(workerDb, now);
}

async function warningsTo(actor: Actor) {
  return (await getMailer()).sent.filter((m) => m.to === actor.email && m.subject === SUBJECT);
}

describe('a token about to stop', () => {
  test('tells its owner once, within the week before it stops, and names it', async () => {
    const owner = await createActor('Owner');
    const token = await makeToken(owner, 'Nightly export', 30);
    const expiresAt = token.expiresAt!;

    // Eight days out: not yet.
    await scanAt(new Date(expiresAt.getTime() - 8 * DAY_MS));
    expect(await warningsTo(owner)).toHaveLength(0);

    await scanAt(new Date(expiresAt.getTime() - 3 * DAY_MS));
    const mails = await warningsTo(owner);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).toContain('"Nightly export"');
    expect(mails[0]!.text).toContain('/account');

    // The next hour's scan says nothing again.
    await scanAt(new Date(expiresAt.getTime() - 2 * DAY_MS));
    expect(await warningsTo(owner)).toHaveLength(1);
  });

  test('a token that never stops, stops later, or was revoked tells nobody', async () => {
    const owner = await createActor('Owner');
    const forever = await makeToken(owner, 'Forever', null);
    expect(forever.expiresAt).toBeNull();
    const later = await makeToken(owner, 'Later', 90);
    const revoked = await makeToken(owner, 'Revoked', 30);
    const gone = await request(`/me/tokens/${revoked.id}`, { method: 'DELETE', actor: owner });
    expect(gone.statusCode).toBeLessThan(300);

    await scanAt(new Date(revoked.expiresAt!.getTime() - DAY_MS));
    expect(await warningsTo(owner)).toHaveLength(0);
    const { ownerDb } = await getHarness();
    const [kept] = await ownerDb
      .select({ warned: personalAccessTokens.expiryWarnedAt })
      .from(personalAccessTokens)
      .where(eq(personalAccessTokens.id, later.id));
    expect(kept!.warned).toBeNull();
  });

  test('a token that has already stopped tells nobody', async () => {
    const owner = await createActor('Owner');
    const token = await makeToken(owner, 'Old', 30);
    await scanAt(new Date(token.expiresAt!.getTime() + DAY_MS));
    expect(await warningsTo(owner)).toHaveLength(0);
  });

  test('an unconfirmed address hears nothing until it is confirmed, and a token revoked before sending says nothing', async () => {
    const quiet = await createActor('Quiet', { unconfirmed: true });
    const token = await makeToken(quiet, 'Unconfirmed', 30);
    await scanAt(new Date(token.expiresAt!.getTime() - 2 * DAY_MS));
    expect(await warningsTo(quiet)).toHaveLength(0);

    // Confirmed later, before it stops: the next scan tells them.
    const { ownerDb: db } = await getHarness();
    await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, quiet.id));
    await scanAt(new Date(token.expiresAt!.getTime() - DAY_MS));
    expect(await warningsTo(quiet)).toHaveLength(1);

    // Queued, then revoked before the mail goes: the mail reads it again.
    const owner = await createActor('Owner');
    const second = await makeToken(owner, 'Revoked soon', 30);
    await scanAt(new Date(second.expiresAt!.getTime() - DAY_MS));
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(personalAccessTokens)
      .set({ revokedAt: new Date() })
      .where(eq(personalAccessTokens.id, second.id));
    expect(await warningsTo(owner)).toHaveLength(0);
  });

  test('a deleted account hears nothing', async () => {
    const owner = await createActor('Leaving');
    const token = await makeToken(owner, 'Left behind', 30);
    await scanAt(new Date(token.expiresAt!.getTime() - DAY_MS));
    const { ownerDb } = await getHarness();
    await ownerDb.update(users).set({ deletedAt: new Date() }).where(eq(users.id, owner.id));
    expect(await warningsTo(owner)).toHaveLength(0);
  });
});

describe('the warning mail', () => {
  test('keeps a token name to one line and gives the day in UTC', () => {
    const mail = tokenExpiryMail(
      'a@robis.test',
      { name: 'Two\nlines', expiresAt: new Date('2026-12-29T23:30:00Z') },
      'https://robis.me/account',
    );
    expect(mail.text).not.toContain('Two\nlines');
    expect(mail.text).toContain('Tuesday, 29 December 2026');
    expect(mail.text).toContain('https://robis.me/account');
  });
});
