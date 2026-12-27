import {
  howToConfirm,
  sessionConfirmedUntil,
  spendSessionConfirmation,
  verifyPassword,
} from '@robis/auth';
import { type Database, signInLinks, users } from '@robis/database';
import { isSignInProvider } from '@robis/shared';
import { eq } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import { ApiError } from './errors.ts';
import { sessionToken } from './plugins/authz.ts';

/**
 * An account made by signing in with another provider has no password of
 * its own until one is set from a reset link: asked for one, it is told
 * so, rather than that the password it does not have is wrong.
 */
export const noPasswordYet = () =>
  new ApiError(
    403,
    'no_password',
    'This account has no password yet. Set one with Forgot password on the sign-in page, then try again.',
  );

/**
 * Ask for the password again before something that cannot be undone:
 * deleting a workspace, deleting the account. A session is enough to work
 * in Robis; it is not enough to destroy it, because a session is exactly
 * what is left behind on a borrowed or stolen laptop.
 *
 * Argon2 makes each check expensive by design, so the routes that call
 * this are rate limited like sign-in.
 */
export async function confirmPassword(db: Database, userId: string, password: string) {
  const [row] = await db
    .select({ passwordHash: users.passwordHash, passwordless: users.passwordless })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (row?.passwordless) throw noPasswordYet();
  if (!row || !(await verifyPassword(row.passwordHash, password))) {
    throw new ApiError(403, 'password_incorrect', 'That password is not right');
  }
}

/** How a route asking "is it you?" was answered. */
type ConfirmedBy = 'password' | 'provider';

const confirmNeeded = () =>
  new ApiError(
    403,
    'confirm_needed',
    'Confirm it’s you by signing in again with the provider you use, then try again.',
  );

/**
 * The password again, or, for an account with no password of its own,
 * signing in again with a provider linked to it, just now and in this
 * session: for deleting the account, taking a copy of it and linking
 * another provider, so an account made with Google is not shut out of
 * these until it sets a password. An account with a password is always
 * asked for it. An API token is never a session, so it can never be
 * confirmed this way.
 *
 * `before` is whatever else the action asks (a two-factor code, say),
 * told how it was confirmed. It runs before a provider confirmation is
 * used, so a wrong code leaves it to be used again; then the confirmation
 * is used up, in the same statement that finds it still good, so it counts
 * for one action only.
 */
export async function confirmItIsYou(
  db: Database,
  request: FastifyRequest,
  userId: string,
  password: string,
  before: (by: ConfirmedBy) => Promise<void> = async () => {},
): Promise<ConfirmedBy> {
  const token = sessionToken(request);
  const [[row], confirmedUntil, links] = await Promise.all([
    db
      .select({ passwordless: users.passwordless })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
    sessionConfirmedUntil(db, token, userId),
    db
      .select({ provider: signInLinks.provider })
      .from(signInLinks)
      .where(eq(signInLinks.userId, userId)),
  ]);
  const how = howToConfirm({
    password,
    passwordless: row?.passwordless === true,
    sessionConfirmed: confirmedUntil !== null,
    linked: links.flatMap((link) => (isSignInProvider(link.provider) ? [link.provider] : [])),
  });
  if (how === 'check_password') {
    await confirmPassword(db, userId, password);
    await before('password');
    return 'password';
  }
  if (how === 'confirmed') {
    await before('provider');
    if (!(await spendSessionConfirmation(db, token, userId))) throw confirmNeeded();
    return 'provider';
  }
  if (how === 'password_required') {
    throw new ApiError(403, 'password_required', 'Enter your password to confirm');
  }
  if (how === 'confirm_with_provider') throw confirmNeeded();
  if (how === 'set_password') {
    throw new ApiError(
      403,
      'set_password',
      'GitHub cannot confirm it’s you. Set a password with Forgot password on the sign-in page, then try again.',
    );
  }
  throw noPasswordYet();
}
