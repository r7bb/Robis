import { type Database, inviteRequests } from '@robis/database';
import { contracts } from '@robis/shared';
import { count, desc, eq, lt } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { runsTheServer } from '../insights/operators.ts';
import { currentUser, requireAuth } from '../plugins/authz.ts';
import { networkOf } from '../plugins/client-network.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** Asks one network may make in an hour: a person asks once, perhaps twice. */
const ASKS_PER_HOUR = 5;
/** Across everyone in an hour, so a crowd of networks cannot fill the table. */
const ALL_ASKS_PER_HOUR = 100;
const HOUR_MS = 3_600_000;
/** An address and a short line: anything near this is not a person typing. */
const BODY_LIMIT_BYTES = 2048;
/** How long a request waits before it is cleared: long enough to answer, not kept for ever. */
const KEPT_DAYS = 90;
const DAY_MS = 86_400_000;
/** The most shown at once; an operator works through them from the newest. */
const SHOWN = 200;
/**
 * The most requests kept at once. Past it an ask is answered as usual and
 * not stored, so a flood cannot grow the table without end.
 */
const KEPT_AT_MOST = 5000;

/**
 * Asking for an invite code (invite-requests contract): open to anyone, a
 * row per address, the same answer whatever happened, so it says nothing
 * about who has asked. A hidden field filled in marks a bot, whose ask is
 * dropped without a word. The address and note are never written to a
 * log. Only the server's operators (HEALTH_OPERATORS, verified) read or
 * remove requests.
 *
 * A deliberate exception to "every mutating route writes to the audit
 * trail": the trail belongs to workspaces, and these rows are no
 * workspace's; removing one is an operator tidying a list.
 */
export async function inviteRequestRoutes(
  app: FastifyInstance,
  opts: { db: Database; operators: readonly string[] },
) {
  const { db, operators } = opts;

  // A filled hidden field is a bot: answered at once, before the limits,
  // so bots spend none of the hour's budget that people need.
  const dropBots = async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as { website?: unknown } | undefined;
    if (typeof body?.website === 'string' && body.website !== '') {
      return reply.code(202).header('cache-control', 'no-store').send({ ok: true });
    }
  };

  const asks = [
    dropBots,
    rateLimit({
      name: 'invite-ask',
      limit: ASKS_PER_HOUR,
      windowMs: HOUR_MS,
      key: (request) => `network:${networkOf(request.ip)}`,
    }),
    rateLimit({
      name: 'invite-ask-all',
      limit: ALL_ASKS_PER_HOUR,
      windowMs: HOUR_MS,
      key: () => 'all',
    }),
  ];

  serve(
    app,
    contracts['invites.ask'],
    { bodyLimit: BODY_LIMIT_BYTES, preHandler: asks },
    async (_request, { body }, reply) => {
      reply.header('cache-control', 'no-store');
      if (body.website) return { ok: true as const };
      await db
        .delete(inviteRequests)
        .where(lt(inviteRequests.createdAt, new Date(Date.now() - KEPT_DAYS * DAY_MS)));
      const [kept] = await db.select({ n: count() }).from(inviteRequests);
      if ((kept?.n ?? 0) >= KEPT_AT_MOST) return { ok: true as const };
      const note = body.note ? body.note : null;
      await db
        .insert(inviteRequests)
        .values({ email: body.email, note })
        // Asked again: the newer line and time, still one row.
        .onConflictDoUpdate({
          target: inviteRequests.email,
          set: { note, createdAt: new Date() },
        });
      return { ok: true as const };
    },
  );

  const operatorOnly = async (request: FastifyRequest) => {
    if (!(await runsTheServer(db, operators, currentUser(request).id))) {
      throw new ApiError(403, 'operators_only', 'Only the people who run this server see this');
    }
  };

  serve(
    app,
    contracts['invites.requests'],
    { preHandler: [requireAuth, operatorOnly] },
    async (_request, _input, reply) => {
      reply.header('cache-control', 'no-store');
      const rows = await db
        .select()
        .from(inviteRequests)
        .orderBy(desc(inviteRequests.createdAt))
        .limit(SHOWN);
      return {
        requests: rows.map((row) => ({
          id: row.id,
          email: row.email,
          note: row.note,
          createdAt: row.createdAt.toISOString(),
        })),
      };
    },
  );

  serve(
    app,
    contracts['invites.removeRequest'],
    { preHandler: [requireAuth, operatorOnly] },
    async (_request, { params }) => {
      await db.delete(inviteRequests).where(eq(inviteRequests.id, params.requestId));
      return undefined;
    },
  );
}
