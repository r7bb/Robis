import {
  clearMailStop,
  type Database,
  type Executor,
  mailStopOf,
  recordAccountEvent,
  users,
} from '@robis/database';
import { contracts } from '@robis/shared';
import { and, eq, isNotNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * Mail Robis stopped sending to your address, and asking for it again.
 *
 * Only the signed-in person's own address, and only once confirmed: an
 * address nobody has shown is theirs could belong to someone who marked
 * Robis's mail as spam, and must not be mailed again on a stranger's word.
 * The address is read from the account, never from the request.
 */

/** Looks one account may make a minute: the account page asks once per visit. */
const READS_PER_MINUTE = 30;
/** Times one account may ask for mail again in an hour. */
const RESUMES_PER_HOUR = 5;

/** The account's address, if it is confirmed. */
async function confirmedAddressOf(db: Executor, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ email: users.email })
    .from(users)
    .where(and(eq(users.id, userId), isNotNull(users.emailVerifiedAt)))
    .limit(1);
  return row?.email ?? null;
}

export async function mailStopRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['auth.mailStop'],
    {
      preHandler: [
        requireAuth,
        rateLimit({ name: 'mail-stop-read', limit: READS_PER_MINUTE, windowMs: 60_000 }),
      ],
    },
    async (request) => {
      const address = await confirmedAddressOf(db, currentUser(request).id);
      const stop = address ? await mailStopOf(db, address) : null;
      return { stopped: stop ? { reason: stop.reason, since: stop.firstSeenAt } : null };
    },
  );

  serve(
    app,
    contracts['auth.resumeMail'],
    {
      preHandler: [
        requireAuth,
        rateLimit({ name: 'mail-stop-resume', limit: RESUMES_PER_HOUR, windowMs: 60 * 60_000 }),
      ],
    },
    async (request) => {
      const user = currentUser(request);
      const resumed = await db.transaction(async (tx) => {
        const address = await confirmedAddressOf(tx, user.id);
        if (!address || !(await clearMailStop(tx, address))) return false;
        await recordAccountEvent(tx, user.id, 'auth.mail_resumed', { requestId: request.id });
        return true;
      });
      return { ok: true as const, resumed };
    },
  );
}
