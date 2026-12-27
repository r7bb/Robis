import { createHash, timingSafeEqual } from 'node:crypto';
import { addressKeptForLastOwner } from '@robis/auth';
import {
  type Database,
  queueSignupExistingMail,
  queueSignupMail,
  signups,
  users,
  workspaceInvitations,
} from '@robis/database';
import { contracts, type SignInProvider } from '@robis/shared';
import { and, eq, gte } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { RateLimits } from '../app.ts';
import { serve } from '../contract.ts';
import { networkOf } from '../plugins/client-network.ts';
import { rateLimit, strikes } from '../plugins/rate-limit.ts';
import { FORGOT_FLOOR_MS } from './auth-recovery.ts';

/**
 * Starting a sign-up (email-first; stage 1, item 12).
 *
 * The form asks only for an address and always answers 202 "check your
 * inbox", after the same minimum time, whether or not the address has an
 * account. A new address is mailed a link that finishes signing up (see
 * `/auth/register`); an address that already has an account is mailed a
 * reminder to sign in instead. Only the owner of the inbox learns which it
 * was, so the form cannot be used to find out who is on Robis. Invitations
 * by email answer the same way, for the same reason.
 *
 * Limited per caller and per address, like a reset request: the address is
 * chosen by the caller, so a per-caller limit alone would let anyone flood
 * one inbox.
 *
 * While the server has invite codes, a link goes only to someone who gave
 * one, or whose address a workspace has invited; the answer stays the same.
 */
/** The shortest and longest an invite code may be: long enough not to be guessed. */
export const INVITE_CODE_MIN = 16;
const INVITE_CODE_MAX = 64;
/** Wrong codes one network may try in an hour before none of its codes count. */
const WRONG_CODES_PER_HOUR = 20;
/** How long a workspace's invitation to an address lets it sign up. */
const INVITATION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/**
 * Invite codes from the environment: comma-separated, blanks dropped. A code
 * too short to resist guessing, or too long to type, stops the server at
 * start-up rather than leaving the gate weaker than it looks. Make each with
 * `openssl rand -base64 18`.
 */
export function inviteCodesFrom(raw: string): readonly string[] {
  const codes = raw
    .split(',')
    .map((code) => code.trim())
    .filter(Boolean);
  const unfit = codes.filter(
    (code) => code.length < INVITE_CODE_MIN || code.length > INVITE_CODE_MAX,
  );
  if (unfit.length > 0) {
    throw new Error(
      `SIGNUP_INVITE_CODES: each code must be ${INVITE_CODE_MIN} to ${INVITE_CODE_MAX} characters; ${unfit.length} is not`,
    );
  }
  return codes;
}

const digest = (text: string) => createHash('sha256').update(text).digest();

/** Whether a code is one of the server's, compared in constant time. */
function knownCode(codes: readonly string[], given: string | undefined): boolean {
  if (!given) return false;
  const mine = digest(given);
  // Every code is compared, so how long this takes says nothing about which matched.
  return codes.reduce((found, code) => timingSafeEqual(digest(code), mine) || found, false);
}

/**
 * Whether a workspace invited the address lately, which counts as an
 * invitation to Robis while sign-up is by invitation: so the gate is as
 * tight as who may invite to a workspace.
 */
export async function invitedLately(db: Database, email: string): Promise<boolean> {
  const [invited] = await db
    .select({ id: workspaceInvitations.id })
    .from(workspaceInvitations)
    .where(
      and(
        eq(workspaceInvitations.email, email),
        gte(workspaceInvitations.createdAt, new Date(Date.now() - INVITATION_DAYS * DAY_MS)),
      ),
    )
    .limit(1);
  return Boolean(invited);
}

