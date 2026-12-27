import {
  consumeAuthToken,
  EMAIL_CHANGE_UNDO,
  forgetDevices,
  hashPassword,
  removeAllPasskeys,
  removeAllSignInLinks,
  revokeAllSessions,
  revokeAuthTokens,
  revokeSignInChallenges,
  spendAuthToken,
  undoEmailChange,
} from '@robis/auth';
import {
  clearMailStop,
  type Database,
  queuePasswordResetMail,
  recordAccountEvent,
  users,
} from '@robis/database';
import { contracts } from '@robis/shared';
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { RateLimits } from '../app.ts';
import { serve } from '../contract.ts';
import { assertPasswordAllowed } from '../demo-password.ts';
import type { Env } from '../env.ts';
import { ApiError } from '../errors.ts';
import { currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { clearSignInFailures } from '../plugins/sign-in-waits.ts';
import { createVerificationSender } from '../verification.ts';

/**
 * Getting back into an account, and proving an address is yours.
 *
 * Split from `auth.ts`, which had grown to hold two unrelated stories --
 * signing in, and recovering access -- in one 300-line function. These routes
 * also share a threat model the login routes do not: the secret arrives by
 * email rather than from memory, so it must be short-lived, single-use, and
 * useless to someone who merely knows the address.
 */

export type RecoveryDeps = {
  db: Database;
  env: Env;
  limits: RateLimits;
};

/**
 * Minimum time the forgot-password endpoint takes to answer.
 *
 * The work for a known address (a select plus a queue insert) is more than
 * for an unknown one (a single select), so without a floor the response time
 * states whether the account exists. The send itself happens later, in the
 * worker, so SMTP latency never reaches this reply; the floor covers the
 * difference that is left.
 *
 * Long enough to cover an insert under load, short enough not to be felt.
 */
export const FORGOT_FLOOR_MS = 400;

/**
 * Confirmation emails one account can ask for in an hour. At most one is
 * ever waiting (the queue keeps one per account), so this bounds how many a
 * determined clicker can have delivered, not how many are queued.
 */
const RESENDS_PER_HOUR = 5;

export async function authRecoveryRoutes(app: FastifyInstance, opts: RecoveryDeps) {
  const { db, env, limits } = opts;

  const sendVerification = createVerificationSender({ db, log: app.log });

  /*
   * Each endpoint gets its own bucket.
   *
   * They previously shared one named `auth`, so a burst of reset requests
   * could lock the same address out of signing in, and behind one office NAT
   * could lock out everybody. Separate names stop one abused endpoint from
   * spending another's budget.
   */
  const perCaller = (name: string) =>
    rateLimit({ name, limit: limits.authPerMinute, windowMs: 60_000 });

  /**
   * Reset requests are also limited per *recipient*.
   *
   * A caller-keyed limit does not protect the person being mailed: the
   * attacker chooses the address, so a handful of addresses is enough to
   * flood one mailbox. This counts per address, which is the thing abused.
   */
  const perAddress = rateLimit({
    name: 'password-forgot-address',
    limit: limits.passwordForgotPerHourPerAddress,
    windowMs: 60 * 60_000,
    key: (request) => {
      const parsed = contracts['auth.forgotPassword'].body.safeParse(request.body);
      return parsed.success ? `email:${parsed.data.email}` : null;
    },
  });

  /**
   * Ask for a password reset link.
   *
   * Always answers 202 with the same body, whether or not the address has an
   * account and whether or not it is even a valid address. Anything else turns
   * this into an account-existence oracle for anyone holding a list of
   * addresses, which is why the schema is parsed permissively rather than
   * being allowed to 400, and why every reply waits out `FORGOT_FLOOR_MS`.
   */
  serve(
    app,
    contracts['auth.forgotPassword'],
    { preHandler: [perCaller('password-forgot'), perAddress] },
    async (request, { body: asked }) => {
      const startedAt = Date.now();

      // Null when it did not parse: answered exactly as an unknown address is.
      if (asked) {
        const [user] = await db
          .select({ id: users.id })
          .from(users)
          // An agent has no password to reset (B5).
          .where(and(eq(users.email, asked.email), eq(users.kind, 'human')))
          .limit(1);

        if (user) {
          try {
            // Queued, not sent: the worker issues the link and mails it, and
            // retries if the mail server is down.
            await queuePasswordResetMail(db, user.id);
          } catch (error) {
            // Logged, never surfaced: the reply is fixed by design, and a 500
            // here would itself reveal that the address exists.
            request.log.error({ err: error }, 'failed to queue password reset mail');
          }
        }
      }

      const remaining = FORGOT_FLOOR_MS - (Date.now() - startedAt);
      if (remaining > 0) await Bun.sleep(remaining);

      return { ok: true as const };
    },
  );

  /**
   * Spend a reset link.
   *
   * The payload is validated before the token is touched, so mistyping the new
   * password does not burn the link. Every failure to redeem returns one
   * generic 400: distinguishing "expired" from "no such token" would confirm a
   * token once existed for that account.
   *
   * Consume, update and revoke run in one transaction. Run separately, a crash
   * between them could spend the link without changing the password, or change
   * the password while leaving an attacker's session alive.
   */
  serve(
    app,
    contracts['auth.resetPassword'],
    { preHandler: perCaller('password-reset') },
    async (request, { body: input }) => {
      assertPasswordAllowed(env, input.newPassword);

      // Hashed before the transaction opens. Argon2 is deliberately slow, and
      // holding a transaction open across it pins a connection for no reason.
      const passwordHash = await hashPassword(input.newPassword);

      const changed = await db.transaction(async (tx) => {
        const userId = await consumeAuthToken(tx, input.token, 'password_reset');
        if (!userId) return null;

        // Chosen by the person, from their own mailbox: an account made
        // with another provider has a password of its own from now on.
        await tx
          .update(users)
          .set({ passwordHash, passwordGivenAt: null, passwordless: false })
          .where(eq(users.id, userId));

        // Whoever did this may be recovering from a compromise, so every session
        // goes, including one an attacker is holding.
        await revokeAllSessions(tx, userId);
        // And any half-done sign-in made with the old password (C4).
        await revokeSignInChallenges(tx, userId);
        await recordAccountEvent(tx, userId, 'auth.password_reset', { requestId: request.id });
        const [person] = await tx
          .select({ email: users.email })
          .from(users)
          .where(eq(users.id, userId));
        // The link arrived, so mail to the address works: any stop on it goes.
        if (person) await clearMailStop(tx, person.email);
        return person ?? null;
      });

      if (!changed) {
        throw ApiError.badRequest('That reset link is not valid any more', 'invalid_token');
      }
      // The mailed link proves the address: any wait on it from wrong
      // passwords goes (C4).
      await clearSignInFailures(request.server.rateStore, changed.email).catch((error: unknown) =>
        request.log.warn({ err: error }, 'sign-in wait: not cleared'),
      );

      // Deliberately no session cookie: holding a mailed link is not the same
      // proof of identity as knowing the password, so the next step is signing in
      // with the new one.
      return { ok: true as const };
    },
  );

  /*
   * "This was not me", from a new-device alert (C4). The link is only a
   * page; this is the button on it. Every session ends, the intruder's with
   * the rest, and every browser is forgotten, so the next sign-in anywhere
   * is a new device again and mails another alert. The password stays as
   * it is: the page goes on to the reset, which needs the mailbox.
   */
  serve(
    app,
    contracts['auth.notMe'],
    { preHandler: perCaller('not-me') },
    async (request, { body: input }) => {
      const ended = await db.transaction(async (tx) => {
        const spent = await spendAuthToken(tx, input.token, 'not_me');
        if (!spent) return false;
        const { userId } = spent;
        // Every other alert's link too: what they would do is done.
        await revokeAuthTokens(tx, userId, 'not_me');
        await revokeAllSessions(tx, userId);
        await revokeSignInChallenges(tx, userId);
        await forgetDevices(tx, userId);
        // A passkey may be the stranger's, added with the password they had.
        await removeAllPasskeys(tx, userId);
        // And a Google, GitHub or company sign-in linked by the stranger.
        await removeAllSignInLinks(tx, userId);
        // As may a new email address: stopped if waiting and, from a change
        // warning's own link, the address before it put back.
        const emailRestored = await undoEmailChange(tx, userId, {
          restore: spent.subject === EMAIL_CHANGE_UNDO,
        });
        await recordAccountEvent(tx, userId, 'auth.not_me', {
          requestId: request.id,
          payload: emailRestored ? { emailRestored } : {},
        });
        return true;
      });
      if (!ended) {
        throw ApiError.badRequest('That link is not valid any more', 'invalid_token');
      }
      return { ok: true as const };
    },
  );

  serve(
    app,
    contracts['auth.verifyEmail'],
    { preHandler: perCaller('email-verify') },
    async (_request, { body: input }) => {
      const userId = await consumeAuthToken(db, input.token, 'email_verification');
      if (!userId) {
        throw ApiError.badRequest('That verification link is not valid any more', 'invalid_token');
      }

      await db
        .update(users)
        // An already-verified address keeps its original timestamp: the first
        // confirmation is the one that happened.
        .set({ emailVerifiedAt: new Date() })
        .where(and(eq(users.id, userId), isNull(users.emailVerifiedAt)));
      // The link arrived, so mail to the address works: any stop on it goes.
      // Changing the address revokes these links, so this is still it.
      const [person] = await db
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (person) await clearMailStop(db, person.email);

      return { ok: true as const };
    },
  );

  serve(
    app,
    contracts['auth.resendVerification'],
    {
      preHandler: [
        requireAuth,
        perCaller('email-resend'),
        rateLimit({ name: 'email-resend-hourly', limit: RESENDS_PER_HOUR, windowMs: 60 * 60_000 }),
      ],
    },
    async (request) => {
      const user = currentUser(request);

      const [row] = await db
        .select({ emailVerifiedAt: users.emailVerifiedAt })
        .from(users)
        .where(eq(users.id, user.id))
        .limit(1);

      // Nothing to do, and saying so is safe: the caller is the account holder.
      if (row?.emailVerifiedAt) return { ok: true as const, alreadyVerified: true };

      await sendVerification(user.id);
      return { ok: true as const, alreadyVerified: false };
    },
  );
}
