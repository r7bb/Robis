import {
  addressTakenByOther,
  cancelEmailChange,
  changeStillWaiting,
  emailChangeSubject,
  previousAfterChange,
  revokeAddressLinks,
  revokeAuthTokens,
  spendAuthToken,
} from '@robis/auth';
import {
  clearMailStop,
  type Database,
  pgErrorCode,
  queueEmailChangeMail,
  recordAccountEvent,
  UNIQUE_VIOLATION,
  users,
} from '@robis/database';
import { contracts } from '@robis/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { RateLimits } from '../app.ts';
import { confirmPassword } from '../confirm-password.ts';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * Changes of address one account may ask for in an hour. Each checks a
 * password and mails two addresses, one of them chosen by the asker, so
 * few: wrong passwords count too, so a stolen session gets few guesses.
 */
const CHANGES_PER_HOUR = 5;

/**
 * Changes one address may be asked to take in a day, from any accounts: each
 * mails it, and accounts are cheap, so this is what keeps a stranger's inbox
 * from being filled. Keyed by the address, as the reset limit is.
 */
const CHANGES_TO_AN_ADDRESS_PER_DAY = 3;

const takenAddress = () =>
  ApiError.conflict('That address belongs to another Robis account now', 'email_taken');

/**
 * Moving an account to a new email address.
 *
 * Asking needs the password and only records the new address as waiting:
 * the worker warns the old address, then mails the new one a link, and
 * opening that link makes the move. The answer is the same whether or not
 * the new address already has an account (that address is told instead),
 * so this is no way to find out who uses Robis.
 */
export async function emailChangeRoutes(
  app: FastifyInstance,
  opts: { db: Database; limits: RateLimits },
) {
  const { db, limits } = opts;

  serve(
    app,
    contracts['auth.changeEmail'],
    {
      preHandler: [
        requireAuth,
        rateLimit({ name: 'email-changes', limit: CHANGES_PER_HOUR, windowMs: 60 * 60_000 }),
        rateLimit({
          name: 'email-change-address',
          limit: CHANGES_TO_AN_ADDRESS_PER_DAY,
          windowMs: 24 * 60 * 60_000,
          key: (request) => {
            const parsed = contracts['auth.changeEmail'].body.safeParse(request.body);
            return parsed.success ? `email:${parsed.data.email}` : null;
          },
        }),
      ],
    },
    async (request, { body }) => {
      const user = currentUser(request);
      await confirmPassword(db, user.id, body.password);
      if (body.email === user.email) {
        throw ApiError.badRequest('That is already your email address', 'same_email');
      }
      // From this clock, to the millisecond: the link and the job are bound to it.
      const askedAt = new Date();
      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({ pendingEmail: body.email, pendingEmailAt: askedAt })
          .where(eq(users.id, user.id));
        // An earlier request's link has nothing left to confirm.
        await revokeAuthTokens(tx, user.id, 'email_change');
        await recordAccountEvent(tx, user.id, 'auth.email_change_asked', {
          requestId: request.id,
        });
        await queueEmailChangeMail(tx, user.id, askedAt);
      });
      return { pendingEmail: body.email };
    },
  );

  serve(
    app,
    contracts['auth.cancelEmailChange'],
    {
      preHandler: [
        requireAuth,
        rateLimit({ name: 'email-change-stops', limit: limits.authPerMinute, windowMs: 60_000 }),
      ],
    },
    async (request) => {
      const user = currentUser(request);
      await db.transaction(async (tx) => {
        await cancelEmailChange(tx, user.id);
        await recordAccountEvent(tx, user.id, 'auth.email_change_cancelled', {
          requestId: request.id,
        });
      });
      return { ok: true as const };
    },
  );

  /*
   * The link from the new address's mailbox. It needs no session: the link
   * was issued for a request made with the password, and opening it shows
   * the new address is the asker's. Every failure is the same 400, as for
   * every mailed link; an address taken since is said, as the asker owns
   * the link.
   */
  serve(
    app,
    contracts['auth.confirmEmailChange'],
    {
      preHandler: rateLimit({
        name: 'email-change-confirm',
        limit: limits.authPerMinute,
        windowMs: 60_000,
      }),
    },
    async (request, { body }) => {
      try {
        const email = await db.transaction(async (tx) => {
          const spent = await spendAuthToken(tx, body.token, 'email_change');
          if (!spent) return null;
          // Locked, so a new request made at this moment waits for this one.
          const [row] = await tx
            .select({
              email: users.email,
              pendingEmail: users.pendingEmail,
              pendingEmailAt: users.pendingEmailAt,
              previousEmail: users.previousEmail,
              emailChangedAt: users.emailChangedAt,
            })
            .from(users)
            .where(eq(users.id, spent.userId))
            .for('update')
            .limit(1);
          const asked = row?.pendingEmailAt ?? null;
          const answers = asked && spent.subject === emailChangeSubject(asked);
          if (!row?.pendingEmail || !answers || !changeStillWaiting(asked)) return null;
          if (await addressTakenByOther(tx, row.pendingEmail, spent.userId)) throw takenAddress();
          const now = new Date();
          await tx
            .update(users)
            .set({
              email: row.pendingEmail,
              emailVerifiedAt: now,
              pendingEmail: null,
              pendingEmailAt: null,
              ...previousAfterChange(row, now),
            })
            .where(eq(users.id, spent.userId));
          // A reset or confirmation link left in the old mailbox stops working.
          await revokeAddressLinks(tx, spent.userId);
          // The link arrived at the new address, so mail there works.
          await clearMailStop(tx, row.pendingEmail);
          await recordAccountEvent(tx, spent.userId, 'auth.email_changed', {
            requestId: request.id,
          });
          return row.pendingEmail;
        });
        if (!email) {
          throw ApiError.badRequest('That link is not valid any more', 'invalid_token');
        }
        return { ok: true as const, email };
      } catch (error) {
        // Two accounts moving to one address at once: the unique index picks one.
        if (pgErrorCode(error) === UNIQUE_VIOLATION) throw takenAddress();
        throw error;
      }
    },
  );
}
