import { issuePersonalToken } from '@robis/auth';
import {
  type Database,
  type Executor,
  holdLock,
  memberNow,
  personalAccessTokens,
  recordAccountEvent,
  workspaceMembers,
} from '@robis/database';
import { contracts, TOKENS_MAX } from '@robis/shared';
import { and, count, desc, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { confirmPassword } from '../confirm-password.ts';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * Personal access tokens (C7), managed by their owner while signed in.
 * These are account routes, which a token never reaches (it is honoured
 * on workspace routes only), so a leaked token cannot make another or keep
 * itself alive. A token may be kept to some of its maker's workspaces.
 * Making one asks for the password again, so a session left
 * open cannot quietly make a lasting key; a password change or a sign-out
 * everywhere revokes them all. Making and revoking each go in the account's
 * own trail.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const wire = (row: typeof personalAccessTokens.$inferSelect) => ({
  id: row.id,
  name: row.name,
  scopes: row.scopes as ('read' | 'write')[],
  createdAt: row.createdAt,
  lastUsedAt: row.lastUsedAt,
  expiresAt: row.expiresAt,
  workspaceIds: row.workspaceIds ?? null,
});

/**
 * The workspaces a new token is kept to, each one its maker belongs to now;
 * null for every one. Any that is not theirs, or does not exist, refuses
 * the whole token with the same words, so the answer names no workspace.
 */
async function keptTo(
  db: Executor,
  userId: string,
  wanted: readonly string[] | null,
): Promise<string[] | null> {
  if (!wanted) return null;
  const ids = [...new Set(wanted)];
  const rows = await db
    .select({ workspaceId: workspaceMembers.workspaceId })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.userId, userId),
        inArray(workspaceMembers.workspaceId, ids),
        memberNow(),
      ),
    );
  if (rows.length !== ids.length) {
    throw ApiError.badRequest('Keep a token to workspaces you are in', 'token_workspaces');
  }
  return ids;
}

const live = (userId: string) =>
  and(
    eq(personalAccessTokens.userId, userId),
    isNull(personalAccessTokens.revokedAt),
    or(isNull(personalAccessTokens.expiresAt), gt(personalAccessTokens.expiresAt, new Date())),
  );

export async function personalTokenRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(app, contracts['tokens.list'], { preHandler: requireAuth }, async (request) => {
    const user = currentUser(request);
    const rows = await db
      .select()
      .from(personalAccessTokens)
      .where(live(user.id))
      .orderBy(desc(personalAccessTokens.createdAt));
    return { tokens: rows.map(wire) };
  });

  serve(
    app,
    contracts['tokens.create'],
    {
      preHandler: [requireAuth, rateLimit({ name: 'token-create', limit: 10, windowMs: 60_000 })],
    },
    async (request, { body }) => {
      const user = currentUser(request);
      await confirmPassword(db, user.id, body.password);
      const workspaceIds = await keptTo(db, user.id, body.workspaceIds);
      const made = await db.transaction(async (tx) => {
        await holdLock(tx, `tokens:${user.id}`);
        const [{ n } = { n: 0 }] = await tx
          .select({ n: count() })
          .from(personalAccessTokens)
          .where(live(user.id));
        if (n >= TOKENS_MAX) {
          throw ApiError.conflict(
            `You can hold at most ${TOKENS_MAX} tokens; revoke one first.`,
            'tokens_max',
          );
        }
        const issued = await issuePersonalToken(tx, {
          userId: user.id,
          name: body.name,
          scopes: body.write ? ['read', 'write'] : ['read'],
          expiresAt: body.lifetimeDays ? new Date(Date.now() + body.lifetimeDays * DAY_MS) : null,
          workspaceIds,
        });
        await recordAccountEvent(tx, user.id, 'auth.token_created', {
          requestId: request.id,
          payload: {
            name: body.name,
            write: body.write,
            lifetimeDays: body.lifetimeDays,
            // How many it was kept to, or null for every one; never which.
            workspaces: workspaceIds ? workspaceIds.length : null,
          },
        });
        return issued;
      });
      return { token: wire(made.token), secret: made.secret };
    },
  );

  serve(
    app,
    contracts['tokens.revoke'],
    { preHandler: requireAuth },
    async (request, { params }, reply) => {
      const user = currentUser(request);
      await db.transaction(async (tx) => {
        const [row] = await tx
          .update(personalAccessTokens)
          .set({ revokedAt: new Date() })
          .where(and(eq(personalAccessTokens.id, params.tokenId), live(user.id)))
          .returning({ name: personalAccessTokens.name });
        if (!row) throw ApiError.notFound('No such token');
        await recordAccountEvent(tx, user.id, 'auth.token_revoked', {
          requestId: request.id,
          payload: { name: row.name },
        });
      });
      return reply.code(204).send();
    },
  );
}
