import { type Database, users } from '@robis/database';
import { contracts } from '@robis/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** Changes a minute: a person adding days, not a script. */
const TIME_OFF_PER_MINUTE = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The first day away still worth keeping or showing: yesterday in UTC, so
 * today anywhere in the world is in, and older days are never a history.
 */
export function timeOffFrom(now: Date): string {
  return new Date(now.getTime() - DAY_MS).toISOString().slice(0, 10);
}

/**
 * Your days away (holiday, leave): yours alone to set, kept each once and
 * in order. The members of workspaces you share see them, from yesterday on.
 */
export async function timeOffRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(app, contracts['timeOff.get'], { preHandler: [requireAuth] }, async (request) => {
    const [row] = await db
      .select({ days: users.timeOff })
      .from(users)
      .where(eq(users.id, currentUser(request).id))
      .limit(1);
    if (!row) throw ApiError.notFound('Account not found');
    return { days: row.days };
  });

  serve(
    app,
    contracts['timeOff.set'],
    {
      preHandler: [
        requireAuth,
        rateLimit({ name: 'time-off', limit: TIME_OFF_PER_MINUTE, windowMs: 60_000 }),
      ],
    },
    async (request, { body: { days } }) => {
      // Past days go, so they never fill the list or linger.
      const from = timeOffFrom(new Date());
      const timeOff = [...new Set(days)].filter((day) => day >= from).sort();
      const [row] = await db
        .update(users)
        .set({ timeOff, updatedAt: new Date() })
        .where(eq(users.id, currentUser(request).id))
        .returning({ days: users.timeOff });
      if (!row) throw ApiError.notFound('Account not found');
      return { days: row.days };
    },
  );
}
