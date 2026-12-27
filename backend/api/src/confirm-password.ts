import { howToConfirm, sessionConfirmedUntil, verifyPassword } from '@robis/auth';
import { type Database, signInLinks, users } from '@robis/database';
import { count, eq } from 'drizzle-orm';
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

/**
 * The password again, or, for this session, signing in again with a
 * provider linked to the account in the last ten minutes: for deleting the
 * account, taking a copy of it and linking another provider, so an account
 * made with Google is not shut out of these until it sets a password.
 * An API token is never a session, so it can never be confirmed this way.
 */
export async function confirmItIsYou(
  db: Database,
  request: FastifyRequest,
  userId: string,
  password: string,
) {
  const [row] = await db
    .select({ passwordless: users.passwordless })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const [confirmedUntil, [links]] = await Promise.all([
    sessionConfirmedUntil(db, sessionToken(request), userId),
    db.select({ n: count() }).from(signInLinks).where(eq(signInLinks.userId, userId)),
  ]);
  const how = howToConfirm({
    password,
    passwordless: row?.passwordless === true,
    sessionConfirmed: confirmedUntil !== null,
    linkedProviders: links?.n ?? 0,
  });
  if (how === 'confirmed') return;
  if (how === 'check_password') return confirmPassword(db, userId, password);
  if (how === 'password_required') {
    throw new ApiError(403, 'password_required', 'Enter your password to confirm');
  }
  if (how === 'confirm_with_provider') {
    throw new ApiError(
      403,
      'confirm_needed',
      'Confirm it’s you by signing in again with the provider you use, then try again.',
    );
  }
  throw noPasswordYet();
}
