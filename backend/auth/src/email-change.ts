import { authTokens, type Executor, pgErrorCode, UNIQUE_VIOLATION, users } from '@robis/database';
import { and, eq, gt, isNotNull, lt, ne, or } from 'drizzle-orm';
import {
  EMAIL_VERIFICATION_TTL_MS,
  issueAuthToken,
  NOT_ME_TTL_MS,
  revokeAuthTokens,
} from './auth-tokens.ts';
import { hashSessionToken } from './tokens.ts';

/**
 * Moving an account to a new email address.
 *
 * Asked for with the password, the new address waits in `pending_email`
 * until the link mailed there is opened; sign-in stays on the old one until
 * then. Each link is bound to the request it answers (the time it was asked
 * for), so asking again, or cancelling, leaves an older link with nothing to
 * confirm. The old address is warned with its own "not me" link, which
 * cancels a change still waiting and, for a week, puts back the address the
 * account had before.
 */

/** The request a link or a mail job answers: when the change was asked for. */
export const emailChangeSubject = (askedAt: Date) => askedAt.toISOString();

/** The subject of the "not me" link in a change warning: only it may put an address back. */
export const EMAIL_CHANGE_UNDO = 'email_change';

/** How long a change asked for waits for its link, the link's own life. */
const PENDING_TTL_MS = EMAIL_VERIFICATION_TTL_MS;

/** Issue the link for the change asked for at `askedAt`. */
export function issueEmailChangeToken(db: Executor, userId: string, askedAt: Date) {
  return issueAuthToken(db, userId, 'email_change', new Date(), emailChangeSubject(askedAt));
}

/** Whether a change asked for at `askedAt` can still be confirmed. */
export function changeStillWaiting(askedAt: Date | null, now: Date = new Date()): boolean {
  return askedAt !== null && now.getTime() - askedAt.getTime() < PENDING_TTL_MS;
}

/**
 * Spend a link of one purpose, returning whose it was and what it answers,
 * or null. As `consumeAuthToken`: the delete is the check.
 */
export async function spendAuthToken(
  db: Executor,
  token: string,
  purpose: 'email_change' | 'not_me',
  now: Date = new Date(),
): Promise<{ userId: string; subject: string | null } | null> {
  if (!token) return null;
  const [spent] = await db
    .delete(authTokens)
    .where(
      and(
        eq(authTokens.tokenHash, hashSessionToken(token)),
        eq(authTokens.purpose, purpose),
        gt(authTokens.expiresAt, now),
      ),
    )
    .returning({ userId: authTokens.userId, subject: authTokens.subject });
  return spent ?? null;
}

/**
 * Whether an account moved away from this address within the week: its
 * warning link may yet put it back, so no one else may take it meanwhile.
 */
export async function addressKeptForLastOwner(
  db: Executor,
  address: string,
  now: Date = new Date(),
): Promise<boolean> {
  const recently = new Date(now.getTime() - NOT_ME_TTL_MS);
  const [holder] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.previousEmail, address), gt(users.emailChangedAt, recently)))
    .limit(1);
  return Boolean(holder);
}

/**
 * Whether an address belongs to an account other than this one, or is one
 * another account left within the week: that owner's warning link may yet
 * put it back.
 */
export async function addressTakenByOther(
  db: Executor,
  address: string,
  userId: string,
  now: Date = new Date(),
) {
  const recently = new Date(now.getTime() - NOT_ME_TTL_MS);
  const [holder] = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        ne(users.id, userId),
        or(
          eq(users.email, address),
          and(eq(users.previousEmail, address), gt(users.emailChangedAt, recently)),
        ),
      ),
    )
    .limit(1);
  return Boolean(holder);
}

/**
 * Links mailed to an address the account no longer has: a reset or a
 * confirmation link sitting in that mailbox must not still work.
 */
export async function revokeAddressLinks(db: Executor, userId: string) {
  await revokeAuthTokens(db, userId, 'password_reset');
  await revokeAuthTokens(db, userId, 'email_verification');
}

/**
 * Where the account was before its last change, for the week the warning's
 * link may put it back. A second change inside that week keeps the first
 * one's: otherwise an intruder who moved twice would have the warning's link
 * put back their own first address.
 */
export function previousAfterChange(
  row: { email: string; previousEmail: string | null; emailChangedAt: Date | null },
  now: Date,
): { previousEmail: string; emailChangedAt: Date } {
  const inWeek = row.emailChangedAt && now.getTime() - row.emailChangedAt.getTime() < NOT_ME_TTL_MS;
  if (inWeek && row.previousEmail) {
    return { previousEmail: row.previousEmail, emailChangedAt: row.emailChangedAt! };
  }
  return { previousEmail: row.email, emailChangedAt: now };
}

/** Drop a waiting change and its links. */
export async function cancelEmailChange(db: Executor, userId: string) {
  await db
    .update(users)
    .set({ pendingEmail: null, pendingEmailAt: null })
    .where(eq(users.id, userId));
  await revokeAuthTokens(db, userId, 'email_change');
}

/**
 * For "this was not me": stop a change still waiting and, when `restore` (the
 * link came from a change warning), put back the address from before the
 * change, if that was within the week and no other account holds it. The
 * address put back is unconfirmed until its owner confirms it again, as who
 * used the link is not known. Returns whether it was put back.
 *
 * The put-back runs in a savepoint: an address taken by a sign-up at that
 * very moment fails only this step, never the signing out around it.
 */
export async function undoEmailChange(
  db: Executor,
  userId: string,
  options: { restore: boolean; now?: Date },
): Promise<boolean> {
  await cancelEmailChange(db, userId);
  if (!options.restore) return false;
  const now = options.now ?? new Date();
  const [row] = await db
    .select({ previousEmail: users.previousEmail, changedAt: users.emailChangedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const previous = row?.previousEmail;
  const recent = row?.changedAt && now.getTime() - row.changedAt.getTime() < NOT_ME_TTL_MS;
  if (!previous || !recent) return false;
  const [other] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, previous), ne(users.id, userId)))
    .limit(1);
  if (other) return false;
  try {
    await db.transaction(async (savepoint) => {
      await savepoint
        .update(users)
        .set({ email: previous, emailVerifiedAt: null, previousEmail: null, emailChangedAt: null })
        .where(eq(users.id, userId));
    });
  } catch (error) {
    if (pgErrorCode(error) === UNIQUE_VIOLATION) return false;
    throw error;
  }
  await revokeAddressLinks(db, userId);
  return true;
}

/**
 * Housekeeping: a change nobody confirmed is forgotten once its link has
 * died, and the address before a change once the week to put it back is
 * over. Neither address is kept longer than it can be used.
 */
export async function forgetStaleEmailChanges(db: Executor, now: Date = new Date()) {
  await db
    .update(users)
    .set({ pendingEmail: null, pendingEmailAt: null })
    .where(
      and(
        isNotNull(users.pendingEmailAt),
        lt(users.pendingEmailAt, new Date(now.getTime() - PENDING_TTL_MS)),
      ),
    );
  await db
    .update(users)
    .set({ previousEmail: null, emailChangedAt: null })
    .where(
      and(
        isNotNull(users.emailChangedAt),
        lt(users.emailChangedAt, new Date(now.getTime() - NOT_ME_TTL_MS)),
      ),
    );
}
