import { z } from 'zod';
import { consentSchema } from '../consent.ts';
import { PASSWORD_MAX_LENGTH } from '../limits.ts';
import { SIGN_IN_PROVIDERS } from '../sign-in-providers.ts';
import { usernameSchema } from '../usernames.ts';
import { publicUser } from './auth.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Signing in with Google, GitHub or a company's own sign-in, where the
 * operator has turned them on. The browser is sent to the provider and
 * back to the callback, which sends it on to a page: signed in, to the
 * sign-up form for someone new, or back with a `sign-in-error`.
 */

const ok = z.object({ ok: z.literal(true) });
const provider = z.object({ provider: z.enum(SIGN_IN_PROVIDERS) });
/** The provider's page to send the browser to. */
const toProvider = z.object({ url: z.string() });
/** A provider the server offers, and the name its button shows. */
export const offeredProvider = z.object({ id: z.enum(SIGN_IN_PROVIDERS), label: z.string() });
/** What the provider sends back: each a single short value when present. */
const answer = z.string().max(2048).optional();

export const signInProviderContracts = {
  'auth.providerStart': contract({
    method: 'POST',
    path: '/auth/providers/:provider/start',
    summary:
      'Start signing in with a provider: a short-lived cookie ties the answer to this browser.',
    params: provider,
    response: toProvider,
  }),
  'auth.providerCallback': contract({
    method: 'GET',
    path: '/auth/providers/:provider/callback',
    summary:
      'Where the provider sends the browser back: on to the app, the sign-up form, or the page it came from.',
    params: provider,
    query: z.object({ code: answer, state: answer, error: answer }),
    status: 302,
    response: null,
  }),
  'auth.providerSignup': contract({
    method: 'GET',
    path: '/auth/providers/sign-up',
    summary: 'Who a provider said a new person is, for the sign-up form this browser was sent to.',
    response: z.object({
      provider: z.enum(SIGN_IN_PROVIDERS),
      label: z.string(),
      email: z.string(),
      name: z.string().nullable(),
    }),
  }),
  'auth.providerRegister': contract({
    method: 'POST',
    path: '/auth/providers/sign-up',
    summary:
      'Make an account for someone new from a provider, after the age and terms question, and sign in.',
    body: consentSchema.extend({
      name: z.string().trim().min(1).max(80),
      username: usernameSchema,
    }),
    status: 201,
    response: z.object({ user: publicUser }),
  }),
  'signInMethods.list': contract({
    method: 'GET',
    path: '/auth/sign-in-methods',
    summary:
      'How you sign in: whether you have a password, how many passkeys, and the providers linked.',
    response: z.object({
      password: z.boolean(),
      passkeys: z.number().int(),
      linked: z.array(
        z.object({
          provider: z.enum(SIGN_IN_PROVIDERS),
          label: z.string(),
          /** The address the provider gave at the last sign-in. */
          email: z.string(),
          createdAt: timestamp,
          lastUsedAt: timestamp.nullable(),
        }),
      ),
      /** The providers this server offers. */
      offered: z.array(offeredProvider),
      /**
       * Until when this session counts as confirmed with a linked provider,
       * in place of the password; null when it does not.
       */
      confirmedUntil: timestamp.nullable(),
    }),
  }),
  'signInMethods.link': contract({
    method: 'POST',
    path: '/auth/sign-in-methods/:provider',
    summary:
      'Start linking a provider to your account: asks for the password again, and a code too when two-factor is on.',
    params: provider,
    body: z.object({
      /** Empty when this session has just confirmed with a linked provider instead. */
      password: z.string().max(PASSWORD_MAX_LENGTH).default(''),
      /** A code from the authenticator app, or a recovery code: needed when two-factor is on. */
      code: z.string().trim().min(1).max(40).optional(),
    }),
    response: toProvider,
  }),
  'signInMethods.confirm': contract({
    method: 'POST',
    path: '/auth/sign-in-methods/:provider/confirm',
    summary:
      'For an account with no password: confirm it is you by signing in again with a provider linked to it (not GitHub, which answers 409 cannot_confirm_with_provider). The provider must ask you to sign in again; then, once within five minutes, this session may delete the account, take a copy of it or link another provider without the password (with two-factor on, still with a code).',
    params: provider,
    response: toProvider,
  }),
  'signInMethods.unlink': contract({
    method: 'DELETE',
    path: '/auth/sign-in-methods/:provider',
    summary: 'Unlink a provider, while another way to sign in remains.',
    params: provider,
    response: ok,
  }),
};