export async function signupRoutes(
  app: FastifyInstance,
  opts: {
    db: Database;
    limits: RateLimits;
    floorMs?: number;
    /** While any are set, sign-up is by invitation only (`SIGNUP_INVITE_CODES`). */
    inviteCodes?: readonly string[];
    /** Whether visitors may try Robis in a sandbox (`SANDBOX_ENABLED`). */
    sandbox?: boolean;
    /** The other providers people may sign in with, for the form's buttons. */
    providers?: readonly { id: SignInProvider; label: string }[];
  },
) {
  const {
    db,
    limits,
    floorMs = FORGOT_FLOOR_MS,
    inviteCodes = [],
    sandbox = false,
    providers = [],
  } = opts;
  const inviteOnly = inviteCodes.length > 0;

  /**
   * A code, counted against its network when wrong: past the hour's wrong
   * guesses, no code from there counts, right or not, so guessing gets
   * nowhere however many addresses it is tried with.
   */
  async function codeCounts(request: FastifyRequest, code: string | undefined) {
    if (!code) return false;
    const network = `signup-code-wrong:${networkOf(request.ip)}`;
    const struck = await strikes(
      request.server.rateStore,
      'signup-code-wrong',
      networkOf(request.ip),
    );
    if (struck.count >= WRONG_CODES_PER_HOUR) return false;
    if (knownCode(inviteCodes, code)) return true;
    await request.server.rateStore.hit(network, HOUR_MS).catch((error: unknown) => {
      // As sign-in does: a store that cannot be reached stops the count,
      // logged, rather than refusing every code (A6).
      request.log.warn({ err: error }, 'signup code strike: store unreachable, not counted');
    });
    return false;
  }

  /** Whether a new account may be started for this address now. */
  async function mayStart(request: FastifyRequest, email: string, code: string | undefined) {
    if (!inviteOnly || (await codeCounts(request, code))) return true;
    return invitedLately(db, email);
  }

  serve(app, contracts['auth.signupMode'], {}, async () => ({
    inviteOnly,
    sandbox,
    providers: [...providers],
  }));

  const perCaller = rateLimit({ name: 'signup', limit: limits.authPerMinute, windowMs: 60_000 });
  const perAddress = rateLimit({
    name: 'signup-address',
    limit: limits.passwordForgotPerHourPerAddress,
    windowMs: 60 * 60_000,
    key: (request) => {
      const parsed = contracts['auth.signup'].body.safeParse(request.body);
      return parsed.success ? `email:${parsed.data.email}` : null;
    },
  });

  // An address that is not one is the caller's own typo, not an oracle: refused before the handler.
  serve(
    app,
    contracts['auth.signup'],
    { preHandler: [perCaller, perAddress] },
    async (request, { body: { email, inviteCode } }) => {
      const startedAt = Date.now();

      try {
        const [account] = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, email))
          .limit(1);

        if (account) {
          await queueSignupExistingMail(db, account.id);
        } else if (await addressKeptForLastOwner(db, email)) {
          // Left by an account within the week, and kept for it: nothing is
          // sent, and the answer is the same as ever.
          request.log.info('sign-up for an address kept for its last owner');
        } else if (!(await mayStart(request, email, inviteCode))) {
          // By invitation only, and none was given: nothing is sent, and the
          // answer is the same as ever, so it says nothing about the address.
          request.log.info('sign-up without an invitation while invite-only');
        } else {
          await db.transaction(async (tx) => {
            // A row per request: asking again sends another link and leaves
            // the one already sent working.
            const [signup] = await tx
              .insert(signups)
              .values({ email })
              .returning({ id: signups.id });
            await queueSignupMail(tx, signup!.id);
          });
        }
      } catch (error) {
        // Logged, never surfaced: the reply is fixed by design, and a 500 here
        // would itself reveal which branch ran.
        request.log.error({ err: error }, 'failed to queue sign-up mail');
      }

      const remaining = floorMs - (Date.now() - startedAt);
      if (remaining > 0) await Bun.sleep(remaining);
      // Past the floor, the two branches could take visibly different times.
      else if (floorMs > 0)
        request.log.warn({ overMs: -remaining }, 'sign-up reply passed its floor');
      return { status: 'check_inbox' as const };
    },
  );
}
