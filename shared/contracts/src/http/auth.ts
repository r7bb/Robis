import { z } from 'zod';
import { accountLocaleSchema } from '../locales.ts';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
  uuid,
} from '../schemas.ts';
import { STATUS_EMOJI_MAX, STATUS_TEXT_MAX } from '../user-status.ts';
import { avatar, userStatus } from './common.ts';
import { contract, timestamp } from './contract.ts';

/** Who an account is, as it is shown back to its owner. */
export const publicUser = z.object({
  id: uuid,
  email: z.string(),
  name: z.string(),
  /** The app-specific `@handle`. */
  username: z.string(),
});

/** Your own account, with what the app asks before anything else. */
const me = publicUser.extend({
  /** Null until a picture is chosen; the welcome step asks for one. */
  avatar,
  /** The time zone you share with teammates, or null for none (the default). */
  localTimeZone: z.string().nullable().default(null),
  /** Your status, as teammates see it beside your name; null for none or one past its time. */
  status: userStatus,
  /** Whether the Monday summary email is on; off until asked for. */
  weeklySummary: z.boolean().default(false),
  /** The language chosen for Robis, on every device; null to follow the browser. */
  locale: accountLocaleSchema.default(null),
  /**
   * Whether the current terms are agreed to. When `needed`, the app asks
   * before anything else and the server refuses workspace use.
   */
  consent: z.object({
    needed: z.boolean(),
    termsVersion: z.string().nullable(),
    current: z.string(),
  }),
  /** False for an account whose username was given to it; asked once. */
  usernameConfirmed: z.boolean(),
  /**
   * False while the password is one an operator set (`grant:owner`): the
   * app asks for the person's own at sign-in, before anything else.
   */
  passwordChosen: z.boolean(),
  /** Whether the address has been confirmed. Joining a workspace needs it. */
  emailVerified: z.boolean(),
  emailVerifiedAt: timestamp.nullable(),
  /** A new address asked for and waiting for the link mailed there; null for none. */
  pendingEmail: z.string().nullable().default(null),
  /** When this account is a visitor's sandbox, the time it is removed; null for a real account. */
  sandboxUntil: timestamp.nullable().default(null),
  /** When the account was made, so a look back at the year is offered only to someone there for it. */
  createdAt: timestamp.nullable().default(null),
  /** Whether two-factor sign-in is on (C4): a workspace may require it. */
  twoFactorEnabled: z.boolean(),
});

const ok = z.object({ ok: z.literal(true) });

export const authContracts = {
  'auth.register': contract({
    method: 'POST',
    path: '/auth/register',
    summary: 'Make an account from a sign-up link, and sign in.',
    body: registerSchema,
    status: 201,
    response: z.object({ user: publicUser }),
  }),
  'auth.login': contract({
    method: 'POST',
    path: '/auth/login',
    summary:
      'Sign in; the session is a cookie. With two-factor on, a challenge comes back instead.',
    body: loginSchema,
    response: z.union([
      z.object({ user: publicUser }),
      z.object({
        /**
         * The password was right and a second step is owed (C4): no session
         * yet. The challenge is finished at `/auth/login/two-factor`.
         */
        twoFactor: z.object({ challenge: z.string(), expiresAt: timestamp }),
      }),
    ]),
  }),
  'auth.loginTwoFactor': contract({
    method: 'POST',
    path: '/auth/login/two-factor',
    summary: 'Finish a sign-in with a code from the app or a recovery code.',
    body: z.object({
      challenge: z.string().min(1).max(100),
      code: z.string().trim().min(1).max(40),
    }),
    response: z.object({ user: publicUser }),
  }),
  'auth.logout': contract({
    method: 'POST',
    path: '/auth/logout',
    summary: 'Sign out of this browser.',
    response: ok,
  }),
  'auth.session': contract({
    method: 'GET',
    path: '/auth/session',
    summary:
      'Whether this browser is signed in, and nothing more: always 200, for pages anyone may visit.',
    response: z.object({ signedIn: z.boolean() }),
  }),
  'auth.me': contract({
    method: 'GET',
    path: '/auth/me',
    summary: 'Your own account.',
    response: z.object({ user: me }),
  }),
  'auth.updateMe': contract({
    method: 'PATCH',
    path: '/auth/me',
    summary: 'Change your name or username; an old username is held for 90 days.',
    body: updateProfileSchema,
    response: z.object({ user: publicUser }),
  }),
  'auth.setLocalTime': contract({
    method: 'PUT',
    path: '/auth/me/local-time',
    summary:
      'Share your time zone, so people in your workspaces see your local time, or stop with null. Off until you choose it.',
    body: z.object({ timeZone: z.string().max(64).nullable() }),
    response: z.object({ localTimeZone: z.string().nullable() }),
  }),
  'auth.setStatus': contract({
    method: 'PUT',
    path: '/auth/me/status',
    summary:
      'Set your status: an emoji and a few words shown beside your name, clearing by itself at `until`, or never with null.',
    body: z.object({
      emoji: z.string().trim().max(STATUS_EMOJI_MAX),
      text: z.string().trim().max(STATUS_TEXT_MAX),
      until: z.iso.datetime({ offset: true }).nullable(),
    }),
    response: z.object({ status: userStatus }),
  }),
  'auth.clearStatus': contract({
    method: 'DELETE',
    path: '/auth/me/status',
    summary: 'Clear your status.',
    response: z.object({ status: userStatus }),
  }),
  'auth.setWeeklySummary': contract({
    method: 'PUT',
    path: '/auth/me/weekly-summary',
    summary:
      'Turn the Monday summary email on or off: what you finished, what is due, and any triage week. Off until you choose it.',
    body: z.object({ enabled: z.boolean() }),
    response: z.object({ weeklySummary: z.boolean() }),
  }),
  'auth.setLocale': contract({
    method: 'PUT',
    path: '/auth/me/locale',
    summary:
      'Choose the language Robis speaks to you, on every device you sign in on, or follow each browser with null.',
    body: z.object({ locale: accountLocaleSchema }),
    response: z.object({ locale: accountLocaleSchema }),
  }),
  'auth.usernameAvailable': contract({
    method: 'GET',
    path: '/auth/username-available',
    summary: 'Whether a username can be had, and if not, why.',
    // Anything but one string (a repeated parameter, say) is simply not a username.
    query: z.object({ username: z.unknown().optional() }),
    response: z.object({
      username: z.string(),
      available: z.boolean(),
      reason: z.string().nullable(),
    }),
  }),
  'auth.changePassword': contract({
    method: 'POST',
    path: '/auth/password',
    summary: 'Change your password; every other session ends.',
    body: changePasswordSchema,
    response: ok,
  }),
  'auth.sessions': contract({
    method: 'GET',
    path: '/auth/sessions',
    summary: 'Where you are signed in.',
    response: z.object({
      sessions: z.array(
        z.object({
          id: uuid,
          createdAt: timestamp,
          lastUsedAt: timestamp,
          userAgent: z.string().nullable(),
          current: z.boolean(),
        }),
      ),
    }),
  }),
  'auth.revokeSessions': contract({
    method: 'DELETE',
    path: '/auth/sessions',
    summary: 'Sign out everywhere but here.',
    response: z.object({ revoked: z.number().int() }),
  }),
  'auth.revokeSession': contract({
    method: 'DELETE',
    path: '/auth/sessions/:sessionId',
    summary:
      'Sign out one of your other sessions, such as a lost phone. Not this one, nor anyone else’s: both answer 404.',
    params: z.object({ sessionId: uuid }),
    response: z.object({ ok: z.literal(true) }),
  }),
} as const;
