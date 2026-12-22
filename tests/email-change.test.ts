import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  consumeAuthToken,
  forgetStaleEmailChanges,
  generateSessionToken,
  hashSessionToken,
  issueAuthToken,
} from '@robis/auth';
import { accountEvents, signups, users } from '@robis/database';
import { emailChangeLinkMail, emailChangeWarningMail, maskAddress } from '@robis/mailer';
import { TERMS_VERSION } from '@robis/shared';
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
} from './harness.ts';

/**
 * Moving an account to a new email address. Done when: it needs the
 * password; the old address is warned and the new one gets a link; the link
 * moves sign-in, once, and only for the latest request; stopping a change
 * voids its link; an address with an account gets a note and no link, while
 * the asker sees the same answer; and the warning's link stops a waiting
 * change or puts the old address back.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const WARNING = 'Your Robis email address is being changed';
const LINK = 'Confirm your new Robis email address';

let counter = 0;
const freshAddress = () => `moved${++counter}-${Date.now()}@robis.test`;

const changeEmail = (actor: Actor, email: string, password = ACTOR_PASSWORD) =>
  request('/auth/me/email', { method: 'POST', actor, payload: { email, password } });

const confirm = (token: string) =>
  request('/auth/email/change', { method: 'POST', payload: { token: decodeURIComponent(token) } });

const notMe = (token: string) =>
  request('/auth/not-me', { method: 'POST', payload: { token: decodeURIComponent(token) } });

async function mailsTo(address: string, subject: string) {
  return (await getMailer()).sent.filter((m) => m.to === address && m.subject === subject);
}

const tokenIn = (text: string, path: string) =>
  new RegExp(`https?://\\S+/${path}\\?token=(\\S+)`).exec(text)?.[1];

async function linkFor(address: string) {
  const mails = await mailsTo(address, LINK);
  return tokenIn(mails.at(-1)?.text ?? '', 'change-email');
}

async function me(actor: Actor) {
  return (await request('/auth/me', { actor })).json().user;
}

async function accountRow(actor: Actor) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb.select().from(users).where(eq(users.id, actor.id));
  return row!;
}

describe('asking for a new address', () => {
  test('needs the password, and not the address you already have', async () => {
    const ana = await createActor('Ana');
    expect((await changeEmail(ana, freshAddress(), 'not the password at all')).statusCode).toBe(
      403,
    );
    const same = await changeEmail(ana, ana.email.toUpperCase());
    expect(same.statusCode).toBe(400);
    expect(same.json().error).toBe('same_email');
    expect((await me(ana)).pendingEmail).toBeNull();
    expect((await getMailer()).sent.filter((m) => m.subject === LINK)).toEqual([]);
  });

  test('warns the old address, mails the new one a link, and the link moves sign-in', async () => {
    const ana = await createActor('Ana');
    const next = freshAddress();
    const asked = await changeEmail(ana, `  ${next.toUpperCase()} `);
    expect(asked.statusCode).toBe(200);
    expect(asked.json() as unknown).toEqual({ pendingEmail: next });
    expect((await me(ana)).pendingEmail).toBe(next);

    const [warning] = await mailsTo(ana.email, WARNING);
    // The old mailbox learns where, but only in part.
    expect(warning!.text).toContain(maskAddress(next));
    expect(warning!.text).not.toContain(next);
    expect(tokenIn(warning!.text, 'not-me')).toBeTruthy();

    const token = await linkFor(next);
    expect(token).toBeTruthy();
    const moved = await confirm(token!);
    expect(moved.statusCode).toBe(200);
    expect(moved.json() as unknown).toEqual({ ok: true, email: next });
    // Once only.
    expect((await confirm(token!)).statusCode).toBe(400);

    const now = await me(ana);
    expect(now).toMatchObject({ email: next, emailVerified: true, pendingEmail: null });
    const signIn = (email: string) =>
      request('/auth/login', { method: 'POST', payload: { email, password: ACTOR_PASSWORD } });
    expect((await signIn(next)).statusCode).toBe(200);
    expect((await signIn(ana.email)).statusCode).toBe(401);
  });

  test('asking again leaves the first link with nothing to confirm', async () => {
    const ana = await createActor('Ana');
    const first = freshAddress();
    const second = freshAddress();
    await changeEmail(ana, first);
    const firstLink = await linkFor(first);
    await changeEmail(ana, second);
    const secondLink = await linkFor(second);

    expect((await confirm(firstLink!)).statusCode).toBe(400);
    expect((await confirm(secondLink!)).json() as unknown).toEqual({ ok: true, email: second });
  });

  test('stopping a change voids its link', async () => {
    const ana = await createActor('Ana');
    const next = freshAddress();
    await changeEmail(ana, next);
    const token = await linkFor(next);
    const stopped = await request('/auth/me/email', { method: 'DELETE', actor: ana });
    expect(stopped.statusCode).toBe(200);
    expect((await me(ana)).pendingEmail).toBeNull();
    expect((await confirm(token!)).statusCode).toBe(400);
    expect((await me(ana)).email).toBe(ana.email);
  });

  test('an address with an account gets a note, not a link, and the asker sees the same', async () => {
    const ana = await createActor('Ana');
    const bea = await createActor('Bea');
    const asked = await changeEmail(ana, bea.email);
    expect(asked.statusCode).toBe(200);
    expect(asked.json() as unknown).toEqual({ pendingEmail: bea.email });

    expect(await mailsTo(bea.email, LINK)).toEqual([]);
    const [note] = await mailsTo(bea.email, 'Your Robis email address');
    expect(note!.text).toContain('already belongs to a Robis account');
    expect(note!.text).not.toContain('token=');
  });

  test('an old address never confirmed is not warned; the new one still gets its link', async () => {
    const quiet = await createActor('Quiet', { unconfirmed: true });
    const next = freshAddress();
    await changeEmail(quiet, next);
    expect(await mailsTo(quiet.email, WARNING)).toEqual([]);
    expect(await linkFor(next)).toBeTruthy();
  });
});

describe('the warning to the old address', () => {
  async function warningLink(actor: Actor) {
    const [warning] = await mailsTo(actor.email, WARNING);
    return tokenIn(warning!.text, 'not-me')!;
  }

  test('its link stops a change still waiting', async () => {
    const ana = await createActor('Ana');
    const next = freshAddress();
    await changeEmail(ana, next);
    const token = await linkFor(next);

    expect((await notMe(await warningLink(ana))).statusCode).toBe(200);
    const row = await accountRow(ana);
    expect(row.pendingEmail).toBeNull();
    expect((await confirm(token!)).statusCode).toBe(400);
  });

  test('its link puts the old address back once the change is made', async () => {
    const ana = await createActor('Ana');
    const next = freshAddress();
    await changeEmail(ana, next);
    const undo = await warningLink(ana);
    await confirm((await linkFor(next))!);
    expect((await accountRow(ana)).email).toBe(next);

    expect((await notMe(undo)).statusCode).toBe(200);
    const row = await accountRow(ana);
    expect(row.email).toBe(ana.email);
    // Who opened the link is not known, so the address waits to be confirmed again.
    expect(row.emailVerifiedAt).toBeNull();
    expect(row.previousEmail).toBeNull();

    const { ownerDb } = await getHarness();
    const [event] = await ownerDb
      .select({ payload: accountEvents.payload })
      .from(accountEvents)
      .where(and(eq(accountEvents.userId, ana.id), eq(accountEvents.eventType, 'auth.not_me')));
    expect(JSON.parse(event!.payload)).toMatchObject({ emailRestored: true });
  });
});

describe('after a change', () => {
  const DAY = 24 * 60 * 60_000;

  async function warningLinks(actor: Actor) {
    return (await mailsTo(actor.email, WARNING)).map((m) => tokenIn(m.text, 'not-me')!);
  }

  async function move(actor: Actor, to: string) {
    await changeEmail(actor, to);
    expect((await confirm((await linkFor(to))!)).statusCode).toBe(200);
  }

  test('a second move in the week still lets the first warning put back the first address', async () => {
    const ana = await createActor('Ana');
    const first = freshAddress();
    const second = freshAddress();
    await move(ana, first);
    const [undo] = await warningLinks(ana);
    // The second warning goes to the first new address, not to Ana's own.
    await move({ ...ana, email: first }, second);

    expect((await notMe(undo!)).statusCode).toBe(200);
    expect((await accountRow(ana)).email).toBe(ana.email);
  });

  test("another mail's not-me link stops a waiting change but does not undo a made one", async () => {
    const ana = await createActor('Ana');
    const next = freshAddress();
    await move(ana, next);
    // A token made afterwards mails its own warning, with its own link, to the new address.
    await request('/me/tokens', {
      method: 'POST',
      actor: ana,
      payload: { name: 'Bot', write: false, lifetimeDays: null, password: ACTOR_PASSWORD },
    });
    const [tokenMail] = (await getMailer()).sent.filter(
      (m) => m.to === next && m.subject.startsWith('An API token'),
    );
    expect((await notMe(tokenIn(tokenMail!.text, 'not-me')!)).statusCode).toBe(200);
    expect((await accountRow(ana)).email).toBe(next);
  });

  test('a reset link sent to the old address stops working', async () => {
    const ana = await createActor('Ana');
    const { ownerDb } = await getHarness();
    const reset = await issueAuthToken(ownerDb, ana.id, 'password_reset');
    await move(ana, freshAddress());
    expect(await consumeAuthToken(ownerDb, reset.token, 'password_reset')).toBeNull();
  });

  test('an address just left stays kept for its owner for the week', async () => {
    const ana = await createActor('Ana');
    const bea = await createActor('Bea');
    await move(ana, freshAddress());
    await changeEmail(bea, ana.email);
    const [note] = await mailsTo(ana.email, 'Your Robis email address');
    expect(note!.text).toContain('already belongs to a Robis account');
    expect(await mailsTo(ana.email, LINK)).toEqual([]);
  });

  test('sign-up cannot take an address just left, from a new link or an old one', async () => {
    const ana = await createActor('Ana');
    await move(ana, freshAddress());
    // Ana's own sign-up was mailed there too; only what comes after counts.
    const before = (await getMailer()).sent.length;

    const started = await request('/auth/signup', {
      method: 'POST',
      payload: { email: ana.email },
    });
    // The same answer as ever, and nothing sent.
    expect(started.statusCode).toBe(202);
    expect((await getMailer()).sent.slice(before).filter((m) => m.to === ana.email)).toEqual([]);

    // A link made before the move, finished after it.
    const { ownerDb } = await getHarness();
    const token = generateSessionToken();
    await ownerDb.insert(signups).values({
      email: ana.email,
      tokenHash: hashSessionToken(token),
      expiresAt: new Date(Date.now() + DAY),
    });
    const finished = await request('/auth/register', {
      method: 'POST',
      payload: {
        token,
        name: 'Someone Else',
        username: `else_${Date.now()}`,
        password: ACTOR_PASSWORD,
        ageConfirmed: true,
        termsVersion: TERMS_VERSION,
      },
    });
    expect(finished.statusCode).toBe(409);
    expect(finished.json().error).toBe('email_held');
  });

  test('changes nobody confirmed, and old addresses past their week, are forgotten', async () => {
    const ana = await createActor('Ana');
    const bea = await createActor('Bea');
    await move(ana, freshAddress());
    await changeEmail(bea, freshAddress());
    const { workerDb } = await getHarness();

    // Run as the worker, whose grant is just these columns.
    await forgetStaleEmailChanges(workerDb, new Date(Date.now() + DAY + 1000));
    expect((await accountRow(bea)).pendingEmail).toBeNull();
    expect((await accountRow(ana)).previousEmail).toBe(ana.email);

    await forgetStaleEmailChanges(workerDb, new Date(Date.now() + 8 * DAY));
    expect((await accountRow(ana)).previousEmail).toBeNull();
  });

  test('one address is asked for a few times a day at most, from any accounts', async () => {
    const target = freshAddress();
    const statuses: number[] = [];
    for (const name of ['A', 'B', 'C', 'D']) {
      statuses.push((await changeEmail(await createActor(name), target)).statusCode);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
  });
});

describe('the mails', () => {
  test('show an address only in part to the old mailbox', () => {
    expect(maskAddress('nina@example.com')).toBe('n***@example.com');
    expect(maskAddress('broken')).toBe('***');
    const warning = emailChangeWarningMail(
      'old@example.com',
      { newAddress: 'nina@example.com', at: new Date('2026-12-22T10:00:00Z') },
      'https://robis.test/not-me?token=x',
      7 * 24 * 60,
    );
    expect(warning.text).toContain('n***@example.com');
    expect(warning.text).toContain('7 days');
    expect(warning.text).toContain('UTC');
  });

  test('tell a stranger nothing changes unless the link is opened', () => {
    const mail = emailChangeLinkMail(
      'new@example.com',
      'https://robis.test/change-email?token=x',
      1440,
    );
    expect(mail.text).toContain('nothing changes unless the link');
    expect(mail.text).toContain('24 hours');
  });
});
