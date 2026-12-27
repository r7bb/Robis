import { type Database, recordAccountEvent } from '@robis/database';
import { contracts } from '@robis/shared';
import type { FastifyInstance } from 'fastify';
import { accountCopy } from '../account/export.ts';
import { confirmItIsYou } from '../confirm-password.ts';
import { serve } from '../contract.ts';
import type { Env } from '../env.ts';
import { ApiError } from '../errors.ts';
import { currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { secondFactorCheck } from '../second-factor.ts';
import { twoFactorKeyOf } from '../two-factor-key.ts';

/**
 * Download a copy of your account. It asks for the password again, as
 * making a token does: a session left open on a borrowed laptop should not
 * hand over the whole account in one file. A few an hour, since each one
 * checks a password and reads every list; wrong passwords count too, on
 * purpose, so a stolen session gets few guesses. Each copy goes in the account's
 * own trail. Confirmed with a provider in place of the password, it asks
 * for the two-factor code too when that is on.
 */
export async function accountExportRoutes(app: FastifyInstance, opts: { db: Database; env: Env }) {
  const { db } = opts;
  const assertSecondFactor = secondFactorCheck(app, db, twoFactorKeyOf(opts.env));

  serve(
    app,
    contracts['account.export'],
    {
      preHandler: [
        requireAuth,
        rateLimit({ name: 'account-exports', limit: 5, windowMs: 60 * 60_000 }),
      ],
    },
    async (request, { body }, reply) => {
      const user = currentUser(request);
      await confirmItIsYou(db, request, user.id, body.password, async (by) => {
        if (by === 'provider') await assertSecondFactor(user.id, user.hasTwoFactor, body.code);
      });
      await db.transaction((tx) =>
        recordAccountEvent(tx, user.id, 'auth.account_exported', {
          requestId: request.id,
          payload: {},
        }),
      );
      // Read once the entry is in, outside the trail's lock, so a sign-in
      // is not held up while the lists are read; the copy ends with it.
      const copy = await accountCopy(db, user.id);
      if (!copy) throw ApiError.notFound('No such account');
      // A file to keep, not a page to cache.
      reply.header('cache-control', 'no-store');
      reply.header(
        'content-disposition',
        `attachment; filename="robis-account-${copy.exportedAt.toISOString().slice(0, 10)}.json"`,
      );
      return copy;
    },
  );
}
