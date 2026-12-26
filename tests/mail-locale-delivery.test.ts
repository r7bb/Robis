import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  ACTOR_PASSWORD,
  type Actor,
  closeHarness,
  createActor,
  createWorkspace,
  getMailer,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Emails in their reader's language (C9), as the worker sends them: the
 * account's own when the recipient has one, English when it keeps none or
 * no account is behind the address. The words themselves are checked in
 * mail-locale.test.ts; this checks which language each sender picks.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const setLocale = (actor: Actor, locale: 'en' | 'es' | null) =>
  request('/auth/me/locale', { method: 'PUT', actor, payload: { locale } });

const forgot = (email: string) =>
  request('/auth/password/forgot', { method: 'POST', payload: { email } });

const inviteByEmail = (actor: Actor, workspaceId: string, email: string) =>
  request(`/workspaces/${workspaceId}/members`, {
    method: 'POST',
    actor,
    payload: { email, role: 'MEMBER' },
  });

const changeEmail = (actor: Actor, email: string) =>
  request('/auth/me/email', {
    method: 'POST',
    actor,
    payload: { email, password: ACTOR_PASSWORD },
  });

let counter = 0;
const freshAddress = () => `lang${++counter}-${Date.now()}@robis.test`;

describe('a password reset', () => {
  test('arrives in Spanish for an account that keeps Spanish, with its link', async () => {
    const ana = await createActor('Ana');
    expect((await setLocale(ana, 'es')).statusCode).toBe(200);

    await forgot(ana.email);

    const mail = (await getMailer()).lastTo(ana.email);
    expect(mail?.subject).toBe('Restablece tu contraseña de Robis');
    expect(mail?.text).toContain('Si no lo pediste, ignora este mensaje.');
    expect(mail?.text).toContain('/reset-password?token=');
  });

  test('stays English for an account that keeps none', async () => {
    const bo = await createActor('Bo');
    await setLocale(bo, 'es');
    await setLocale(bo, null);

    await forgot(bo.email);

    expect((await getMailer()).lastTo(bo.email)?.subject).toBe('Reset your Robis password');
  });
});

describe('an invitation by email', () => {
  test('is in the language of the confirmed account behind the address, else English', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner, 'Design');
    const ana = await createActor('Ana');
    await setLocale(ana, 'es');
    const nobody = freshAddress();

    await inviteByEmail(owner, workspace.id, ana.email);
    await inviteByEmail(owner, workspace.id, nobody);

    const mailer = await getMailer();
    expect(mailer.lastTo(ana.email)?.subject).toBe(
      'Te han invitado a un espacio de trabajo en Robis',
    );
    expect(mailer.lastTo(ana.email)?.text).toContain('“Design”');
    expect(mailer.lastTo(nobody)?.subject).toBe('You have been invited to a workspace on Robis');
  });

  test('an address its account has not confirmed gets English', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner, 'Design');
    const claim = await createActor('Claim', { unconfirmed: true });
    await setLocale(claim, 'es');

    await inviteByEmail(owner, workspace.id, claim.email);

    expect((await getMailer()).lastTo(claim.email)?.subject).toBe(
      'You have been invited to a workspace on Robis',
    );
  });
});

describe('a change of email address', () => {
  test('the warning and the link both follow the account that asked', async () => {
    const ana = await createActor('Ana');
    await setLocale(ana, 'es');
    const next = freshAddress();

    expect((await changeEmail(ana, next)).statusCode).toBe(200);

    const mailer = await getMailer();
    expect(mailer.lastTo(ana.email)?.subject).toBe(
      'Se está cambiando tu dirección de correo de Robis',
    );
    expect(mailer.lastTo(next)?.subject).toBe('Confirma tu nueva dirección de correo de Robis');
  });

  test('the note to an address already taken is in its own account’s language', async () => {
    const ana = await createActor('Ana');
    const holder = await createActor('Holder');
    await setLocale(holder, 'es');

    await changeEmail(ana, holder.email);

    const mailer = await getMailer();
    expect(mailer.lastTo(holder.email)?.subject).toBe('Tu dirección de correo de Robis');
    // The one who asked keeps none: their own warning stays English.
    expect(mailer.lastTo(ana.email)?.subject).toBe('Your Robis email address is being changed');
  });
});
