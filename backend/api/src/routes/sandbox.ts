import { randomInt, randomUUID } from 'node:crypto';
import {
  type Database,
  liveSandboxes,
  lockSandboxCount,
  recordAccountEvent,
  removeSandbox,
  SANDBOX_EMAIL_DOMAIN,
  users,
} from '@robis/database';
import {
  contracts,
  SANDBOX_HOURS,
  SANDBOX_LIVE_MAX,
  SANDBOX_PER_NETWORK_PER_HOUR,
  SANDBOX_STARTS_PER_HOUR,
  TERMS_VERSION,
} from '@robis/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { serve } from '../contract.ts';
import type { Env } from '../env.ts';
import { ApiError } from '../errors.ts';
import { currentUser, requireAuth } from '../plugins/authz.ts';
import { networkOf } from '../plugins/client-network.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { startSession } from '../session-cookie.ts';
import { createDemoWorkspace } from '../workspaces/demo.ts';

/**
 * Visitors' sandboxes: try Robis without an invite code. One click makes an
 * account with the demo workspace in it and signs it in. It has no address
 * anyone reads, a generated picture and the name "Visitor"; everything that
 * reaches outside it is refused (`SANDBOX_REFUSED`, checked in `serve`);
 * and after `SANDBOX_HOURS` the API's sandbox job removes it with all it
 * holds. Off unless `SANDBOX_ENABLED`.
 *
 * Nothing personal is asked or kept: the age and terms answer, as at sign
 * up, and the browser's description on the session, as for every session.
 */

const HOUR_MS = 60 * 60_000;
/** A password nobody can give: a sandbox signs in only by being made. */
const NO_PASSWORD = '!sandbox';
/** Letters and digits that cannot be read as one another (no 0, o, 1, l or i). */
const HANDLE_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const HANDLE_LENGTH = 8;
/** Tries at a free handle before giving up; a clash in 31^8 is already unlikely. */
const HANDLE_TRIES = 3;

function visitorHandle(): string {
  let tail = '';
  for (let i = 0; i < HANDLE_LENGTH; i += 1)
    tail += HANDLE_LETTERS[randomInt(HANDLE_LETTERS.length)];
  return `visitor_${tail}`;
}

/** Too many sandboxes alive at once: a visitor is asked to come back later. */
const full = () =>
  new ApiError(
    503,
    'sandboxes_full',
    'A lot of people are trying Robis right now. Try again in a little while.',
  );

/**
 * The account itself, with its agreement recorded, counted against the cap
 * under a lock so a burst cannot overshoot it. Null if every handle tried
 * was taken.
 */
async function insertSandboxAccount(db: Database, until: Date, requestId: string, liveMax: number) {
  for (let attempt = 0; attempt < HANDLE_TRIES; attempt += 1) {
    const id = randomUUID();
    const made = await db.transaction(async (tx) => {
      await lockSandboxCount(tx);
      if ((await liveSandboxes(tx)) >= liveMax) throw full();
      const [row] = await tx
        .insert(users)
        .values({
          id,
          email: `${id}@${SANDBOX_EMAIL_DOMAIN}`,
          name: 'Visitor',
          username: visitorHandle(),
          passwordHash: NO_PASSWORD,
          // Drawn from the account id, so the welcome step has nothing to ask.
          avatarKind: 'generated',
          avatarRef: id,
          avatarUpdatedAt: new Date(),
          usernameConfirmedAt: new Date(),
          ageConfirmedAt: new Date(),
          termsVersion: TERMS_VERSION,
          termsAcceptedAt: new Date(),
          sandboxUntil: until,
        })
        .onConflictDoNothing()
        .returning({ id: users.id });
      if (!row) return null;
      await recordAccountEvent(tx, row.id, 'auth.terms_accepted', {
        payload: { termsVersion: TERMS_VERSION },
        requestId,
      });
      return row;
    });
    if (made) return made;
  }
  return null;
}

export async function sandboxRoutes(
  app: FastifyInstance,
  opts: {
    db: Database;
    env: Env;
    clearSession: (reply: FastifyReply) => void;
    /** For tests, which start many from one address. */
    perNetworkPerHour?: number;
    allPerHour?: number;
    liveMax?: number;
  },
) {
  const {
    db,
    env,
    perNetworkPerHour = SANDBOX_PER_NETWORK_PER_HOUR,
    allPerHour = SANDBOX_STARTS_PER_HOUR,
    liveMax = SANDBOX_LIVE_MAX,
  } = opts;

  serve(
    app,
    contracts['auth.startSandbox'],
    {
      preHandler: [
        rateLimit({
          name: 'sandbox-start',
          limit: perNetworkPerHour,
          windowMs: HOUR_MS,
          key: (request) => `network:${networkOf(request.ip)}`,
        }),
        // And across everyone, so a few networks cannot fill every place.
        rateLimit({
          name: 'sandbox-start-all',
          limit: allPerHour,
          windowMs: HOUR_MS,
          key: () => 'everyone',
        }),
      ],
    },
    async (request, { body }, reply) => {
      if (!env.SANDBOX_ENABLED) throw ApiError.notFound('Sandboxes are not offered here');
      if (body.termsVersion !== TERMS_VERSION) {
        throw ApiError.conflict(
          'The terms changed while this page was open; reload to see them',
          'terms_changed',
        );
      }
      const until = new Date(Date.now() + SANDBOX_HOURS * HOUR_MS);
      const account = await insertSandboxAccount(db, until, request.id, liveMax);
      if (!account) throw new ApiError(503, 'sandboxes_full', 'Could not start one; try again.');
      const owner = { id: account.id, kind: 'human' as const };
      // Made apart from the account, so a demo that fails leaves no account behind.
      const demo = await createDemoWorkspace(
        db,
        { id: owner.id, kind: owner.kind, requestId: request.id },
        owner,
        body.timeZone ? { timeZone: body.timeZone } : {},
      ).catch(async (error: unknown) => {
        await removeSandbox(db, account.id);
        throw error;
      });

      const answer = contracts['auth.startSandbox'].response.parse({
        user: { id: account.id },
        workspaceId: demo.workspace.id,
        projectId: demo.projectId,
        until,
      });
      // No browser to remember and nobody to alert: no one reads this account's mail.
      await startSession(db, env, request, reply, account.id, {
        noteBrowser: false,
        expiresBy: until,
      });
      return answer;
    },
  );

  serve(
    app,
    contracts['auth.endSandbox'],
    {
      preHandler: [requireAuth, rateLimit({ name: 'sandbox-end', limit: 10, windowMs: 60_000 })],
    },
    async (request, _input, reply) => {
      const user = currentUser(request);
      if (!user.sandboxUntil) {
        throw ApiError.forbidden('Only a sandbox can be ended this way');
      }
      await removeSandbox(db, user.id);
      opts.clearSession(reply);
      return { ok: true as const };
    },
  );
}
